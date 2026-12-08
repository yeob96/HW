import type { LngLat } from 'maplibre-gl'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { type ComplexSummary, type FavoriteSnapshot, POPULAR_BASIS, type Sigungu, fetchComplexes, fetchPopularComplexes, fetchRegions } from '../api/client'
import { ApiProblem } from '../components/ApiProblem'
import { FavoriteButton } from '../components/FavoriteButton'
import { ComplexMap } from '../components/ComplexMap'
import { TopTenCell } from '../components/PopularPanel'
import type { IsoPick } from '../components/isoMap'
import { formatManwon } from '../utils/format'
import { useRecordView } from '../utils/useRecordView'
import { popularRange, scoreDetail, scoreText } from '../utils/popular'
import { useLoad } from '../utils/useLoad'

type Sort = 'name' | 'priceAsc' | 'priceDesc' | 'trades' | 'newest'

const LAST_REGION_KEY = 'hw-last-sigungu'

function readLastRegion(): string {
  try {
    return localStorage.getItem(LAST_REGION_KEY) ?? '41135'
  } catch {
    return '41135'
  }
}

/** 호갱노노처럼 지도 + 단지별 실거래 시세. 데이터는 국토교통부 실거래가 API 에서 바로 받는다 */
export function AptMapPage() {

  const [regions, setRegions] = useState<Sigungu[]>([])
  const [code, setCode] = useState(readLastRegion)
  /**
   * 지도를 옮길 시군구 — 검색줄에서 고를 때만 바뀐다. 지도에서 시군구를 눌러 고르면 지도는 이미 그 시군구에 맞춰 옮겼으므로
   * (공매 지도처럼 시군구가 꽉 차게) 다시 가까이 날아가지 않는다
   */
  const [viewCode, setViewCode] = useState(code)
  const choose = (next: string) => {
    setCode(next)
    setViewCode(next)
  }
  const [regionsError, setRegionsError] = useState<unknown>(null)
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<Sort>('trades')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  // 단지를 고르면(지도·목록) 그 단지 상세를 본 것으로 — 인기 TOP 10 의 조회 1점
  useRecordView('COMPLEX', selectedId)

  useEffect(() => {
    fetchRegions().then(setRegions).catch(setRegionsError)
  }, [])

  // 시군구를 바꾸면 고른 단지를 풀고 — 그리는 중에 바로 맞춘다 — 그 시군구 단지를 받는다 (받는 동안은 앞 목록을 그대로)
  const [prevCode, setPrevCode] = useState(code)
  if (code !== prevCode) {
    setPrevCode(code)
    setSelectedId(null)
  }
  useEffect(() => {
    try {
      localStorage.setItem(LAST_REGION_KEY, code)
    } catch {
      /* 저장이 막힌 브라우저 */
    }
  }, [code])
  const loaded = useLoad(code, (signal) => fetchComplexes(code, signal))
  const { loading } = loaded
  const complexes = useMemo<ComplexSummary[]>(() => (loaded.error ? [] : (loaded.data ?? [])), [loaded.error, loaded.data])
  const error = regionsError ?? loaded.error

  const region = regions.find((r) => r.code === code)
  const viewRegion = regions.find((r) => r.code === viewCode) ?? region

  /**
   * 지도에서 시군구를 누르면 그 시군구 단지로 — 지도 판은 시(수원시) 단위라, 구가 나뉜 시는 누른 자리에서 가장 가까운 구.
   * 시도를 누르면 지도만 그 시도로 (공매 지도처럼)
   */
  const pickRegion = (pick: IsoPick, at: LngLat) => {
    if (pick.kind !== 'city') return
    const exact = regions.find((r) => r.code === pick.code)
    const parts = regions.filter((r) => r.code.slice(0, 4) === pick.code.slice(0, 4) && r.name.startsWith(`${pick.name} `))
    const near = (r: Sigungu) => (r.lat - at.lat) ** 2 + (r.lng - at.lng) ** 2
    const next = exact ?? [...parts].sort((a, b) => near(a) - near(b))[0]
    if (next) setCode(next.code)
  }
  const sidos = useMemo(() => [...new Set(regions.map((r) => r.sido))], [regions])

  const visible = useMemo(() => {
    const q = query.trim()
    const list = q ? complexes.filter((c) => c.aptNm.includes(q) || c.umdNm.includes(q)) : complexes
    const sorted = [...list]
    switch (sort) {
      case 'priceAsc':
        sorted.sort((a, b) => a.stats.price - b.stats.price)
        break
      case 'priceDesc':
        sorted.sort((a, b) => b.stats.price - a.stats.price)
        break
      case 'trades':
        sorted.sort((a, b) => b.stats.tradeCount12m - a.stats.tradeCount12m)
        break
      case 'newest':
        sorted.sort((a, b) => (b.buildYear ?? 0) - (a.buildYear ?? 0))
        break
      default:
        sorted.sort((a, b) => a.aptNm.localeCompare(b.aptNm))
    }
    return sorted
  }, [complexes, query, sort])

  const selected = complexes.find((c) => c.id === selectedId) ?? null
  // 손으로 지도를 움직이면 고른 단지를 풀어 요약 카드를 닫는다 (공매 지도처럼)
  const deselect = useCallback(() => setSelectedId(null), [])
  const byId = useMemo(() => new Map(complexes.map((c) => [c.id, c])), [complexes])

  return (
    <div className="flex h-[calc(100vh-53px)] flex-col md:flex-row">
      <aside className="flex w-full flex-col border-r border-slate-100 md:w-[380px]">
        <div className="space-y-2 border-b border-slate-100 p-4">
          <div className="flex gap-2">
            <select
              className="flex-1 rounded-lg border border-slate-200 px-2 py-1.5 text-sm"
              value={region?.sido ?? ''}
              onChange={(e) => {
                const first = regions.find((r) => r.sido === e.target.value)
                if (first) choose(first.code)
              }}
            >
              {sidos.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
            <select
              className="flex-1 rounded-lg border border-slate-200 px-2 py-1.5 text-sm"
              value={code}
              onChange={(e) => choose(e.target.value)}
            >
              {regions
                .filter((r) => r.sido === region?.sido)
                .map((r) => (
                  <option key={r.code} value={r.code}>
                    {r.name}
                  </option>
                ))}
            </select>
          </div>
          <div className="flex gap-2">
            <input
              className="flex-1 rounded-lg border border-slate-200 px-3 py-1.5 text-sm outline-none focus:border-slate-400"
              placeholder="단지명·동 검색"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <select
              className="rounded-lg border border-slate-200 px-2 py-1.5 text-sm"
              value={sort}
              onChange={(e) => setSort(e.target.value as Sort)}
            >
              <option value="trades">거래 많은 순</option>
              <option value="priceAsc">낮은 가격 순</option>
              <option value="priceDesc">높은 가격 순</option>
              <option value="newest">신축 순</option>
              <option value="name">이름 순</option>
            </select>
          </div>
          {/* 인기 단지 — 그 시군구 단지를 조회·관심 점수로 한 줄씩. 누르면 1–10위, 고르면 지도에서 그 단지로 */}
          <TopTenCell
            size="sm"
            className="rounded-lg border border-slate-200"
            basis={POPULAR_BASIS}
            loadKey={code}
            load={(period, signal) => fetchPopularComplexes(code, period, signal)}
            toRows={(d) => ({
              range: popularRange(d, region?.name),
              rows: d.items.map((p) => {
                const c = byId.get(p.complexId)
                return {
                  key: p.complexId,
                  rank: p.rank,
                  title: c?.aptNm ?? '단지 정보 없음',
                  sub: [c && `${c.umdNm} · ${formatManwon(c.stats.price)}`, scoreDetail(p)].filter(Boolean).join(' · '),
                  metric: scoreText(p),
                  onClick: c ? () => setSelectedId(c.id) : undefined,
                  active: p.complexId === selectedId,
                  change: d.prevTo ? p.change : undefined,
                }
              }),
            })}
            empty="이 기간에 이 시군구 단지를 본 사람이 없어요"
          />
          <p className="text-xs text-slate-400">
            {loading
              ? '실거래가를 불러오는 중… 처음 여는 지역은 10초쯤 걸려요'
              : `${visible.length.toLocaleString()}개 단지 · 가격은 최근 6개월 실거래 중앙값`}
          </p>
        </div>

        <div className="flex-1 overflow-y-auto">
          {error != null && (
            <div className="p-4">
              <ApiProblem error={error} />
            </div>
          )}
          <ul>
            {visible.map((c) => (
              <li key={c.id} className="relative">
                {/* 관심 하트 — 다른 탭 목록과 같은 모양. 단지 줄 버튼 안에 넣지 않고 위에 띄운다 */}
                <FavoriteButton type="COMPLEX" id={c.id} snapshot={() => complexSnapshot(c)} small className="absolute top-1/2 right-3 z-10 -translate-y-1/2" />
                <button
                  onClick={() => setSelectedId(c.id)}
                  className={[
                    'block w-full cursor-pointer border-b border-slate-50 py-3 pr-14 pl-4 text-left hover:bg-slate-50',
                    c.id === selectedId ? 'bg-emerald-50' : '',
                  ].join(' ')}
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="truncate text-sm font-semibold text-slate-900">{c.aptNm}</span>
                    <span className="shrink-0 text-sm font-bold text-emerald-700">{formatManwon(c.stats.price)}</span>
                  </div>
                  <div className="mt-0.5 text-xs text-slate-500">
                    {c.umdNm} · {c.buildYear ? `${c.buildYear}년` : '연식 미상'} · 전용 {c.stats.area.toFixed(0)}㎡ · 1년 거래{' '}
                    {c.stats.tradeCount12m}건
                    {c.stats.growthPct != null && (
                      <span className={c.stats.growthPct >= 0 ? 'text-rose-500' : 'text-blue-500'}>
                        {' '}
                        · {c.stats.growthPct > 0 ? '+' : ''}
                        {c.stats.growthPct}%
                      </span>
                    )}
                  </div>
                </button>
              </li>
            ))}
          </ul>
        </div>

      </aside>

      <section className="relative min-h-[320px] flex-1">
        {region && (
          <ComplexMap
            complexes={visible}
            center={selected?.lat != null && selected.lng != null ? { lat: selected.lat, lng: selected.lng } : (viewRegion ?? region)}
            selectedId={selectedId}
            onSelect={setSelectedId}
            startWide
            onRegionClick={pickRegion}
            centerZoom={selected ? 16 : 13}
            onUserMove={deselect}
          />
        )}
        {selected && (
          <div className="absolute bottom-4 left-4 right-4 max-w-sm rounded-xl bg-white/50 p-4 shadow-lg ring-1 ring-slate-200/60 backdrop-blur-md md:right-auto">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-base font-semibold text-slate-900">{selected.aptNm}</p>
                <p className="text-xs text-slate-500">
                  {selected.sggName} {selected.umdNm} {selected.jibun ?? ''}
                  {selected.approximateLocation && ' (위치는 법정동 중심 근사)'}
                </p>
              </div>
              <FavoriteButton type="COMPLEX" id={selected.id} snapshot={() => complexSnapshot(selected)} />
            </div>
            <p className="mt-2 text-sm text-slate-700">
              최근 실거래 중앙값 <b>{formatManwon(selected.stats.price)}</b> (전용 {selected.stats.area}㎡)
            </p>
            <p className="text-xs text-slate-500">
              마지막 거래 {selected.stats.lastDealDate} · {formatManwon(selected.stats.lastDealPrice)}
            </p>
            <Link
              to={`/apt/${selected.id}`}
              className="mt-3 block rounded-lg bg-slate-900 py-2 text-center text-sm font-medium text-white hover:bg-slate-800"
            >
              실거래 상세 보기
            </Link>
          </div>
        )}
      </section>
    </div>
  )
}

/** 관심 탭 지도·목록에 쓸 단지 이름·주소·좌표 */
function complexSnapshot(c: ComplexSummary): FavoriteSnapshot {
  return {
    title: c.aptNm,
    subtitle: `전용 ${c.stats.area.toFixed(0)}㎡ · 최근 실거래 중앙값 ${formatManwon(c.stats.price)}`,
    address: [c.sggName, c.umdNm, c.jibun].filter(Boolean).join(' '),
    lat: c.lat,
    lng: c.lng,
  }
}
