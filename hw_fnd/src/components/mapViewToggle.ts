import { useMapViewStore } from '../store/mapViewStore'

/**
 * 지도 오른쪽 위 2D/3D 버튼 — 지금 보기를 글자로 보여 주고, 누르면 다른 보기로 바꾼다.
 * 3D 는 비스듬히 내려다본 판(기본), 2D 는 위에서 똑바로 내려다본 평평한 지도. 고른 것은 브라우저에 기억하고
 * 사이트의 모든 판 지도가 같이 바뀐다 (각 지도는 isoMap 의 watchIsoView 로 따라간다).
 *
 * 확대·축소 버튼(오른쪽 위, 29px)과 같은 모양. right 는 지도 오른쪽 끝에서 버튼 오른쪽 끝까지 (px) —
 * 확대·축소 버튼 바로 왼쪽이면 45, 그 사이에 철도 노선도 버튼이 있으면(모든 판 지도) 80.
 * 돌려준 함수로 떼어 낸다
 */
export function mountMapViewToggle(container: HTMLElement, right = 45): () => void {
  const button = document.createElement('button')
  button.type = 'button'
  button.className =
    'iso-map-btn absolute top-[10px] z-40 flex h-[29px] w-[29px] cursor-pointer items-center justify-center rounded-[4px] bg-[#fff] text-[11px] font-bold tracking-tight text-[#404040] shadow-[0_0_0_2px_rgba(0,0,0,0.1)] transition-colors hover:bg-[#f2f2f2]'
  // 색은 고정 값으로 — 다크 모드 팔레트(dark-palette.css)가 bg-white 를 어둡게 바꾸지만 옆의 확대·축소 버튼은 늘 흰색이다
  button.style.right = `${right}px`
  const render = () => {
    const view = useMapViewStore.getState().view
    button.textContent = view === '3d' ? '3D' : '2D'
    const label = view === '3d' ? '평평한 지도(2D)로 보기' : '기울여 보기(3D)로 보기'
    button.title = label
    button.setAttribute('aria-label', `지도 보기 ${view.toUpperCase()} — ${label}`)
  }
  render()
  button.addEventListener('click', (e) => {
    e.stopPropagation()
    useMapViewStore.getState().toggle()
  })
  const unsubscribe = useMapViewStore.subscribe(render)
  container.appendChild(button)
  return () => {
    unsubscribe()
    button.remove()
  }
}
