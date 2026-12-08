import { useState } from 'react'
import { type CommuteRoute, type Place, type Route, type Workplace, searchPlaces } from '../api/client'
import { useAuthStore } from '../store/authStore'
import { useUiStore } from '../store/uiStore'
import type { CommuteState } from '../utils/useCommute'
import { useLoad } from '../utils/useLoad'
import { ApiProblem } from './ApiProblem'
import { ROUTE_LEG_COLORS, ROUTE_LEG_LABELS, describeLeg, formatDistance, formatMinutes } from './routeLayer'

/**
 * 매물 상세의 '직장까지' — 위치 상자(LocationPanel) 지도 아래.
 *
 *  - 로그인 안 함 → 로그인 안내
 *  - 직장 없음 → 그 자리에서 장소 검색으로 직장 정하기
 *  - 직장 있음 → 자차/대중교통 소요시간, 대중교통이면 구간(도보·버스·지하철), '지도에 경로' 를 켜면 위 지도에 선을 그린다
 *
 * 방향은 출근(매물 → 직장). 자차/대중교통과 '지도에 경로' 는 브라우저에 기억해 다른 매물에서도 그대로.
 */

export function CommuteBar({ state, approximate }: { state: CommuteState; approximate?: boolean }) {
  const openAuthModal = useUiStore((s) => s.openAuthModal)
  const [picking, setPicking] = useState(false)
  const { me, workplace, mode, setMode, show, setShow, result, loading, error } = state

  if (!me) {
    return (
      <div className="mt-3 flex items-center gap-3 rounded-lg border border-dashed border-neutral-300 px-3 py-2.5 text-xs text-neutral-500 dark:border-neutral-700 dark:text-neutral-400">
        <span>로그인하면 직장까지 출퇴근 시간과 경로를 바로 볼 수 있어요.</span>
        <button
          type="button"
          onClick={() => openAuthModal('로그인하면 직장까지 출퇴근 시간을 볼 수 있어요.')}
          className="ml-auto shrink-0 cursor-pointer rounded-md bg-neutral-900 px-2.5 py-1 text-xs font-medium text-white hover:bg-neutral-700 dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-white"
        >
          로그인
        </button>
      </div>
    )
  }

  if (!workplace || picking) {
    return (
      <WorkplacePicker
        current={workplace}
        onDone={() => setPicking(false)}
        onCancel={workplace ? () => setPicking(false) : undefined}
      />
    )
  }

  return (
    <section aria-label="직장까지 출퇴근" className="mt-3 rounded-lg border border-neutral-200 px-3 py-2.5 dark:border-neutral-700">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-semibold text-neutral-900 dark:text-neutral-50">직장까지</span>
        <div role="radiogroup" aria-label="이동 수단" className="flex rounded-md bg-neutral-100 p-0.5 text-xs dark:bg-neutral-800">
          {(['CAR', 'TRANSIT'] as const).map((m) => (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={mode === m}
              onClick={() => setMode(m)}
              className={`cursor-pointer rounded px-2 py-0.5 transition-colors ${
                mode === m
                  ? 'bg-white font-semibold text-neutral-900 shadow-sm dark:bg-neutral-600 dark:text-white'
                  : 'text-neutral-500 hover:text-neutral-800 dark:text-neutral-400 dark:hover:text-neutral-100'
              }`}
            >
              {m === 'CAR' ? '자차' : '대중교통'}
            </button>
          ))}
        </div>
        <span className="ml-auto flex min-w-0 items-center gap-1 text-xs text-neutral-500 dark:text-neutral-400">
          <span className="truncate" title={workplace.address ?? undefined}>
            {workplace.name || workplace.address || '내 직장'}
          </span>
          <button
            type="button"
            onClick={() => setPicking(true)}
            className="shrink-0 cursor-pointer text-orange-600 hover:underline dark:text-orange-400"
          >
            변경
          </button>
        </span>
      </div>

      {error ? (
        <div className="mt-2">
          <ApiProblem error={error} />
        </div>
      ) : result ? (
        <>
          <div className="mt-2 flex items-center gap-3">
            <p
              className={`leading-none font-bold whitespace-nowrap text-neutral-900 dark:text-neutral-50 ${result.route.minutes >= 60 ? 'text-xl' : 'text-2xl'}`}
            >
              {formatMinutes(result.route.minutes)}
            </p>
            <label className="ml-auto flex shrink-0 cursor-pointer items-center gap-1.5 text-xs text-neutral-700 select-none dark:text-neutral-200">
              <input
                type="checkbox"
                checked={show}
                onChange={(e) => setShow(e.target.checked)}
                className="h-3.5 w-3.5 cursor-pointer accent-orange-500"
              />
              지도에 경로
            </label>
          </div>
          <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">{routeFacts(result)}</p>
          {result.route.mode === 'TRANSIT' && <LegStrip route={result.route} />}
          {approximate && <p className="mt-1.5 text-[11px] text-neutral-400">근처 위치 기준이라 실제와 조금 다를 수 있어요.</p>}
        </>
      ) : (
        <p className="mt-2 text-xs text-neutral-400" aria-live="polite">
          {loading ? '경로를 찾는 중…' : ''}
        </p>
      )}
    </section>
  )
}

/** "16.5km · 통행료 1,000원", "환승 1회 · 1,500원 · 직선 12.3km" */
function routeFacts({ route, straightKm }: CommuteRoute): string {
  const parts: string[] = []
  if (route.mode === 'CAR') {
    parts.push(formatDistance(route.distanceM))
    if (route.fare) parts.push(`통행료 ${route.fare.toLocaleString()}원`)
  } else {
    if (route.transfers != null) parts.push(route.transfers === 0 ? '환승 없음' : `환승 ${route.transfers}회`)
    if (route.fare) parts.push(`${route.fare.toLocaleString()}원`)
    if (straightKm != null) parts.push(`직선 ${straightKm}km`)
  }
  return parts.join(' · ')
}

/** 대중교통 구간 — 시간 비율만큼 색 막대 + 아래에 순서대로 */
function LegStrip({ route }: { route: Route }) {
  const total = route.legs.reduce((sum, l) => sum + Math.max(l.minutes, 1), 0)
  return (
    <div className="mt-2">
      <div className="flex h-1.5 overflow-hidden rounded-full" aria-hidden>
        {route.legs.map((leg, i) => (
          <span
            key={i}
            style={{ width: `${(Math.max(leg.minutes, 1) / total) * 100}%`, background: ROUTE_LEG_COLORS[leg.type] }}
            className={leg.type === 'WALK' ? 'opacity-40' : ''}
          />
        ))}
      </div>
      <ol className="mt-1.5 space-y-0.5">
        {route.legs.map((leg, i) => (
          <li key={i} className="flex items-center gap-1.5 text-[11px] text-neutral-600 dark:text-neutral-300">
            <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: ROUTE_LEG_COLORS[leg.type] }} aria-label={ROUTE_LEG_LABELS[leg.type]} />
            <span className="truncate" title={describeLeg(leg)}>
              {describeLeg(leg)}
            </span>
          </li>
        ))}
      </ol>
    </div>
  )
}

/** 직장 정하기 — 회사·건물 이름이나 주소로 찾아 고른다 */
function WorkplacePicker({
  current,
  onDone,
  onCancel,
}: {
  current: Workplace | null
  onDone: () => void
  onCancel?: () => void
}) {
  const setWorkplace = useAuthStore((s) => s.setWorkplace)
  const [query, setQuery] = useState('')
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const q = query.trim()
  const found = useLoad(q.length >= 2 ? q : null, (signal) => searchPlaces(q, signal), 300)
  const places = q.length >= 2 ? (found.data ?? []).slice(0, 5) : []

  const pick = async (place: Place) => {
    setSaving(true)
    setMessage(null)
    const res = await setWorkplace({ name: place.name, address: place.address, lat: place.lat, lng: place.lng })
    setSaving(false)
    if (res.ok) onDone()
    else setMessage(res.error ?? '직장을 저장하지 못했어요.')
  }

  const remove = async () => {
    setSaving(true)
    const res = await setWorkplace(null)
    setSaving(false)
    if (res.ok) onDone()
    else setMessage(res.error ?? '직장을 지우지 못했어요.')
  }

  return (
    <section aria-label="직장 정하기" className="mt-3 rounded-lg border border-neutral-200 px-3 py-2.5 dark:border-neutral-700">
      <div className="flex items-center gap-2">
        <p className="text-xs font-semibold text-neutral-900 dark:text-neutral-50">
          {current ? '직장 바꾸기' : '직장을 정하면 출퇴근 시간을 바로 볼 수 있어요'}
        </p>
        {onCancel && (
          <button type="button" onClick={onCancel} className="ml-auto cursor-pointer text-xs text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100">
            취소
          </button>
        )}
      </div>
      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="회사·건물 이름이나 주소 (예: 판교역, 테헤란로 152)"
        aria-label="직장 검색"
        disabled={saving}
        className="mt-2 w-full rounded-md border border-neutral-300 bg-white px-2.5 py-1.5 text-sm text-neutral-900 placeholder:text-neutral-400 focus:border-orange-500 focus:outline-none dark:border-neutral-600 dark:bg-neutral-900 dark:text-neutral-100"
      />
      {q.length >= 2 && (
        <ul className="mt-1.5 max-h-48 overflow-y-auto" aria-label="검색 결과">
          {found.loading && places.length === 0 && <li className="px-1 py-1.5 text-xs text-neutral-400">찾는 중…</li>}
          {!found.loading && !found.error && places.length === 0 && (
            <li className="px-1 py-1.5 text-xs text-neutral-400">검색 결과가 없어요.</li>
          )}
          {found.error != null && <li className="px-1 py-1.5 text-xs text-red-600">검색하지 못했어요.</li>}
          {places.map((p) => (
            <li key={`${p.name}|${p.lat}|${p.lng}`}>
              <button
                type="button"
                disabled={saving}
                onClick={() => pick(p)}
                className="w-full cursor-pointer rounded-md px-1.5 py-1.5 text-left hover:bg-neutral-100 disabled:cursor-wait dark:hover:bg-neutral-800"
              >
                <span className="block truncate text-sm text-neutral-900 dark:text-neutral-100">{p.name}</span>
                <span className="block truncate text-[11px] text-neutral-500 dark:text-neutral-400">{p.address}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {current && (
        <button type="button" onClick={remove} disabled={saving} className="mt-2 cursor-pointer text-[11px] text-neutral-400 hover:text-red-600 hover:underline">
          직장 지우기
        </button>
      )}
      {message && <p className="mt-1.5 text-xs text-red-600">{message}</p>}
    </section>
  )
}
