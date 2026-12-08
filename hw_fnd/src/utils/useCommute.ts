import { useState } from 'react'
import { type CommuteMode, type CommuteRoute, type MeView, type Route, type Workplace, fetchCommuteRoute } from '../api/client'
import { useAuthStore } from '../store/authStore'
import { useLoad } from './useLoad'

/**
 * 매물 → 내 직장 출퇴근 경로. 위치 크게 보기 창(LocationPanel 의 MapModal)이 '직장까지 거리 계산하기' 를 누른 뒤에만 부른다.
 * 자차/대중교통은 브라우저에 기억해 다른 매물에서도 그대로.
 */

const MODE_KEY = 'hw-commute-mode'

export interface CommuteState {
  me: MeView | null
  workplace: Workplace | null
  mode: CommuteMode
  setMode: (mode: CommuteMode) => void
  /** 지금 조건의 결과 (불러오는 중·오류면 undefined) */
  result: CommuteRoute | undefined
  loading: boolean
  error: unknown
  /** 지도에 그릴 경로 */
  drawn: Route | null
}

/**
 * @param enabled 계산하라고 눌렀는지 — 로그인했고 직장이 있어야 실제로 부른다
 */
export function useCommute(point: { lat: number; lng: number } | null, enabled: boolean): CommuteState {
  const me = useAuthStore((s) => s.me)
  const workplace = me?.workplace ?? null
  const [mode, setModeState] = useState<CommuteMode>(() => (readStored(MODE_KEY) === 'TRANSIT' ? 'TRANSIT' : 'CAR'))
  const key =
    enabled && me && workplace && point
      ? `${mode}|${point.lat}|${point.lng}|${workplace.lat}|${workplace.lng}`
      : null
  const load = useLoad(key, (signal) => fetchCommuteRoute({ lat: point!.lat, lng: point!.lng }, mode, signal))
  const result = key && !load.loading && !load.error ? load.data : undefined
  return {
    me,
    workplace,
    mode,
    setMode: (next) => {
      setModeState(next)
      writeStored(MODE_KEY, next)
    },
    result,
    loading: load.loading,
    error: load.error,
    drawn: result ? result.route : null,
  }
}

function readStored(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function writeStored(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
  } catch {
    // 저장이 막혀 있어도 화면은 그대로 바뀐다
  }
}
