import { type RefObject, useLayoutEffect } from 'react'

/** 이 폭부터 한 줄로 — 더 좁으면 휴대폰처럼 탭을 아랫줄에 */
const ONE_ROW_MIN = 640

/**
 * 맨 위 줄이 창 폭에 맞게 저절로 줄어든다. 폭이 얼마면 무엇을 뺄지 정해 두지 않고 실제로 넘치는지를 본다 —
 * 판매자 단추가 있는지, 이름이 긴지에 따라 필요한 폭이 다르다.
 *
 * 0 모두 보인다 → 1 계정 이름을 뺀다 → 2 탭의 그림도 뺀다 → 3 탭을 아랫줄로. 값은 data-fit 에 적고 모양은 index.css 의 bar·roomy·pictured 가 정한다
 */
export function useHeaderFit(ref: RefObject<HTMLDivElement | null>) {
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    let height = 0
    const fit = () => {
      const last = el.lastElementChild
      if (!last) return
      // 두 줄이 되면 세로 스크롤바가 생겨 폭이 달라지기도 한다 — 단계마다 다시 잰다
      const over = () => last.getBoundingClientRect().right > el.getBoundingClientRect().right - parseFloat(getComputedStyle(el).paddingRight) + 1
      let level = window.innerWidth < ONE_ROW_MIN ? 3 : 0
      el.dataset.fit = String(level)
      while (level < 3 && over()) el.dataset.fit = String(++level)
      const all = (el.parentElement ?? el).offsetHeight
      if (all === height) return
      height = all
      // 화면을 가득 채우는 곳(지도·채팅)이 이 줄의 높이를 쓴다 — 아래 진행 순서 줄까지
      document.documentElement.style.setProperty('--header-h', `${height}px`)
      window.dispatchEvent(new Event('resize'))
    }
    fit()
    const watch = new ResizeObserver(fit)
    watch.observe(el)
    if (el.parentElement) watch.observe(el.parentElement)
    for (const part of el.children) watch.observe(part)
    return () => watch.disconnect()
  }, [ref])
}
