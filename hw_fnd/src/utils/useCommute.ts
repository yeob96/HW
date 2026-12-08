import { useState } from 'react'
import { type CommuteMode, type CommuteRoute, type MeView, type Route, type Workplace, fetchCommuteRoute } from '../api/client'
import { useAuthStore } from '../store/authStore'
import { useLoad } from './useLoad'

/**
 * 매물 → 내 직장 출퇴근 경로 상태. 위치 상자(LocationPanel)가 지도와 '직장까지' 막대(CommuteBar)에 같이 나눠 준다.
 * 자차/대중교통과 '지도에 경로' 는 브라우저에 기억해 다른 매물에서도 그대로.
 */

const MODE_KEY = 'hw-commute-mode'
const SHOW_KEY = 'hw-commute-show'

export interface CommuteState {
  me: MeView | null
  workplace: Workplace | null
  mode: CommuteMode
  setMode: (mode: CommuteMode) => void
  /** 지도에 경로를 그릴지 */
  show: boolean
  setShow: (show: boolean) => void
  /** 지금 조건의 결과 (불러오는 중·오류면 undefined) */
  result: CommuteRoute | undefined
  loading: boolean
  error: unknown
  /** 지도에 그릴 경로 — show 가 켜져 있고 결과가 있을 때만 */
  drawn: Route | null
}

/** 출퇴근 상태 — 위치 상자가 지도와 막대에 같이 나눠 준다 */
export function useCommute(point: { lat: number; lng: number } | null): CommuteState {
  const me = useAuthStore((s) => s.me)
  const workplace = me?.workplace ?? null
  const [mode, setModeState] = useState<CommuteMode>(() => (readStored(MODE_KEY) === 'TRANSIT' ? 'TRANSIT' : 'CAR'))
  const [show, setShowState] = useState(() => readStored(SHOW_KEY) === '1')
  const key =
    me && workplace && point ? `${mode}|${point.lat}|${point.lng}|${workplace.lat}|${workplace.lng}` : null
  const load = useLoad(key, (signal) => fetchCommuteRoute({ lat: point!.lat, lng: point!.lng }, mode, signal))
  const result = !load.loading && !load.error ? load.data : undefined
  return {
    me,
    workplace,
    mode,
    setMode: (next) => {
      setModeState(next)
      writeStored(MODE_KEY, next)
    },
    show,
    setShow: (next) => {
      setShowState(next)
      writeStored(SHOW_KEY, next ? '1' : '0')
    },
    result,
    loading: load.loading,
    error: load.error,
    drawn: show && result ? result.route : null,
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
