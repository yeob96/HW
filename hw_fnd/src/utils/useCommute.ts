import { useState } from 'react'
import { type CommuteMode, type Route, type Workplace, fetchRoute } from '../api/client'
import { useLoad } from './useLoad'

const MODE_KEY = 'hw-commute-mode'

/** 한 가지 이동 수단의 결과 — 아직이면 route·error 둘 다 없다 */
export interface CommuteResult {
  route: Route | null
  error: unknown
}

/** 매물 → 다니는 곳 (출근 방향) 자차·대중교통을 함께 잰다. point 나 workplace 가 없으면 부르지 않는다. settleMs 를 주면 그만큼 머문 뒤에 */
export function useCommute(point: { lat: number; lng: number } | null, workplace: Workplace | null, settleMs = 0): Record<CommuteMode, CommuteResult> {
  const key = point && workplace ? `${point.lat}|${point.lng}|${workplace.lat}|${workplace.lng}` : null
  const car = useLoad(key, (signal) => fetchRoute(point!, workplace!, 'CAR', signal), settleMs)
  const transit = useLoad(key, (signal) => fetchRoute(point!, workplace!, 'TRANSIT', signal), settleMs)
  const result = (l: { data: Route | undefined; error: unknown; loading: boolean }): CommuteResult => ({ route: key && !l.loading && !l.error ? (l.data ?? null) : null, error: key && !l.loading ? l.error : null })
  return { CAR: result(car), TRANSIT: result(transit) }
}

/** 고른 이동 수단 — 브라우저에 기억해 다른 매물에서도 그대로 */
export function useCommuteMode(): [CommuteMode, (mode: CommuteMode) => void] {
  const [mode, setMode] = useState<CommuteMode>(() => {
    try {
      return localStorage.getItem(MODE_KEY) === 'CAR' ? 'CAR' : 'TRANSIT'
    } catch {
      return 'TRANSIT'
    }
  })
  return [
    mode,
    (next) => {
      setMode(next)
      try {
        localStorage.setItem(MODE_KEY, next)
      } catch {
        // 저장이 막혀 있어도 화면은 그대로 바뀐다
      }
    },
  ]
}
