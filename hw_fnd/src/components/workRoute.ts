import type { GeoJSONSource, Map as MapLibreMap, MapLayerMouseEvent } from 'maplibre-gl'
import { slabShift } from './isoMap'

/** 고른 곳(추천 매물) · 다니는 곳 · 현거주지 */
export type SpotKind = 'pick' | 'work' | 'home'
/** 다니는 곳까지 길이 나가는 두 곳 */
export type RouteFrom = Exclude<SpotKind, 'work'>

/** 고른 곳에서는 주황, 현거주지에서는 회색 — 이름표 발밑의 점(index.css .spot-pin)과 같은 색 */
const COLOR: Record<RouteFrom, string> = { pick: '#f25c05', home: '#7d8492' }
const layersOf = (from: RouteFrom) => ({
  source: `work-route-${from}`,
  casing: `work-route-${from}-casing`,
  line: `work-route-${from}-line`,
  /** 보이지 않는 굵은 선 — 가는 길에도 마우스가 잘 걸리게 */
  hit: `work-route-${from}-hit`,
})
const FADE_MS = 350
/** 손가락으로 누르면 말풍선을 이만큼 보인다 (ms) */
const TAP_MS = 2500
/** 이름표에서 자리까지 선의 길이 (px) — 이름표끼리 겹치면 spreadPins 가 늘인다 */
const STEM_PX = 28

export interface PinNote {
  text: string
  /** 어느 길의 것인지 — 그 길과 같은 색 점을 앞에 */
  from?: RouteFrom
  strong?: boolean
}

/** 지도에 세우는 이름표 — 실제 자리까지 세로선을 내리고 끝에 점. 마커는 아래 끝(점)을 좌표에 둔다 */
export interface SpotPin {
  el: HTMLElement
  /** 이름 아랫줄들 — 비면 이름만 */
  setNotes(notes: readonly PinNote[]): void
  setOpen(open: boolean): void
  /** 재 볼 두 곳을 모르면 누를 수 없다 */
  setEnabled(enabled: boolean): void
  size(): { w: number; h: number }
  /** 선의 길이와, 이름표를 옆으로 민 만큼 (px) — 선과 점은 제자리 */
  place(stem: number, shift: number): void
}

export function createSpotPin(kind: SpotKind, name: string, onClick: () => void): SpotPin {
  const el = document.createElement('div')
  el.className = 'spot-pin'
  el.dataset.kind = kind
  // 눌리는 것은 이름표뿐 — 선 옆 빈 곳은 밑의 길과 지도가 받는다
  el.innerHTML = '<button type="button"><span data-name></span><span data-notes hidden></span></button><span data-stem></span><span data-foot></span>'
  const tag = el.querySelector('button')!
  const part = (key: string) => el.querySelector<HTMLElement>(`[data-${key}]`)!
  part('name').textContent = name
  tag.addEventListener('click', (e) => {
    e.stopPropagation()
    onClick()
  })
  return {
    el,
    setNotes(notes) {
      part('notes').hidden = notes.length === 0
      part('notes').replaceChildren(
        ...notes.map((n) => {
          const line = document.createElement('span')
          line.textContent = n.text
          if (n.from) line.dataset.from = n.from
          if (n.strong) line.dataset.strong = ''
          return line
        }),
      )
    },
    setOpen(open) {
      tag.setAttribute('aria-pressed', String(open))
      tag.title = open ? `${name} — 누르면 경로 숨기기` : `${name} — 누르면 자차 경로`
    },
    setEnabled(enabled) {
      tag.disabled = !enabled
      if (!enabled) tag.title = name
    },
    size: () => ({ w: tag.offsetWidth, h: tag.offsetHeight }),
    place(stem, shift) {
      part('stem').style.height = `${stem}px`
      tag.style.translate = `${shift}px`
    },
  }
}

/** 화면 가장자리와 이름표 사이 (px) */
const EDGE_PX = 8

/**
 * 이름표가 화면 옆으로 잘리면 안으로 밀고, 서로 겹치면 뒤의 것이 선을 늘여 위로 비킨다 — 앞에 둔 것이 제자리를 지킨다
 *
 * @param coveredRight 오른쪽에서 창이 가린 너비 (px)
 */
export function spreadPins(map: MapLibreMap, pins: readonly { pin: SpotPin; lng: number; lat: number }[], coveredRight: number) {
  const right = map.getContainer().clientWidth - coveredRight
  const placed: { left: number; right: number; top: number; bottom: number }[] = []
  for (const { pin, lng, lat } of pins) {
    const { x: footX, y } = map.project([lng, lat])
    const { w, h } = pin.size()
    // 자리가 화면에 있을 때만. 선이 이름표 밑에서 벗어나지 않을 만큼까지
    const reach = Math.max(0, w / 2 - 14)
    const inside = footX > 0 && footX < right ? Math.max(EDGE_PX + w / 2 - footX, Math.min(0, right - EDGE_PX - w / 2 - footX)) : 0
    const shift = Math.round(Math.max(-reach, Math.min(reach, inside)))
    const x = footX + shift
    let bottom = y - STEM_PX
    // 비킨 자리에 또 다른 것이 있을 수 있다 — 많아야 셋이라 두 번이면 된다
    for (let i = 0; i < pins.length; i++) {
      const hit = placed.find((p) => p.left < x + w / 2 + 4 && p.right > x - w / 2 - 4 && p.top < bottom + 4 && p.bottom > bottom - h - 4)
      if (!hit) break
      bottom = hit.top - 5
    }
    placed.push({ left: x - w / 2, right: x + w / 2, top: bottom - h, bottom })
    pin.place(Math.round(y - bottom), shift)
  }
}

/**
 * 지도 판 위에 다니는 곳까지 자차 길을 긋는다 — 건물보다 위라 가려지지 않는다.
 * 길에 마우스를 올리면(손가락은 누르면) 그 자리에 tip. 2D/3D 를 바꾸면 watchIsoView 가 높이를 다시 맞춘다.
 *
 * @param paired 다른 길과 함께 그리는지 — 같은 도로를 지나는 곳에서 나란히 보이게 가늘게, 서로 반대쪽으로 비켜 긋는다
 * @param root 지도와 흐림 막을 함께 담은 요소 — 말풍선은 여기에
 * @returns 스르륵 지우기
 */
export function drawWorkRoute(map: MapLibreMap, from: RouteFrom, path: [number, number][], tip: string, paired: boolean, root: HTMLElement): () => void {
  const id = layersOf(from)
  const data: GeoJSON.Feature = { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: path } }
  const source = map.getSource(id.source) as GeoJSONSource | undefined
  if (source) source.setData(data)
  else map.addSource(id.source, { type: 'geojson', data })
  const shape = { layout: { 'line-cap': 'round' as const, 'line-join': 'round' as const } }
  const paint = { 'line-translate': slabShift(), 'line-translate-anchor': 'viewport' as const, 'line-opacity': 0, 'line-opacity-transition': { duration: FADE_MS } }
  const wide = paired ? { casing: 7, line: 4, offset: from === 'pick' ? -3 : 3 } : { casing: 8, line: 5, offset: 0 }
  // 앞 길이 아직 사라지는 중이면 그 층을 이어 쓴다
  if (!map.getLayer(id.line)) {
    const above = from === 'home' ? [layersOf('pick').casing, 'iso-place-label'] : ['iso-place-label']
    const before = above.find((layer) => map.getLayer(layer))
    map.addLayer({ id: id.casing, type: 'line', source: id.source, ...shape, paint: { ...paint, 'line-color': '#ffffff' } }, before)
    map.addLayer({ id: id.line, type: 'line', source: id.source, ...shape, paint: { ...paint, 'line-color': COLOR[from] } }, before)
    map.addLayer({ id: id.hit, type: 'line', source: id.source, ...shape, paint: { ...paint, 'line-color': '#000000', 'line-width': 22 } }, before)
  }
  for (const [layer, width] of [[id.casing, wide.casing], [id.line, wide.line]] as const) {
    map.setPaintProperty(layer, 'line-width', width)
    map.setPaintProperty(layer, 'line-offset', wide.offset)
  }
  const fade = (opacity: number) => {
    map.setPaintProperty(id.casing, 'line-opacity', opacity * 0.9)
    map.setPaintProperty(id.line, 'line-opacity', opacity)
  }
  const shown = requestAnimationFrame(() => map.getLayer(id.line) && fade(1))
  const mine = drawing.get(map) ?? new Map<RouteFrom, Drawn>()
  const drawn: Drawn = { tip }
  drawing.set(map, mine.set(from, drawn))

  const bubble = document.createElement('div')
  bubble.className = 'work-tip'
  bubble.setAttribute('role', 'status')
  root.appendChild(bubble)
  let timer: ReturnType<typeof setTimeout> | undefined
  const hide = () => bubble.removeAttribute('data-on')
  /** 두 길이 같은 도로를 지나는 곳에서는 고른 곳의 말풍선 하나에 두 시간을 함께 */
  const other: RouteFrom = from === 'pick' ? 'home' : 'pick'
  const together = ({ point }: MapLayerMouseEvent) => {
    const layer = layersOf(other).hit
    return !!map.getLayer(layer) && map.queryRenderedFeatures(point, { layers: [layer] }).length > 0
  }
  const showAt = (e: MapLayerMouseEvent) => {
    clearTimeout(timer)
    const both = together(e)
    if (both && from === 'home') return hide()
    bubble.textContent = both ? `${tip}\n${mine.get(other)?.tip ?? ''}`.trim() : tip
    const { point } = e
    const [w, h] = [bubble.offsetWidth, bubble.offsetHeight]
    // 화면 밖으로 잘리지 않게 — 위에 자리가 없으면 마우스 아래로
    const x = Math.min(root.clientWidth - w - 8, Math.max(8, point.x - w / 2))
    const y = point.y - h - 14 < 8 ? point.y + 22 : point.y - h - 14
    bubble.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`
    bubble.setAttribute('data-on', '')
  }
  const onTap = (e: MapLayerMouseEvent) => {
    showAt(e)
    if (window.matchMedia('(hover: none)').matches) timer = setTimeout(hide, TAP_MS)
  }
  map.on('mousemove', id.hit, showAt)
  map.on('mouseleave', id.hit, hide)
  map.on('click', id.hit, onTap)
  // 지도가 움직이면 길이 마우스 밑에서 벗어난다
  map.on('movestart', hide)

  return () => {
    cancelAnimationFrame(shown)
    clearTimeout(timer)
    map.off('mousemove', id.hit, showAt)
    map.off('mouseleave', id.hit, hide)
    map.off('click', id.hit, onTap)
    map.off('movestart', hide)
    bubble.remove()
    // 닫힌 지도에는 층이 없다
    if (!map.style || !map.getLayer(id.line)) return
    fade(0)
    setTimeout(() => {
      // 그새 다른 길을 그렸으면 그대로 둔다
      if (mine.get(from) !== drawn || !map.style || !map.getLayer(id.line)) return
      for (const layer of [id.hit, id.line, id.casing]) map.removeLayer(layer)
      map.removeSource(id.source)
    }, FADE_MS)
  }
}

interface Drawn {
  tip: string
}
/** 지도마다 마지막으로 그린 길 */
const drawing = new WeakMap<MapLibreMap, Map<RouteFrom, Drawn>>()
