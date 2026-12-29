import type { GeoJSONSource, Map as MapLibreMap, MapLayerMouseEvent } from 'maplibre-gl'
import { slabShift } from './isoMap'

const SOURCE = 'work-route'
const CASING = 'work-route-casing'
const LINE = 'work-route-line'
/** 보이지 않는 굵은 선 — 가는 길에도 마우스가 잘 걸리게 */
const HIT = 'work-route-hit'
/** 붉은 단지 대지·주황 큰길·노란 역 기둥 사이에서 도드라지는 파랑 */
const COLOR = '#2f7bff'
const FADE_MS = 350
/** 손가락으로 누르면 말풍선을 이만큼 보인다 (ms) */
const TAP_MS = 2500

/** 다니는 곳 표시 — 이름표에서 실제 자리까지 세로선을 내리고 끝에 점. 마커는 아래 끝(점)을 좌표에 둔다 */
export interface WorkPin {
  el: HTMLElement
  /** 이름 아랫줄 — null 이면 이름만 */
  setNote(note: string | null): void
  setOpen(open: boolean): void
  /** 어디서 출발하는지 모르면 누를 수 없다 */
  setEnabled(enabled: boolean): void
}

export function createWorkPin(name: string, onClick: () => void): WorkPin {
  const el = document.createElement('div')
  el.className = 'work-pin'
  // 눌리는 것은 이름표뿐 — 선 옆 빈 곳은 밑의 길과 지도가 받는다
  el.innerHTML = '<button type="button"><span data-name></span><span data-note hidden></span></button><span data-stem></span><span data-foot></span>'
  const tag = el.querySelector('button')!
  const part = (key: string) => el.querySelector<HTMLElement>(`[data-${key}]`)!
  part('name').textContent = name
  tag.addEventListener('click', (e) => {
    e.stopPropagation()
    onClick()
  })
  return {
    el,
    setNote(note) {
      part('note').hidden = note == null
      part('note').textContent = note ?? ''
    },
    setOpen(open) {
      tag.setAttribute('aria-pressed', String(open))
      tag.title = open ? `${name} — 누르면 경로 숨기기` : `${name} — 누르면 자차 경로`
    },
    setEnabled(enabled) {
      tag.disabled = !enabled
      if (!enabled) tag.title = name
    },
  }
}

/**
 * 지도 판 위에 자차 길을 긋는다 — 건물보다 위라 가려지지 않는다. 길에 마우스를 올리면(손가락은 누르면) 그 자리에 tip.
 * 2D/3D 를 바꾸면 watchIsoView 가 높이를 다시 맞춘다.
 *
 * @param root 지도와 흐림 막을 함께 담은 요소 — 말풍선은 여기에
 * @returns 스르륵 지우기
 */
export function drawWorkRoute(map: MapLibreMap, path: [number, number][], tip: string, root: HTMLElement): () => void {
  const data: GeoJSON.Feature = { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: path } }
  const source = map.getSource(SOURCE) as GeoJSONSource | undefined
  if (source) source.setData(data)
  else map.addSource(SOURCE, { type: 'geojson', data })
  const shape = { layout: { 'line-cap': 'round' as const, 'line-join': 'round' as const } }
  const paint = { 'line-translate': slabShift(), 'line-translate-anchor': 'viewport' as const, 'line-opacity': 0, 'line-opacity-transition': { duration: FADE_MS } }
  // 앞 길이 아직 사라지는 중이면 그 층을 이어 쓴다
  if (!map.getLayer(LINE)) {
    const before = map.getLayer('iso-place-label') ? 'iso-place-label' : undefined
    map.addLayer({ id: CASING, type: 'line', source: SOURCE, ...shape, paint: { ...paint, 'line-color': '#ffffff', 'line-width': 8 } }, before)
    map.addLayer({ id: LINE, type: 'line', source: SOURCE, ...shape, paint: { ...paint, 'line-color': COLOR, 'line-width': 5 } }, before)
    map.addLayer({ id: HIT, type: 'line', source: SOURCE, ...shape, paint: { ...paint, 'line-color': '#000000', 'line-width': 22 } }, before)
  }
  const fade = (opacity: number) => {
    map.setPaintProperty(CASING, 'line-opacity', opacity * 0.9)
    map.setPaintProperty(LINE, 'line-opacity', opacity)
  }
  const shown = requestAnimationFrame(() => map.getLayer(LINE) && fade(1))
  drawing.set(map, data)

  const bubble = document.createElement('div')
  bubble.className = 'work-tip'
  bubble.setAttribute('role', 'status')
  bubble.textContent = tip
  root.appendChild(bubble)
  let timer: ReturnType<typeof setTimeout> | undefined
  const hide = () => bubble.removeAttribute('data-on')
  const showAt = ({ point }: MapLayerMouseEvent) => {
    clearTimeout(timer)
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
  map.on('mousemove', HIT, showAt)
  map.on('mouseleave', HIT, hide)
  map.on('click', HIT, onTap)
  // 지도가 움직이면 길이 마우스 밑에서 벗어난다
  map.on('movestart', hide)

  return () => {
    cancelAnimationFrame(shown)
    clearTimeout(timer)
    map.off('mousemove', HIT, showAt)
    map.off('mouseleave', HIT, hide)
    map.off('click', HIT, onTap)
    map.off('movestart', hide)
    bubble.remove()
    // 닫힌 지도에는 층이 없다
    if (!map.style || !map.getLayer(LINE)) return
    fade(0)
    setTimeout(() => {
      // 그새 다른 길을 그렸으면 그대로 둔다
      if (drawing.get(map) !== data || !map.style || !map.getLayer(LINE)) return
      for (const id of [HIT, LINE, CASING]) map.removeLayer(id)
      map.removeSource(SOURCE)
    }, FADE_MS)
  }
}

/** 지도마다 마지막으로 그린 길 */
const drawing = new WeakMap<MapLibreMap, GeoJSON.Feature>()
