// index.css 의 'PC 화면 비율' 값을 px 로 읽는다 — 지도를 맞추고 단추 자리를 셈할 때 CSS 가 잡은 창 너비와 같아야 한다.
// --list-w · --side-w 는 @property 로 길이라고 등록해 두어 clamp()·vw 가 다 풀린 px 로 나온다.

const rootStyle = () => getComputedStyle(document.documentElement)
const cssPx = (name: string, fallback: number) => parseFloat(rootStyle().getPropertyValue(name)) || fallback

/** 루트 글자 크기가 16px 에서 얼마나 줄었는지 (작은 PC 화면이면 1 보다 작다) */
export const uiScale = () => parseFloat(rootStyle().fontSize) / 16 || 1

/** 왼쪽 목록 창 너비 */
export const listPanelW = () => cssPx('--list-w', 384)

/** 오른쪽 단지 창 너비 — ComplexSidePanel 의 CSS 와 같은 셈 (목록 창과 가운데 지도 7rem 은 남긴다) */
export const sidePanelW = (viewW: number) => Math.min(cssPx('--side-w', 780), viewW - listPanelW() - 112 * uiScale())
