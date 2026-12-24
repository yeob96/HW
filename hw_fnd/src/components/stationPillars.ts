import type { CustomLayerInterface, Map as MapLibreMap } from 'maplibre-gl'
import { type StationPlace, lineSummary, pickPillars, stationName } from '../utils/stationPillar'
import { METERS_PER_PX_Z0, slabTopMeters } from './isoMap'
import { FLIP_PX, loadStationPlaces } from './isoRail'
import { link, localMatrix } from './mapGl'
import { createRailTip } from './railTip'

const LAYER = 'apt-station-pillar'
/** 화면에서 보이는 기둥 높이 (px) — 확대해도 같은 크기. 좁은 화면(휴대폰)은 작게 */
const HEIGHT_PX = 20
const HEIGHT_PX_NARROW = 16
const NARROW = 640
/** 높이 ÷ 폭 — 아래 그림(TEX_W × TEX_H)과 같다. 기둥이 낮아 더 가늘면 전철 그림을 알아볼 수 없다 */
const SLIM = 2.4
const TEX_W = 128
const TEX_H = Math.round(TEX_W * SLIM)
/** 마우스가 기둥에서 이만큼(px) 벗어나도 올린 것으로 본다 — 기둥이 작아서 */
const HIT_PX = 8
/** 이름표와 기둥 사이 (px) */
const LABEL_GAP = 5
/** 솟아오르고 내려가는 시간 (초) */
const RISE_SEC = 0.5
const M_PER_LAT = 110_990
const DARK = '#4b5044'
const FACE = '#5d6253'
const YELLOW = '#ffc80a'
/** 기둥에 마우스를 올린 동안 노선도의 말풍선을 감춘다 — railToggle 이 이 이름을 본다 */
export const PILLAR_HOVER = 'pillar-hover'

export interface StationPillars {
  /** 이 좌표(고른 단지) 둘레의 역마다 기둥을 세운다 */
  show(lng: number, lat: number): void
  hide(): void
  setDark(dark: boolean): void
  destroy(): void
}

/**
 * 고른 단지 둘레의 지하철역마다 역 안내 기둥 — 노란 전철 그림만 있는 똑같은 기둥이고, 마우스를 올리면 어느 역인지 알려 준다.
 * 마우스를 올릴 수 없는 휴대폰·태블릿과 좁은 화면에서는 기둥 위에 호선과 역 이름을 늘 적어 둔다 (동 번호와 같은 글자 모양).
 * 네 면이 같은 네모 기둥이라 카메라가 어느 쪽으로 돌아도 같아 보인다. 지도와 같은 WebGL 화면에 건물과 깊이를 나눠 쓰는 입체로 그려
 * 건물 뒤에서는 가려진다. 3D 보기에서만 부른다.
 *
 * @param root 지도와 흐림 막(TiltShift)을 함께 담은 요소 — 기둥은 둘레와 같이 흐려지고, 이름표만 막 위에 얹어 또렷하다
 */
export function addStationPillars(map: MapLibreMap, dark: boolean, root: HTMLElement | null): StationPillars {
  let pillars: StationPlace[] = []
  let origin = { lng: 0, lat: 0 }
  let night = dark
  let on = false
  let rise = 0
  let last = 0
  let seq = 0
  let gpu: Gpu | null = null
  /** 화면에서 기둥 한가운데 (px) — 그릴 때마다 */
  let spots: { x: number; y: number }[] = []
  let pointer: { x: number; y: number } | null = null
  let hovered = -1
  const container = map.getContainer()
  const tip = createRailTip(container)
  let labels: { el: HTMLElement; w: number; h: number }[] = []
  const noHover = window.matchMedia('(hover: none)')
  const labelled = () => noHover.matches || container.clientWidth < NARROW

  const heightPx = () => (container.clientWidth < NARROW ? HEIGHT_PX_NARROW : HEIGHT_PX)

  /** 기둥이 화면 어디에 있는지 — 이름표를 얹고 마우스가 닿았는지 본다 */
  const locate = (height: number) => {
    const zoom = map.getZoom()
    const up = ((slabTopMeters(zoom) + height / 2) * Math.sin((map.getPitch() * Math.PI) / 180) * 2 ** zoom) / METERS_PER_PX_Z0
    spots = on ? pillars.map((p) => map.project([p.lng, p.lat])).map(({ x, y }) => ({ x, y: y - up })) : []
    placeLabels()
    checkHover(false)
  }

  const clearLabels = () => {
    for (const l of labels) l.el.remove()
    labels = []
  }
  const makeLabels = () => {
    clearLabels()
    if (!root) return
    labels = pillars.map((p) => {
      const el = document.createElement('div')
      el.className = 'station-label'
      // 이름표는 짧게 — "잠실(송파구청)" 은 "잠실역"
      for (const text of [lineSummary(p.lines), stationName(p.name.replace(/\s*\(.*$/, ''))]) {
        if (text) el.appendChild(document.createElement('p')).textContent = text
      }
      root.appendChild(el)
      return { el, w: el.offsetWidth, h: el.offsetHeight }
    })
  }
  /** 이름표를 기둥 위에 — 서로 겹치면 단지에서 먼 역의 것을 숨긴다 */
  const placeLabels = () => {
    const show = on && labelled()
    const taken: { x: number; y: number; w: number; h: number }[] = []
    labels.forEach(({ el, w, h }, i) => {
      const spot = spots[i]
      const box = show && spot ? { x: spot.x - w / 2, y: spot.y - heightPx() / 2 - LABEL_GAP - h, w, h } : null
      const free = box != null && !taken.some((t) => box.x < t.x + t.w && t.x < box.x + box.w && box.y < t.y + t.h && t.y < box.y + box.h)
      if (box && free) {
        taken.push(box)
        el.style.transform = `translate(${box.x.toFixed(1)}px, ${box.y.toFixed(1)}px)`
      }
      el.style.opacity = free ? '1' : '0'
      el.style.visibility = free ? 'visible' : 'hidden'
    })
  }

  /** 카메라가 도는 동안은 가만히 둔 마우스 밑으로 기둥이 들고 나므로 그릴 때마다 본다 */
  const checkHover = (moved: boolean) => {
    const h = heightPx() / 2 + HIT_PX
    const w = (heightPx() / SLIM) * 0.9 + HIT_PX
    // 이름표가 늘 보이는 화면에서는 말풍선을 또 띄우지 않는다
    const next = pointer && !labelled() ? spots.findIndex((s) => Math.abs(s.x - pointer!.x) <= w && Math.abs(s.y - pointer!.y) <= h) : -1
    if (next === hovered && !(moved && next >= 0)) return
    hovered = next
    container.classList.toggle(PILLAR_HOVER, next >= 0)
    const p = pillars[next]
    tip.show(p && pointer ? { ...pointer, flip: pointer.x > container.clientWidth - FLIP_PX, station: p.name, lines: p.lines } : null)
  }
  const onMove = (e: { point: { x: number; y: number } }) => {
    pointer = { x: e.point.x, y: e.point.y }
    checkHover(true)
  }
  const onOut = () => {
    pointer = null
    checkHover(true)
  }

  const layer: CustomLayerInterface = {
    id: LAYER,
    type: 'custom',
    renderingMode: '3d',
    onAdd(_map, gl) {
      gpu = createGpu(gl)
    },
    onRemove(_map, gl) {
      gpu?.destroy(gl)
      gpu = null
    },
    render(gl, args) {
      const now = performance.now()
      const dt = last === 0 ? 0 : Math.min((now - last) / 1000, 0.05)
      last = now
      rise = Math.max(0, Math.min(1, rise + (on ? dt : -dt) / RISE_SEC))
      if (!on && rise === 0) {
        setTimeout(remove, 0)
        return
      }
      if (!gpu) return
      const zoom = map.getZoom()
      // 기울여 보는 만큼 짧아 보이므로 그만큼 길게
      const full = (heightPx() * METERS_PER_PX_Z0) / 2 ** zoom / Math.sin((map.getPitch() * Math.PI) / 180)
      const kx = M_PER_LAT * Math.cos((origin.lat * Math.PI) / 180)
      const places = pillars.map((p) => [(p.lng - origin.lng) * kx, (p.lat - origin.lat) * M_PER_LAT] as const)
      const eased = 1 - (1 - rise) ** 3
      gpu.draw(gl, localMatrix(args.defaultProjectionData.mainMatrix, origin), places, full / SLIM, full * eased, slabTopMeters(zoom), night)
      locate(full)
      if (rise < 1 || !on) map.triggerRepaint()
    },
  }
  const remove = () => {
    if (on || !map.style || !map.getLayer(LAYER)) return
    map.removeLayer(LAYER)
  }

  map.on('mousemove', onMove)
  map.on('mouseout', onOut)
  return {
    show(lng, lat) {
      const mine = ++seq
      loadStationPlaces()
        .then(({ stations, exits }) => {
          if (mine !== seq || !map.style) return
          pillars = pickPillars(stations, exits, { lng, lat })
          if (pillars.length === 0) return
          origin = { lng, lat }
          on = true
          makeLabels()
          rise = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 0
          last = 0
          // 건물보다 먼저 그려 건물이 앞을 가리게 (차와 같다)
          if (!map.getLayer(LAYER)) map.addLayer(layer, map.getLayer('iso-building') ? 'iso-building' : undefined)
          map.triggerRepaint()
        })
        .catch(() => {}) // 역 자료를 못 받으면 기둥 없이
    },
    hide() {
      seq++
      if (!on) return
      on = false
      last = 0
      locate(0)
      map.triggerRepaint()
    },
    setDark(next) {
      night = next
      if (on) map.triggerRepaint()
    },
    destroy() {
      seq++
      on = false
      map.off('mousemove', onMove)
      map.off('mouseout', onOut)
      container.classList.remove(PILLAR_HOVER)
      clearLabels()
      tip.remove()
      try {
        remove()
      } catch {
        // 닫힌 지도 — 할 일 없음
      }
    },
  }
}

/** 기둥 한 면의 그림 — 위에 노란 바탕의 전철 앞모습, 아래는 빈 기둥 */
function paint(): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = TEX_W
  canvas.height = TEX_H
  const c = canvas.getContext('2d')
  if (!c) return canvas
  c.fillStyle = FACE
  c.fillRect(0, 0, TEX_W, TEX_H)
  c.fillStyle = YELLOW
  c.fillRect(6, 6, TEX_W - 12, 124)
  // 전철 — 차체·앞유리·전조등·레일
  const [x, y] = [TEX_W / 2, 66]
  c.fillStyle = DARK
  c.beginPath()
  c.roundRect(x - 34, y - 50, 68, 78, 14)
  c.fill()
  c.fillStyle = YELLOW
  c.fillRect(x - 24, y - 34, 48, 28)
  for (const s of [-1, 1]) {
    c.beginPath()
    c.arc(x + s * 18, y + 12, 7, 0, Math.PI * 2)
    c.fill()
  }
  c.strokeStyle = DARK
  c.lineWidth = 9
  c.beginPath()
  for (const s of [-1, 1]) {
    c.moveTo(x + s * 20, y + 30)
    c.lineTo(x + s * 40, y + 56)
  }
  c.moveTo(x - 30, y + 44)
  c.lineTo(x + 30, y + 44)
  c.stroke()
  return canvas
}

interface Gpu {
  draw(gl: WebGL2RenderingContext, matrix: Float32Array, places: (readonly [number, number])[], width: number, height: number, base: number, night: boolean): void
  destroy(gl: WebGL2RenderingContext): void
}

const VERTEX = `#version 300 es
uniform mat4 u_matrix;
uniform vec2 u_at;
uniform vec2 u_size;
uniform float u_base;
layout(location = 0) in vec3 a_pos;
layout(location = 1) in vec2 a_uv;
layout(location = 2) in float a_light;
out vec2 v_uv;
out float v_light;
void main() {
  v_uv = a_uv;
  v_light = a_light;
  gl_Position = u_matrix * vec4(a_pos.xy * u_size.x + u_at, u_base + a_pos.z * u_size.y, 1.0);
}`
const FRAGMENT = `#version 300 es
precision mediump float;
uniform sampler2D u_picture;
uniform float u_night;
in vec2 v_uv;
in float v_light;
out vec4 color;
void main() {
  // 작게 줄여 그리므로 조금 더 또렷한 그림(-0.6)을 고른다. 윗면은 그림 없이
  vec3 c = v_uv.x < 0.0 ? vec3(0.47, 0.49, 0.42) : texture(u_picture, v_uv, -0.6).rgb;
  // 밤에는 기둥만 어둡게 — 노란 그림은 안에서 불이 켜진 것처럼 남긴다
  float lit = smoothstep(0.45, 0.8, c.r);
  color = vec4(c * mix(v_light, mix(v_light * 0.72, 0.96, lit), u_night), 1.0);
}`

function createGpu(gl: WebGL2RenderingContext): Gpu | null {
  const program = link(gl, VERTEX, FRAGMENT)
  if (!program) return null
  const at = (name: string) => gl.getUniformLocation(program, name)
  const uniform = { matrix: at('u_matrix'), at: at('u_at'), size: at('u_size'), base: at('u_base'), night: at('u_night'), picture: at('u_picture') }
  const shape = pillarShape()
  const vao = gl.createVertexArray()
  const buffer = gl.createBuffer()
  gl.bindVertexArray(vao)
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
  gl.bufferData(gl.ARRAY_BUFFER, shape, gl.STATIC_DRAW)
  for (const [i, size, offset] of [[0, 3, 0], [1, 2, 3], [2, 1, 5]]) {
    gl.enableVertexAttribArray(i)
    gl.vertexAttribPointer(i, size, gl.FLOAT, false, 24, offset * 4)
  }
  gl.bindVertexArray(null)
  let texture: WebGLTexture | null = null
  /** 그리는 도중에 올린다 — 그래야 바꾼 상태를 MapLibre 가 다시 맞춘다 */
  const upload = () => {
    const t = gl.createTexture()
    const flip = gl.getParameter(gl.UNPACK_FLIP_Y_WEBGL) as boolean
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false)
    gl.bindTexture(gl.TEXTURE_2D, t)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, paint())
    gl.generateMipmap(gl.TEXTURE_2D)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, flip)
    return t
  }
  return {
    draw(ctx, matrix, places, width, height, base, night) {
      ctx.useProgram(program)
      ctx.uniformMatrix4fv(uniform.matrix, false, matrix)
      ctx.uniform2f(uniform.size, width, height)
      ctx.uniform1f(uniform.base, base)
      ctx.uniform1f(uniform.night, night ? 1 : 0)
      ctx.uniform1i(uniform.picture, 0)
      ctx.activeTexture(ctx.TEXTURE0)
      if (texture) ctx.bindTexture(ctx.TEXTURE_2D, texture)
      else texture = upload()
      ctx.bindVertexArray(vao)
      for (const [x, y] of places) {
        ctx.uniform2f(uniform.at, x, y)
        ctx.drawArrays(ctx.TRIANGLES, 0, shape.length / 6)
      }
      ctx.bindVertexArray(null)
    },
    destroy(ctx) {
      ctx.deleteTexture(texture)
      ctx.deleteProgram(program)
      ctx.deleteVertexArray(vao)
      ctx.deleteBuffer(buffer)
    },
  }
}

/** 모서리가 남쪽을 보게 45도 돌린 네모 기둥 — 처음 보이는 모습이 두 면이 접힌 안내판 같게. 꼭짓점마다 자리 3, 그림 자리 2, 밝기 1 */
function pillarShape(): Float32Array {
  const out: number[] = []
  const r = Math.SQRT1_2
  const corners = [[0, -r], [r, 0], [0, r], [-r, 0]]
  corners.forEach(([x0, y0], i) => {
    const [x1, y1] = corners[(i + 1) % 4]
    // 이웃한 두 면의 밝기가 달라야 접힌 모서리가 보인다
    const light = i % 2 ? 1 : 0.8
    for (const [right, up] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) {
      out.push(right ? x1 : x0, right ? y1 : y0, up, right, 1 - up, light)
    }
  })
  for (const i of [0, 1, 2, 0, 2, 3]) out.push(corners[i][0], corners[i][1], 1, -1, 0, 1)
  return new Float32Array(out)
}
