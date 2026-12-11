import type { Map as MapLibreMap } from 'maplibre-gl'

/**
 * 출처(ⓘ) 상자를 접은 채로 시작 — maplibre 의 compact 출처는 처음엔 펼쳐져 있다가 지도를 끌어야 접힌다.
 * 출처 컨트롤을 붙인 뒤 바로 부른다. maplibre 는 'maplibregl-compact' 가 아직 없을 때만 펼침(compact-show)을 붙이므로,
 * 출처 글이 늦게 채워져도(타일 출처) 미리 compact 를 달아 두면 다시 펼치지 않는다. ⓘ 를 누르면 그대로 열고 닫힌다
 */
export function collapseAttribution(map: MapLibreMap) {
  const el = map.getContainer().querySelector('.maplibregl-ctrl-attrib')
  if (!el) return
  el.classList.add('maplibregl-compact')
  el.classList.remove('maplibregl-compact-show')
}
