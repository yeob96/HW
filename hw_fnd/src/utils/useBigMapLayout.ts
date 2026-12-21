import { type CSSProperties, useLayoutEffect, useRef, useState } from 'react'

/**
 * 지도 크게 보기 자리 잡기 — 켜지면 화면 맨 위로 올리고 페이지 스크롤을 막은 뒤, 위 메뉴 줄 아래를 지도 틀(fixed)이 다 쓰게.
 * 지도 위에 띄운 검색창 높이를 재서 목록 창·요약 카드가 그 아래부터 오게 한다 (panelTop, 틀 안 기준 px)
 */
export function useBigMapLayout(active: boolean): {
  frameStyle: CSSProperties | undefined
  searchRef: React.RefObject<HTMLDivElement | null>
  panelTop: number
} {
  const searchRef = useRef<HTMLDivElement>(null)
  const [navBottom, setNavBottom] = useState(57)
  const [searchBottom, setSearchBottom] = useState(84)

  useLayoutEffect(() => {
    if (!active) return
    window.scrollTo(0, 0)
    // 위 메뉴 줄 — App 의 첫 줄 (#root 의 첫 요소)
    const nav = document.getElementById('root')?.firstElementChild
    const measureNav = () => setNavBottom(Math.round(nav?.getBoundingClientRect().bottom ?? 57))
    measureNav()
    const { overflow } = document.body.style
    document.body.style.overflow = 'hidden'
    window.addEventListener('resize', measureNav)
    return () => {
      document.body.style.overflow = overflow
      window.removeEventListener('resize', measureNav)
    }
  }, [active])

  useLayoutEffect(() => {
    const el = searchRef.current
    if (!active || !el) return
    const measure = () => setSearchBottom(Math.round(el.offsetTop + el.offsetHeight))
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [active])

  return { frameStyle: active ? { top: navBottom } : undefined, searchRef, panelTop: searchBottom + 8 }
}
