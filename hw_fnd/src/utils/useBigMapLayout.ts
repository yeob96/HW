import { type CSSProperties, useEffect, useLayoutEffect, useRef, useState } from 'react'

/** 접은 검색창 손잡이 높이 (px) — 아파트 시세와 같다 */
export const BIG_HANDLE_H = 26
/** 검색창을 접었을 때 창의 위 끝 (px) */
const FOLDED_TOP = 12
/** 넓은 화면에서 왼쪽 목록 창의 오른쪽 끝 (px, left 16 + 폭 384) */
const LIST_RIGHT = 400
/** 요약 카드의 오른쪽 끝 (px, 목록 창 오른쪽 + 12 + 폭 320) */
const CARD_RIGHT = 732
/** 손잡이('검색 ⌄') 폭의 절반 + 여유 (px) */
const HANDLE_HALF = 48

/**
 * 지도 크게 보기 자리 잡기 — 켜지면 화면 맨 위로 올리고 페이지 스크롤을 막은 뒤, 위 메뉴 줄 아래를 지도 틀(fixed)이 다 쓰게.
 * 지도 위에 띄운 검색창 덩어리(검색창·손잡이) 높이를 재서 목록 창·요약 카드가 그 아래부터 오게 한다 (panelTop, 틀 안 기준 px).
 *
 * 검색창 접기 (아파트 시세와 같은 손잡이) — 무언가를 고르면(selectionKey 가 생기면) 위로 스르륵 접고, 손잡이를 누르면 내려오고 다시 누르면 올라간다.
 * 손잡이로 고른 뜻은 다른 것을 고르면 다시 저절로
 */
export function useBigMapLayout(
  active: boolean,
  selectionKey: string | null = null,
): {
  frameStyle: CSSProperties | undefined
  overlayRef: React.RefObject<HTMLDivElement | null>
  panelTop: number
  folded: boolean
  toggleFold: () => void
  overlayH: number
} {
  const overlayRef = useRef<HTMLDivElement>(null)
  const [navBottom, setNavBottom] = useState(57)
  const [overlayH, setOverlayH] = useState(84)
  const [viewW, setViewW] = useState(() => window.innerWidth)

  const [pref, setPref] = useState<boolean | null>(null)
  const [prevKey, setPrevKey] = useState(selectionKey)
  if (selectionKey !== prevKey) {
    setPrevKey(selectionKey)
    setPref(null)
  }
  const folded = active && (pref == null ? selectionKey != null : !pref)

  useLayoutEffect(() => {
    if (!active) return
    window.scrollTo(0, 0)
    // 위 메뉴 줄 — App 의 첫 줄 (#root 의 첫 요소)
    const nav = document.getElementById('root')?.firstElementChild
    const measure = () => {
      setNavBottom(Math.round(nav?.getBoundingClientRect().bottom ?? 57))
      setViewW(window.innerWidth)
    }
    measure()
    const { overflow } = document.body.style
    document.body.style.overflow = 'hidden'
    window.addEventListener('resize', measure)
    return () => {
      document.body.style.overflow = overflow
      window.removeEventListener('resize', measure)
    }
  }, [active])

  useEffect(() => {
    const el = overlayRef.current
    if (!active || !el) return
    const measure = () => setOverlayH(el.offsetHeight)
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [active])

  // 접었을 때 목록 창·카드가 가운데 손잡이 자리까지 닿으면 손잡이 바로 아래로 (겹치지 않게), 안 닿으면 위 메뉴 줄 바로 아래로.
  // 휴대폰은 카드가 가로를 다 쓰고 목록 창은 아래 반이다
  const reach = viewW < 640 ? (selectionKey != null ? viewW : 0) : selectionKey != null ? CARD_RIGHT : LIST_RIGHT
  const foldedTop = reach > viewW / 2 - HANDLE_HALF ? BIG_HANDLE_H + 6 : FOLDED_TOP
  return {
    frameStyle: active ? { top: navBottom } : undefined,
    overlayRef,
    panelTop: folded ? foldedTop : overlayH + 8,
    folded,
    toggleFold: () => setPref(folded),
    overlayH,
  }
}
