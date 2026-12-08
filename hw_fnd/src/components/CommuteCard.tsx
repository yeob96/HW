import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { type CommuteRoute, type Place, type Route, type Workplace, searchPlaces } from '../api/client'
import { useAuthStore } from '../store/authStore'
import type { CommuteState } from '../utils/useCommute'
import { useLoad } from '../utils/useLoad'
import { ApiProblem } from './ApiProblem'
import { ROUTE_LEG_COLORS, ROUTE_LEG_LABELS, describeLeg, formatDistance, formatMinutes } from './routeLayer'

/**
 * 위치 크게 보기 창의 '직장까지' — '직장까지 거리 계산하기' 를 누른 뒤 지도 왼쪽 위에 뜨는 결과 카드.
 * 자차/대중교통 소요시간·거리, 대중교통이면 구간(도보·버스·지하철). 경로 선은 지도(OnbidLocationMap)가 그린다.
 * 방향은 출근(매물 → 직장).
 */
export function CommuteCard({
  state,
  approximate,
  onChangeWorkplace,
  onClose,
}: {
  state: CommuteState
  approximate?: boolean
  onChangeWorkplace: () => void
  onClose: () => void
}) {
  const { workplace, mode, setMode, result, loading, error } = state
  return (
    <section
      aria-label="직장까지 출퇴근"
      className="absolute top-3 left-3 z-10 w-[min(20rem,calc(100%-5rem))] rounded-xl border border-neutral-200 bg-white/95 p-3 shadow-lg backdrop-blur dark:border-neutral-700 dark:bg-neutral-900/95"
    >
      <div className="flex items-center gap-2">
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
        <button
          type="button"
          onClick={onClose}
          aria-label="경로 지우기"
          title="경로 지우기"
          className="ml-auto flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full text-neutral-400 hover:bg-neutral-100 hover:text-neutral-800 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
            <path d="M18 6 6 18M6 6l12 12" />
          </svg>
        </button>
      </div>

      {error ? (
        <div className="mt-2">
          <ApiProblem error={error} />
        </div>
      ) : result ? (
        <>
          <p className="mt-2 text-2xl leading-none font-bold whitespace-nowrap text-neutral-900 dark:text-neutral-50">
            {formatMinutes(result.route.minutes)}
          </p>
          <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">{routeFacts(result)}</p>
          {result.route.mode === 'TRANSIT' && <LegStrip route={result.route} />}
          {approximate && <p className="mt-1.5 text-[11px] text-neutral-400">근처 위치 기준이라 실제와 조금 다를 수 있어요.</p>}
        </>
      ) : (
        <p className="mt-2 text-xs text-neutral-400" aria-live="polite">
          {loading ? '경로를 찾는 중…' : ''}
        </p>
      )}

      {workplace && (
        <p className="mt-2 flex min-w-0 items-center gap-1 border-t border-neutral-100 pt-2 text-[11px] text-neutral-500 dark:border-neutral-800 dark:text-neutral-400">
          <span className="shrink-0">도착</span>
          <span className="truncate font-medium text-neutral-700 dark:text-neutral-200" title={workplace.address ?? undefined}>
            {workplace.name || workplace.address || '내 직장'}
          </span>
          <button
            type="button"
            onClick={onChangeWorkplace}
            className="ml-auto shrink-0 cursor-pointer text-orange-600 hover:underline dark:text-orange-400"
          >
            변경
          </button>
        </p>
      )}
    </section>
  )
}

/** "16.5km · 통행료 1,000원 · 직선 12.3km", "16.5km · 환승 1회 · 1,500원 · 직선 12.3km" */
function routeFacts({ route, straightKm }: CommuteRoute): string {
  const parts: string[] = [formatDistance(route.distanceM)]
  if (route.mode === 'CAR') {
    if (route.fare) parts.push(`통행료 ${route.fare.toLocaleString()}원`)
  } else {
    if (route.transfers != null) parts.push(route.transfers === 0 ? '환승 없음' : `환승 ${route.transfers}회`)
    if (route.fare) parts.push(`${route.fare.toLocaleString()}원`)
  }
  if (straightKm != null) parts.push(`직선 ${straightKm}km`)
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

/**
 * 직장 주소 저장 창 — 회사·건물 이름이나 주소로 찾아 하나 고르고 '저장하기'.
 * 위치 크게 보기 창(z-900) 위, 로그인 창(z-1000) 아래. Esc 는 이 창만 닫는다.
 */
export function WorkplaceModal({
  current,
  onClose,
  onSaved,
}: {
  current: Workplace | null
  onClose: () => void
  onSaved: () => void
}) {
  const setWorkplace = useAuthStore((s) => s.setWorkplace)
  const [query, setQuery] = useState('')
  const [picked, setPicked] = useState<Place | null>(null)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const q = query.trim()
  const found = useLoad(q.length >= 2 ? q : null, (signal) => searchPlaces(q, signal), 300)
  const places = q.length >= 2 ? (found.data ?? []).slice(0, 8) : []

  useEffect(() => {
    // 캡처 단계에서 먼저 받아 막는다 — 뒤의 크게 보기 창까지 Esc 로 닫히지 않게
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      onClose()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onClose])

  const save = async (place: Place | null = picked) => {
    if (!place) return
    setSaving(true)
    setMessage(null)
    const res = await setWorkplace({ name: place.name, address: place.address, lat: place.lat, lng: place.lng })
    setSaving(false)
    if (res.ok) onSaved()
    else setMessage(res.error ?? '직장을 저장하지 못했어요.')
  }

  const remove = async () => {
    setSaving(true)
    const res = await setWorkplace(null)
    setSaving(false)
    if (res.ok) onClose()
    else setMessage(res.error ?? '직장을 지우지 못했어요.')
  }

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="직장 주소 저장"
      className="fixed inset-0 z-[950] flex items-center justify-center bg-black/50 p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[80vh] w-full max-w-md flex-col rounded-2xl border border-neutral-200 bg-white p-5 shadow-2xl dark:border-neutral-800 dark:bg-neutral-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start gap-3">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-50">직장 주소 저장</h2>
            <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
              {current
                ? `지금 직장: ${current.name || current.address || '내 직장'}`
                : '직장을 저장하면 매물마다 출퇴근 시간을 바로 계산해 드려요.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="닫기"
            className="ml-auto flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>

        <input
          type="search"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setPicked(null)
          }}
          placeholder="회사·건물 이름이나 주소 (예: 판교역, 테헤란로 152)"
          aria-label="직장 주소 검색"
          autoFocus
          disabled={saving}
          className="mt-4 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 placeholder:text-neutral-400 focus:border-orange-500 focus:outline-none dark:border-neutral-600 dark:bg-neutral-950 dark:text-neutral-100"
        />

        <ul className="mt-2 min-h-24 flex-1 overflow-y-auto" role="listbox" aria-label="검색 결과">
          {q.length < 2 && <li className="px-1 py-2 text-xs text-neutral-400">두 글자 이상 입력하면 찾아 드려요.</li>}
          {q.length >= 2 && found.loading && places.length === 0 && <li className="px-1 py-2 text-xs text-neutral-400">찾는 중…</li>}
          {q.length >= 2 && !found.loading && !found.error && places.length === 0 && (
            <li className="px-1 py-2 text-xs text-neutral-400">검색 결과가 없어요.</li>
          )}
          {found.error != null && q.length >= 2 && <li className="px-1 py-2 text-xs text-red-600">검색하지 못했어요.</li>}
          {places.map((p) => {
            const selected = picked === p
            return (
              <li key={`${p.name}|${p.lat}|${p.lng}`} role="option" aria-selected={selected}>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setPicked(p)}
                  onDoubleClick={() => void save(p)}
                  className={`w-full cursor-pointer rounded-lg border px-2.5 py-2 text-left transition-colors ${
                    selected
                      ? 'border-orange-500 bg-orange-50 dark:bg-orange-500/10'
                      : 'border-transparent hover:bg-neutral-100 dark:hover:bg-neutral-800'
                  }`}
                >
                  <span className="block truncate text-sm text-neutral-900 dark:text-neutral-100">{p.name}</span>
                  <span className="block truncate text-[11px] text-neutral-500 dark:text-neutral-400">{p.address}</span>
                </button>
              </li>
            )
          })}
        </ul>

        {message && <p className="mt-2 text-xs text-red-600">{message}</p>}

        <div className="mt-4 flex items-center gap-2">
          {current && (
            <button type="button" onClick={remove} disabled={saving} className="cursor-pointer text-xs text-neutral-400 hover:text-red-600 hover:underline">
              직장 지우기
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="ml-auto cursor-pointer rounded-lg px-3 py-2 text-sm text-neutral-600 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800"
          >
            취소
          </button>
          <button
            type="button"
            onClick={() => void save()}
            disabled={!picked || saving}
            className="cursor-pointer rounded-lg bg-orange-500 px-4 py-2 text-sm font-semibold text-white hover:bg-orange-600 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {saving ? '저장 중…' : '저장하기'}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
