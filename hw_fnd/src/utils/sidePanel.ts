import { type ReactNode, useEffect, useState } from 'react'

// 지도 옆 창(SidePanelFrame)과 그 창을 띄우는 화면이 같이 쓰는 셈·모양

/** 좁은 화면에서 반만 열었을 때 창의 가장 낮은 높이 */
export const NARROW_MIN_H = 240
/** 좁은 화면에서 끝까지 내렸을 때 남는 높이 (rem) — 손잡이와 이름·주소 줄까지. 목록에서 넘겨 보는 중이면 손잡이 줄에 '관심 2 / 7' 이 있어 조금 높다 */
export const narrowPeekRem = (paged: boolean, swipe = false) => (paged ? 6 : 5.5) + (swipe ? SWIPE_BAR_REM : 0)
/** 넘겨 보는 카드의 단추 줄 높이 (rem) — 끝까지 내려도 단추는 남는다 */
const SWIPE_BAR_REM = 4.5

/** 좁은 화면에서 창의 자리 — 이름·주소만 / 아래 반 / 위까지 */
export type SheetPos = 'down' | 'half' | 'up'
const SHEET: SheetPos[] = ['down', 'half', 'up']
/** dy(px, 아래가 +)만큼 밀었을 때의 자리 — 한 단계씩, 화면을 거의 다 밀면 두 단계 */
export function slid(pos: SheetPos, dy: number): SheetPos {
  const steps = Math.abs(dy) > window.innerHeight * 0.6 ? 2 : 1
  const i = SHEET.indexOf(pos) - Math.sign(dy) * steps
  return SHEET[Math.max(0, Math.min(SHEET.length - 1, i))]
}

/** 목록(관심·내 집)에서 하나씩 넘겨 보기 — 둘 이상일 때만. 맨 끝에서 다음은 맨 처음, 맨 처음에서 앞은 맨 끝 (nextIndex) */
export interface PanelPager {
  /** 관심 · 내 집 */
  label: string
  index: number
  total: number
  go: (step: 1 | -1) => void
  /** 어느 쪽에서 넘어왔는지 — 다음(1)이면 내용이 오른쪽에서, 앞(-1)이면 왼쪽에서 들어온다. 새로 연 것은 0 */
  from: -1 | 0 | 1
}

/** 소개팅 앱처럼 넘기는 카드로 — 오른쪽으로 밀면 좋아요, 왼쪽으로 밀면 넘기기 (추천 넘겨 보기, DeckScreen) */
export interface PanelSwipe {
  decide: (like: boolean) => void
  /** 정해져서 날아가는 쪽 — 좋아요 1, 넘기기 -1 */
  flying: 1 | -1 | null
  /** 되돌려서 돌아온 카드면 날아갔던 쪽 */
  back: 1 | -1 | null
  /** 내용 맨 위 — 왜 골랐는지 */
  lead: ReactNode
  /** 이름 오른쪽 ⋯ — 추천에서 안 보기·차단·신고 */
  menu: ReactNode
  /** 창 맨 아래 단추 줄 */
  actions: ReactNode
}

/** 이만큼(px) 밀면 놓았을 때 정해진다 */
const DECIDE_PX = 110
/** 짧게 튕겨도 정해지는 빠르기 (px/ms) */
const FLICK = 0.5
/** 민 거리와 걸린 시간 → 좋아요(1)·넘기기(-1)·제자리(0) */
export function decided(dx: number, ms: number): 1 | -1 | 0 {
  const far = Math.abs(dx) >= DECIDE_PX || (Math.abs(dx) > 36 && Math.abs(dx) / Math.max(ms, 1) > FLICK)
  return far ? (dx > 0 ? 1 : -1) : 0
}
/** 미는 동안 도장이 얼마나 또렷한지 -1 ~ 1 */
export const leaning = (dx: number) => Math.max(-1, Math.min(1, dx / DECIDE_PX))

/** 좁은 화면에서 창의 위 끝 — 창과 그 뒤에 겹쳐 두는 것이 같은 셈을 쓴다 */
export const panelTopStyle = (top: number, narrow: boolean, pos: SheetPos, peekRem: number): string | number =>
  !narrow || pos === 'up' ? top : pos === 'down' ? `calc(100% - 12px - ${peekRem}rem)` : `max(${top}px, min(50%, calc(100% - ${12 + NARROW_MIN_H}px)))`

/** 머리 부분의 닫기·알림 단추 — 관심(FavoriteButton small)과 같은 크기·테두리·색 */
export const panelIconBtn =
  'flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-neutral-200 text-neutral-400 transition-colors hover:border-neutral-400 hover:text-neutral-600 dark:border-neutral-700 dark:hover:border-neutral-500 dark:hover:text-neutral-200'

/** 2.5초 뒤에 사라지는 글 */
export function useToast(): [string | null, (text: string) => void] {
  const [toast, setToast] = useState<string | null>(null)
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 2500)
    return () => clearTimeout(t)
  }, [toast])
  return [toast, setToast]
}

/** 이름 글자 크기 — 휴대폰 폭에서 한 줄에 안 들어가면 조금 작게, 더 길면 작은 글자 두 줄로 (줄 높이가 같아 머리 부분은 커지지 않는다).
 * 그 이름이 큰 글자(한 글자 18px)로 한 줄에 다 들어갈 만큼 넓으면(@xs 320px · @md 448px) 큰 글자로
 */
export function nameSize(name: string): string {
  // 한글 한 글자를 1 로 — 영문·숫자는 그보다 좁다
  const width = [...name].reduce((w, ch) => w + (ch >= 'ㄱ' ? 1 : 0.6), 0)
  if (width <= 10) return 'truncate text-lg'
  if (width <= 11.5) return 'truncate text-base @xs:text-lg'
  if (width <= 17) return 'line-clamp-2 pb-0.5 text-sm leading-4 @xs:line-clamp-1 @xs:text-lg @xs:leading-7'
  return `line-clamp-2 pb-0.5 text-sm leading-4 ${width <= 24 ? '@md:line-clamp-1 @md:text-lg @md:leading-7' : ''}`
}

/** 창에 띄운 것 — 닫아도(null) 옆으로 스르륵 빠질 동안(0.5초 + 여유)은 마지막 것을 남긴다 */
export function useLinger<T>(value: T | null): T | null {
  const [shown, setShown] = useState(value)
  if (value !== null && value !== shown) setShown(value)
  useEffect(() => {
    if (value !== null || shown === null) return
    const t = setTimeout(() => setShown(null), 550)
    return () => clearTimeout(t)
  }, [value, shown])
  return shown
}
