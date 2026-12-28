import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  type ComplexSummary,
  type JevFactor,
  type JevMode,
  type JevPurpose,
  type JevResponse,
  type JevStatus,
  type Place,
  fetchJevStatus,
  jevSearch,
  searchPlaces,
} from '../api/client'
import { ApiProblem } from '../components/ApiProblem'
import { ComplexMap } from '../components/ComplexMap'
import { formatManwon } from '../utils/format'
import { formatArea } from '../utils/area'

const FACTOR_LABELS: Record<JevFactor, string> = {
  COMMUTE: '이동 시간',
  PRICE: '가격(쌀수록)',
  NEWNESS: '연식(신축)',
  SIZE: '면적(넓을수록)',
  LIQUIDITY: '거래 활발도',
  GROWTH: '1년 상승률',
}

const DEFAULT_ORDER: Record<JevPurpose, JevFactor[]> = {
  LIVE: ['COMMUTE', 'NEWNESS', 'PRICE', 'SIZE', 'LIQUIDITY', 'GROWTH'],
  INVEST: ['GROWTH', 'LIQUIDITY', 'PRICE', 'COMMUTE', 'NEWNESS', 'SIZE'],
}

const AREA_PRESETS = [
  { label: '전체', min: null, max: null },
  { label: '소형 (~60㎡ · 18평)', min: null, max: 60 },
  { label: '국민평형 (59~85㎡ · 18~26평)', min: 59, max: 85 },
  { label: '중대형 (85㎡~ · 26평~)', min: 85, max: null },
] as const

/**
 * JEV 검색 — 다니는 곳·예산·우선순위를 받아 실거래 단지에 점수를 매기고 순위대로 보여준다.
 * 점수는 LangGraph 에이전트(JEV)가 우선순위 가중치로 계산하고, 상위 후보의 근거 문장은 LLM 이 쓴다.
 */
export function JevSearchPage() {
  const [status, setStatus] = useState<JevStatus | null>(null)

  const [placeQuery, setPlaceQuery] = useState('')
  const [places, setPlaces] = useState<Place[]>([])
  const [workplace, setWorkplace] = useState<Place | null>(null)

  const [purpose, setPurpose] = useState<JevPurpose>('LIVE')
  const [mode, setMode] = useState<JevMode>('CAR')
  const [maxMinutes, setMaxMinutes] = useState(40)
  const [budgetMinEok, setBudgetMinEok] = useState('')
  const [budgetMaxEok, setBudgetMaxEok] = useState('12')
  const [areaIndex, setAreaIndex] = useState(0)
  const [order, setOrder] = useState<JevFactor[]>(DEFAULT_ORDER.LIVE)
  const [enabled, setEnabled] = useState<Set<JevFactor>>(new Set(['COMMUTE', 'NEWNESS', 'PRICE']))

  const [result, setResult] = useState<JevResponse | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)

  useEffect(() => {
    fetchJevStatus()
      .then(setStatus)
      .catch(() => setStatus({ status: 'DOWN', message: '백엔드에 연결하지 못했습니다.' }))
  }, [])

  // 다니는 곳 검색 (입력이 멈추면 부른다)
  // 검색어가 없거나 이미 고른 다니는 곳 이름이면 목록을 숨긴다 (받아 둔 결과는 그대로 두고 보여 주지만 않는다)
  const placeQ = placeQuery.trim()
  const placeSearching = !!placeQ && placeQ !== workplace?.name
  const shownPlaces = placeSearching ? places : []
  useEffect(() => {
    const q = placeQuery.trim()
    if (!q || q === workplace?.name) return
    const controller = new AbortController()
    const timer = setTimeout(() => {
      searchPlaces(q, controller.signal)
        .then(setPlaces)
        .catch(() => setPlaces([]))
    }, 300)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [placeQuery, workplace])

  const changePurpose = (next: JevPurpose) => {
    setPurpose(next)
    setOrder(DEFAULT_ORDER[next])
    setEnabled(new Set(DEFAULT_ORDER[next].slice(0, 3)))
  }

  const move = (factor: JevFactor, delta: number) => {
    setOrder((prev) => {
      const i = prev.indexOf(factor)
      const j = i + delta
      if (j < 0 || j >= prev.length) return prev
      const next = [...prev]
      ;[next[i], next[j]] = [next[j], next[i]]
      return next
    })
  }

  const toggle = (factor: JevFactor) => {
    setEnabled((prev) => {
      const next = new Set(prev)
      if (next.has(factor)) next.delete(factor)
      else next.add(factor)
      return next
    })
  }

  const priorities = order.filter((f) => enabled.has(f))

  const search = useCallback(async () => {
    if (!workplace) return
    setLoading(true)
    setError(null)
    setSelectedId(null)
    const area = AREA_PRESETS[areaIndex]
    const toManwon = (eok: string) => (eok.trim() === '' ? null : Math.round(Number(eok) * 10000))
    try {
      setResult(
        await jevSearch({
          workplace: { name: workplace.name, lat: workplace.lat, lng: workplace.lng },
          mode,
          maxMinutes,
          purpose,
          budgetMin: toManwon(budgetMinEok),
          budgetMax: toManwon(budgetMaxEok),
          areaMin: area.min,
          areaMax: area.max,
          priorities,
          limit: 50,
        }),
      )
    } catch (err) {
      setResult(null)
      setError(err)
    } finally {
      setLoading(false)
    }
  }, [workplace, mode, maxMinutes, purpose, budgetMinEok, budgetMaxEok, areaIndex, priorities])

  const resultComplexes = useMemo(() => result?.results.map((r) => r.complex) ?? [], [result])
  const rankById = useMemo(() => new Map(result?.results.map((r) => [r.complex.id, r]) ?? []), [result])
  const markerLabel = useCallback(
    (c: ComplexSummary) => {
      const r = rankById.get(c.id)
      return r ? `${r.rank}위 ${Math.round(r.score)}점` : ''
    },
    [rankById],
  )

  const llmReady = status?.llm?.configured

  return (
    <div className="grid min-h-[calc(100vh-53px)] lg:grid-cols-[400px_1fr]">
      <aside className="space-y-5 border-r border-slate-100 p-5">
        <div>
          <h1 className="text-lg font-bold text-slate-900">JEV 매물 점수 검색</h1>
          <p className="mt-1 text-xs text-slate-500">
            우선순위를 정하면 JEV 가 실거래 단지마다 점수를 매겨 순위대로 보여줘요.
          </p>
          <p className="mt-2 text-xs">
            {status == null ? (
              <span className="text-slate-400">JEV 상태 확인 중…</span>
            ) : status.status !== 'UP' ? (
              <span className="text-red-500">● JEV 에이전트 꺼짐 — {status.message}</span>
            ) : llmReady && status.llm?.usage?.blockedUntil ? (
              <span className="text-amber-600">● JEV 켜짐 · 무료 한도 소진으로 LLM 멈춤 (점수는 정상, 설명은 규칙 기반)</span>
            ) : llmReady ? (
              <span className="text-emerald-600">
                ● JEV 켜짐 · {status.llm?.model} 설명 사용
                {status.llm?.usage && ` · 오늘 ${status.llm.usage.used}/${status.llm.usage.dailyLimit}회`}
              </span>
            ) : (
              <span className="text-amber-600">● JEV 켜짐 · LLM 키 없음 (점수는 정상, 설명은 규칙 기반)</span>
            )}
          </p>
        </div>

        <section className="space-y-2">
          <label className="text-sm font-medium text-slate-700">다니는 곳 위치</label>
          <div className="relative">
            <input
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-slate-400"
              placeholder="회사·학교·학원·역 이름이나 주소 (예: 판교역)"
              value={placeQuery}
              onChange={(e) => {
                setPlaceQuery(e.target.value)
                setWorkplace(null)
              }}
            />
            {shownPlaces.length > 0 && (
              <ul className="absolute z-20 mt-1 max-h-64 w-full overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-lg">
                {shownPlaces.map((p, i) => (
                  <li key={`${p.name}-${i}`}>
                    <button
                      className="block w-full cursor-pointer px-3 py-2 text-left hover:bg-slate-50"
                      onClick={() => {
                        setWorkplace(p)
                        setPlaceQuery(p.name)
                        setPlaces([])
                      }}
                    >
                      <span className="block text-sm text-slate-900">{p.name}</span>
                      <span className="block text-xs text-slate-400">{p.address}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          {workplace && <p className="text-xs text-emerald-700">✓ {workplace.address}</p>}
        </section>

        <section className="grid grid-cols-2 gap-2">
          {(['LIVE', 'INVEST'] as JevPurpose[]).map((p) => (
            <button
              key={p}
              onClick={() => changePurpose(p)}
              className={segment(purpose === p)}
            >
              {p === 'LIVE' ? '🏠 실거주' : '📈 투자'}
            </button>
          ))}
        </section>

        <section className="space-y-2">
          <div className="grid grid-cols-2 gap-2">
            {(['CAR', 'TRANSIT'] as JevMode[]).map((m) => (
              <button key={m} onClick={() => setMode(m)} className={segment(mode === m)}>
                {m === 'CAR' ? '🚗 자차' : '🚇 대중교통'}
              </button>
            ))}
          </div>
          <label className="flex items-center justify-between text-sm text-slate-700">
            이동 시간 최대 <b>{maxMinutes}분</b>
          </label>
          <input
            type="range"
            min={10}
            max={90}
            step={5}
            value={maxMinutes}
            onChange={(e) => setMaxMinutes(Number(e.target.value))}
            className="w-full accent-emerald-600"
          />
        </section>

        <section className="space-y-2">
          <label className="text-sm font-medium text-slate-700">예산 (매매가, 억)</label>
          <div className="flex items-center gap-2">
            <input
              className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-sm"
              inputMode="decimal"
              placeholder="최소"
              value={budgetMinEok}
              onChange={(e) => setBudgetMinEok(e.target.value)}
            />
            <span className="text-slate-400">~</span>
            <input
              className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-sm"
              inputMode="decimal"
              placeholder="최대"
              value={budgetMaxEok}
              onChange={(e) => setBudgetMaxEok(e.target.value)}
            />
          </div>
          <select
            className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-sm"
            value={areaIndex}
            onChange={(e) => setAreaIndex(Number(e.target.value))}
          >
            {AREA_PRESETS.map((a, i) => (
              <option key={a.label} value={i}>
                전용면적 {a.label}
              </option>
            ))}
          </select>
        </section>

        <section className="space-y-2">
          <label className="text-sm font-medium text-slate-700">우선순위 (위가 더 중요)</label>
          <ul className="space-y-1">
            {order.map((f, i) => {
              const on = enabled.has(f)
              const rank = priorities.indexOf(f)
              return (
                <li
                  key={f}
                  className={[
                    'flex items-center gap-2 rounded-lg border px-2 py-1.5 text-sm',
                    on ? 'border-emerald-200 bg-emerald-50' : 'border-slate-100 text-slate-400',
                  ].join(' ')}
                >
                  <input type="checkbox" checked={on} onChange={() => toggle(f)} className="accent-emerald-600" />
                  <span className="w-5 text-xs font-bold text-emerald-700">{on ? rank + 1 : ''}</span>
                  <span className="flex-1">{FACTOR_LABELS[f]}</span>
                  <button className="cursor-pointer px-1 disabled:opacity-20" disabled={i === 0} onClick={() => move(f, -1)}>
                    ▲
                  </button>
                  <button
                    className="cursor-pointer px-1 disabled:opacity-20"
                    disabled={i === order.length - 1}
                    onClick={() => move(f, 1)}
                  >
                    ▼
                  </button>
                </li>
              )
            })}
          </ul>
          <p className="text-xs text-slate-400">
            가중치 = 우선순위 순서(70%) + {purpose === 'LIVE' ? '실거주' : '투자'} 기본 가중치(30%)
          </p>
        </section>

        <button
          onClick={search}
          disabled={!workplace || priorities.length === 0 || loading}
          className="w-full cursor-pointer rounded-lg bg-emerald-600 py-3 text-sm font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {loading ? 'JEV 가 점수를 매기는 중…' : !workplace ? '다니는 곳 위치를 먼저 고르세요' : 'JEV 로 검색'}
        </button>
        {loading && (
          <p className="text-xs text-slate-400">
            주변 시군구 실거래 수집 → 예산 필터 → 실제 {mode === 'CAR' ? '자차' : '대중교통'} 시간 계산 → 점수. 처음
            검색하는 지역은 10~30초 걸려요.
          </p>
        )}
      </aside>

      <main className="flex flex-col">
        {error != null && (
          <div className="p-5">
            <ApiProblem error={error} />
          </div>
        )}

        {result && (
          <div className="space-y-2 border-b border-slate-100 p-5 text-xs text-slate-500">
            <p>
              {result.funnel.regions.join(', ')} 에서 단지 {result.funnel.complexes.toLocaleString()}개 → 예산·면적 맞음{' '}
              {result.funnel.withinBudget.toLocaleString()}개 → 가까운 {result.funnel.commuteChecked}개 이동 시간 계산 →{' '}
              <b className="text-slate-800">{result.funnel.matched}개가 {maxMinutes}분 이내</b>
            </p>
            {Object.keys(result.weights).length > 0 && (
              <div className="flex h-2 overflow-hidden rounded-full bg-slate-100">
                {(Object.entries(result.weights) as [JevFactor, number][])
                  .filter(([, w]) => w > 0)
                  .sort((a, b) => b[1] - a[1])
                  .map(([f, w], i) => (
                    <div
                      key={f}
                      title={`${FACTOR_LABELS[f]} ${(w * 100).toFixed(0)}%`}
                      style={{ width: `${w * 100}%`, opacity: 1 - i * 0.13 }}
                      className="bg-emerald-600"
                    />
                  ))}
              </div>
            )}
            <p>
              {(Object.entries(result.weights) as [JevFactor, number][])
                .filter(([, w]) => w > 0.01)
                .sort((a, b) => b[1] - a[1])
                .map(([f, w]) => `${FACTOR_LABELS[f]} ${(w * 100).toFixed(0)}%`)
                .join(' · ')}
            </p>
            <p className={result.llm.used ? 'text-emerald-700' : 'text-amber-600'}>
              {result.llm.used ? '🤖 ' : 'ⓘ '}
              {result.llm.note}
            </p>
            <p>{result.dataNote}</p>
          </div>
        )}

        <div className="grid flex-1 xl:grid-cols-[1fr_1fr]">
          <ol className="max-h-[calc(100vh-200px)] overflow-y-auto">
            {result?.results.map((r) => (
              <li
                key={r.complex.id}
                onClick={() => setSelectedId(r.complex.id)}
                className={[
                  'cursor-pointer border-b border-slate-50 px-5 py-4 hover:bg-slate-50',
                  selectedId === r.complex.id ? 'bg-emerald-50' : '',
                ].join(' ')}
              >
                <div className="flex items-start gap-3">
                  <div className="w-12 shrink-0 text-center">
                    <p className="text-xs text-slate-400">{r.rank}위</p>
                    <p className="text-xl font-bold text-emerald-700">{Math.round(r.score)}</p>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <Link
                        to={`/apt/${r.complex.id}`}
                        className="truncate font-semibold text-slate-900 hover:underline"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {r.complex.aptNm}
                      </Link>
                      <span className="shrink-0 text-sm font-semibold">{formatManwon(r.complex.stats.price)}</span>
                    </div>
                    <p className="text-xs text-slate-500">
                      {r.complex.sggName.split(' ').slice(-1)} {r.complex.umdNm} · {mode === 'CAR' ? '🚗' : '🚇'}{' '}
                      {r.commuteMinutes}분 · {r.complex.buildYear ?? '?'}년 · 전용 {formatArea(r.complex.stats.area, 0)}
                    </p>
                    <p className="mt-1 text-sm text-slate-700">{r.reason}</p>
                    <div className="mt-2 grid grid-cols-3 gap-x-3 gap-y-1">
                      {(Object.entries(r.factors) as [JevFactor, number][])
                        .filter(([f]) => (result.weights[f] ?? 0) > 0.01)
                        .map(([f, v]) => (
                          <div key={f}>
                            <div className="flex justify-between text-[10px] text-slate-400">
                              <span>{FACTOR_LABELS[f]}</span>
                              <span>{Math.round(v)}</span>
                            </div>
                            <div className="h-1 rounded bg-slate-100">
                              <div className="h-1 rounded bg-emerald-500" style={{ width: `${v}%` }} />
                            </div>
                          </div>
                        ))}
                    </div>
                  </div>
                </div>
              </li>
            ))}
            {result && result.results.length === 0 && (
              <li className="p-10 text-center text-sm text-slate-400">
                조건에 맞는 단지가 없어요. 시간·예산을 넓혀 보세요.
              </li>
            )}
            {!result && !error && (
              <li className="p-10 text-center text-sm text-slate-400">
                다니는 곳과 조건을 정하고 검색하면 여기에 순위가 나와요.
                <br />
                지금은 국토교통부 실거래가에 찍힌 단지를 매물로 보여줘요.
              </li>
            )}
          </ol>
          <div className="min-h-[360px]">
            {workplace && (
              <ComplexMap
                complexes={resultComplexes}
                center={(() => {
                  const sel = resultComplexes.find((c) => c.id === selectedId)
                  return sel?.lat != null && sel.lng != null ? { lat: sel.lat, lng: sel.lng } : workplace
                })()}
                selectedId={selectedId}
                onSelect={setSelectedId}
                onUserMove={() => setSelectedId(null)}
                workplace={workplace}
                label={markerLabel}
              />
            )}
          </div>
        </div>
      </main>
    </div>
  )
}

function segment(active: boolean) {
  return [
    'cursor-pointer rounded-lg border py-2 text-sm font-medium',
    active ? 'border-emerald-600 bg-emerald-50 text-emerald-700' : 'border-slate-200 text-slate-500 hover:border-slate-300',
  ].join(' ')
}
