/**
 * 시세 지도를 어디서 시작할지.
 *
 * 로그인했으면 관심 → 내 집 차례로 있는 것을 목록으로, 없거나 손님이면 지난번에 보던 곳(시도·시군구·동·단지)에서,
 * 처음 온 사람은 지금 있는 곳(GPS)의 시도에서. 보던 곳과 위치는 이 브라우저 안에서만 쓴다 — 서버로 보내지 않는다.
 */

/** 마지막으로 보던 곳 — 아래 단계는 없을 수 있다 */
export interface LastPlace {
  /** 시도 이름 (경기도) */
  sido: string
  /** 시군구 코드 5자리 */
  code: string | null
  /** 행정동 칸 코드 */
  area: string | null
  complexId: string | null
}

/** 내 목록 — 관심(하트)·내 집(주거 등록) */
export type MineKind = 'favorites' | 'homes'
export const mineLabel = (kind: MineKind) => (kind === 'homes' ? '내 집' : '관심')

export type Start = { kind: 'mine'; list: MineKind } | { kind: 'resume'; place: LastPlace } | { kind: 'locate' }

/**
 * @param loggedIn 로그인했는지
 * @param favorites 관심 수 — 아직 받는 중이면 null
 * @param homes 등록한 집 수 — 아직 받는 중이면 null
 * @returns 아직 정할 수 없으면(받는 중) null
 */
export function decideStart({ loggedIn, favorites, homes, last }: { loggedIn: boolean; favorites: number | null; homes: number | null; last: LastPlace | null }): Start | null {
  if (loggedIn) {
    if (favorites == null) return null
    if (favorites > 0) return { kind: 'mine', list: 'favorites' }
    if (homes == null) return null
    if (homes > 0) return { kind: 'mine', list: 'homes' }
  }
  return last ? { kind: 'resume', place: last } : { kind: 'locate' }
}

const KEY = 'hw-last-place'
const textOrNull = (v: unknown) => (typeof v === 'string' && v !== '' ? v : null)

/** 저장된 글 → 보던 곳. 모르는 모양이면 null */
export function parsePlace(raw: string | null): LastPlace | null {
  if (!raw) return null
  try {
    const v = JSON.parse(raw) as Record<string, unknown> | null
    const sido = textOrNull(v?.sido)
    if (!v || !sido) return null
    const code = textOrNull(v.code)
    // 시군구 없이 동·단지만 있으면 찾아갈 수 없다
    return { sido, code, area: code && textOrNull(v.area), complexId: code && textOrNull(v.complexId) }
  } catch {
    return null
  }
}

export function readLastPlace(): LastPlace | null {
  try {
    return parsePlace(localStorage.getItem(KEY))
  } catch {
    return null // 저장소를 막아 둔 브라우저 — 처음 온 것으로
  }
}

export function saveLastPlace(place: LastPlace): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(place))
  } catch {
    /* 저장하지 못하면 다음에 처음처럼 연다 */
  }
}
