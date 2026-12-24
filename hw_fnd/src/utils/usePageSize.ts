import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { uiScale } from './layoutSize'

/** 목록 한 줄 높이 (글자 크기 16px 일 때 px — 줄이면 rem 으로 함께 준다) — 창 높이에 들어가는 만큼 한 쪽에 담는다 */
export const ROW_H = 60

/** 마지막 줄이 이만큼(px) 모자라면 줄들을 조금씩 줄여 채운다 — 1px 이 모자라 한 줄이 통째로 비지 않게 (목록은 flex-col 이어야 줄이 줄어든다) */
const SLACK = 6

/** 창 높이에 들어가는 줄 수 — 끌어 내리지 않고 쪽으로 넘긴다 */
export function usePageSize(ref: RefObject<HTMLElement | null>): number {
  const [size, setSize] = useState(8)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const measure = () => setSize(Math.max(1, Math.floor((el.clientHeight + SLACK) / (ROW_H * uiScale()))))
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [ref])
  return size
}

/**
 * 창 높이만큼씩 쪽으로 나눈 목록. 조건(resetKey)이 바뀌면 첫 쪽으로.
 * lookAt — 지도에서 마우스를 올린 것의 자리(없으면 -1). 다른 쪽에 있으면 그 쪽으로 넘긴다 — 지나가며 스친 것마다 넘어가지 않게 잠깐 머물 때만
 */
export function useListPages<T>(items: readonly T[], resetKey: string, lookAt: number) {
  const listRef = useRef<HTMLUListElement>(null)
  const size = usePageSize(listRef)
  const [page, setPage] = useState(0)
  const [prevKey, setPrevKey] = useState(resetKey)
  if (resetKey !== prevKey) {
    setPrevKey(resetKey)
    setPage(0)
  }
  const count = Math.max(1, Math.ceil(items.length / size))
  const now = Math.min(page, count - 1)
  const wanted = lookAt < 0 ? now : Math.floor(lookAt / size)
  useEffect(() => {
    if (wanted === now) return
    const t = window.setTimeout(() => setPage(wanted), 250)
    return () => window.clearTimeout(t)
  }, [wanted, now])
  return { listRef, page: now, count, setPage, items: items.slice(now * size, (now + 1) * size) }
}
