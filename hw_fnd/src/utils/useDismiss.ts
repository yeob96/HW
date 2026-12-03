import { type RefObject, useEffect } from 'react'

/**
 * 열린 창(드롭다운·범위 고르기·지역 고르기)을 닫는 공통 규칙 — 바깥을 누르거나, Esc, 바깥에서 마우스 휠을 굴리거나 화면이 스크롤되면 닫는다.
 * 창 안의 목록을 스크롤하는 것은 닫지 않는다 (ref 안에서 일어난 휠·스크롤).
 * close 는 왜 닫는지를 받는다 — 스크롤로 닫힐 때 고르던 값을 적용하는 창이 있다 (StepRangePicker).
 */
export type DismissReason = 'outside' | 'escape' | 'scroll'

export function useDismiss(open: boolean, ref: RefObject<HTMLElement | null>, close: (reason: DismissReason) => void) {
  useEffect(() => {
    if (!open) return
    const outside = (target: EventTarget | null) => !(target instanceof Node && ref.current?.contains(target))
    const onDown = (e: MouseEvent) => outside(e.target) && close('outside')
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close('escape')
    const onWheel = (e: WheelEvent) => outside(e.target) && close('scroll')
    // 스크롤은 거품이 일지 않아 잡는 단계(capture)에서 — 화면(document)이든 다른 상자든 창 밖이면 닫는다
    const onScroll = (e: Event) => outside(e.target) && close('scroll')
    window.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    window.addEventListener('wheel', onWheel, { passive: true })
    window.addEventListener('scroll', onScroll, { capture: true, passive: true })
    return () => {
      window.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('wheel', onWheel)
      window.removeEventListener('scroll', onScroll, { capture: true })
    }
  }, [open, ref, close])
}
