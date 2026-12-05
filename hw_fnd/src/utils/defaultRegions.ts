import { useAuthStore } from '../store/authStore'

/**
 * 지역 검색 기본값 — 로그인한 회원이 톱니바퀴로 정해 둔 지역을 목록 화면 첫 상태에 채운다.
 *
 * 값은 "시도", "시도>시군구", "시도>시군구>읍면동" 경로 목록이다.
 * 시도만 고르는 화면(임대)에서는 시도까지만 남기고 겹치는 것을 합친다.
 */
export function toPickerDepth(paths: string[], sidoOnly: boolean): string[] {
  if (!sidoOnly) return [...paths]
  const out: string[] = []
  for (const p of paths) {
    const sido = p.split('>')[0]
    if (sido && !out.includes(sido)) out.push(sido)
  }
  return out
}

/** 지금 로그인한 회원의 기본 지역 (없으면 빈 목록 = 전국) */
export function currentDefaultRegions(sidoOnly = false): string[] {
  const me = useAuthStore.getState().me
  return toPickerDepth(me?.defaultRegions ?? [], sidoOnly)
}

/** 화면 표기 — "서울특별시 강남구 외 2곳" */
export function describeRegions(paths: string[]): string {
  if (paths.length === 0) return '전국'
  const first = paths[0].split('>').join(' ')
  return paths.length === 1 ? first : `${first} 외 ${paths.length - 1}곳`
}
