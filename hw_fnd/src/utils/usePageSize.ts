import { type RefObject, useLayoutEffect, useState } from 'react'
import { uiScale } from './layoutSize'

/** 목록 한 줄 높이 (글자 크기 16px 일 때 px — 줄이면 rem 으로 함께 준다) — 창 높이에 들어가는 만큼 한 쪽에 담는다 */
export const ROW_H = 60

/** 창 높이에 들어가는 줄 수 — 끌어 내리지 않고 쪽으로 넘긴다 */
export function usePageSize(ref: RefObject<HTMLElement | null>): number {
  const [size, setSize] = useState(8)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const measure = () => setSize(Math.max(1, Math.floor(el.clientHeight / (ROW_H * uiScale()))))
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [ref])
  return size
}
