import type { CustomLayerInterface, ExpressionSpecification, Map as MapLibreMap } from 'maplibre-gl'
import { CAR_FLOATS, type RoadClass, type RoadLine, TrafficSim, roadWidth } from '../utils/trafficSim'
import { METERS_PER_PX_Z0, slabTopMeters } from './isoMap'
import { metersPerPx } from './mapScale'

const LAYER = 'apt-traffic'
const ROADS = 'iso-street'
const CLASSES: RoadClass[] = ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor']
/** 한꺼번에 달리는 차의 상한 — 손가락 화면(휴대폰·태블릿)은 적게 */
const MAX_CARS = 700
const MAX_CARS_TOUCH = 260
/** 단지에서 이보다 먼 길은 쓰지 않는다 (m) */
const MAX_RADIUS = 1000
/** 이보다 멀리서 보면(확대가 덜 되면) 차가 점만 해서 띄우지 않는다 */
const MIN_ZOOM = 14.8
/** 화면에서 차가 이보다(px) 짧아지면 키워서 그린다 — 휴대폰은 지도가 덜 확대돼 점처럼 보인다. 길 밖으로 넘치지 않게 GROW_MAX 배까지 */
const MIN_CAR_PX = 5
const CAR_M = 5.6
const GROW_MAX = 1.7
/** 지도 타일이 이어서 올 때 길을 다시 읽는 간격 (ms) */
const TILE_GAP_MS = 400
/** 나타나고 사라지는 시간 (초) */
const FADE_SEC = 0.5
const EARTH_M = 40_075_016.686
const M_PER_LAT = 110_990

export interface Traffic {
  /** 이 좌표 둘레의 길에 차를 띄운다 */
  show(lng: number, lat: number): void
  hide(): void
  /** 지도가 다른 창에 다 가려진 동안은 멈춘다 */
  cover(covered: boolean): void
  setDark(dark: boolean): void
  destroy(): void
}

/**
 * 고른 단지 둘레의 길을 작은 차들이 오간다 (움직임은 utils/trafficSim). 지도와 같은 WebGL 화면에 건물과 깊이를 나눠 쓰는 입체로 그려,
 * 건물 뒤로 지나가면 가려지고 카메라가 돌아도 길에 붙어 있다. 차가 다니는 동안은 길도 실제 폭으로 넓힌다 (평소 길은 가는 선이라 차가 길보다 넓다).
 * 3D 보기에서만 부른다
 */
export function addTraffic(map: MapLibreMap, dark: boolean): Traffic {
  const sim = new TrafficSim(window.matchMedia('(pointer: coarse)').matches ? MAX_CARS_TOUCH : MAX_CARS)
  const buffer = new Float32Array(CAR_FLOATS * MAX_CARS)
  let origin: { lng: number; lat: number } | null = null
  let night = dark
  let on = false
  let covered = false
  let grow = 0
  let last = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  /** 넓히기 전 길 폭 */
  let thinRoads: unknown
  let gpu: Gpu | null = null

  const readRoads = () => {
    if (!on || !origin || map.isZooming() || map.getZoom() < MIN_ZOOM || !map.getSource('iso-nature')) return
    const { lng, lat } = origin
    const kx = M_PER_LAT * Math.cos((lat * Math.PI) / 180)
    const { clientWidth: w, clientHeight: h } = map.getContainer()
    // 화면 끝까지의 거리 — 위아래는 기울어 보이는 만큼 더 멀다
    const reach = (metersPerPx(map) ?? 1) * Math.hypot(w / 2, h / 2 / Math.cos((map.getPitch() * Math.PI) / 180))
    const roads: RoadLine[] = []
    for (const f of map.querySourceFeatures('iso-nature', { sourceLayer: 'transportation' })) {
      const p = f.properties ?? {}
      if (!CLASSES.includes(p.class) || p.brunnel === 'tunnel') continue
      const g = f.geometry
      const lines = g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : []
      for (const line of lines) {
        roads.push({
          points: line.map(([x, y]) => [(x - lng) * kx, (y - lat) * M_PER_LAT]),
          cls: p.class,
          oneway: p.oneway === 1 ? 1 : p.oneway === -1 ? -1 : 0,
          ramp: p.ramp === 1,
        })
      }
    }
    sim.setRoads(roads, Math.min(reach, MAX_RADIUS))
  }
  const readSoon = () => {
    if (timer != null) return
    timer = setTimeout(() => {
      timer = undefined
      readRoads()
    }, TILE_GAP_MS)
  }
  const onTiles = (e: { sourceId?: string; tile?: unknown }) => {
    if (on && e.sourceId === 'iso-nature' && e.tile) readSoon()
  }
  const onMoveEnd = () => {
    if (on) readSoon()
  }

  const widenRoads = (wide: boolean) => {
    if (!map.getLayer(ROADS)) return
    if (wide && thinRoads === undefined) {
      thinRoads = map.getPaintProperty(ROADS, 'line-width')
      map.setPaintProperty(ROADS, 'line-width', realWidth())
    } else if (!wide && thinRoads !== undefined) {
      map.setPaintProperty(ROADS, 'line-width', thinRoads as ExpressionSpecification)
      thinRoads = undefined
    }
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
      // 탭이 가려졌다 돌아오면 그동안을 한꺼번에 달리지 않는다
      const dt = last === 0 ? 0 : Math.min((now - last) / 1000, 0.05)
      last = now
      grow = Math.max(0, Math.min(1, grow + (on ? dt : -dt) / FADE_SEC))
      if (!on && grow === 0) {
        // 다 사라졌으면 층을 뗀다 — 그리는 도중에는 뗄 수 없어 다음 차례에
        sim.clear()
        setTimeout(remove, 0)
        return
      }
      if (origin && gpu && map.getZoom() >= MIN_ZOOM) {
        sim.step(dt)
        const px = (CAR_M * 2 ** map.getZoom()) / METERS_PER_PX_Z0
        const count = sim.fill(buffer, grow * Math.min(GROW_MAX, Math.max(1, MIN_CAR_PX / px)))
        const matrix = localMatrix(args.defaultProjectionData.mainMatrix, origin)
        gpu.draw(gl, matrix, buffer, count, slabTopMeters(map.getZoom()), night)
      }
      if (!covered) map.triggerRepaint()
    },
  }
  const remove = () => {
    if (on || !map.style || !map.getLayer(LAYER)) return
    map.removeLayer(LAYER)
  }

  map.on('sourcedata', onTiles)
  map.on('moveend', onMoveEnd)
  return {
    show(lng, lat) {
      origin = { lng, lat }
      sim.clear()
      on = true
      grow = 0
      last = 0
      // 건물보다 먼저 그려 건물이 앞을 가리게
      if (!map.getLayer(LAYER)) map.addLayer(layer, map.getLayer('iso-building') ? 'iso-building' : undefined)
      widenRoads(true)
      readSoon()
      map.triggerRepaint()
    },
    hide() {
      if (!on) return
      on = false
      covered = false
      widenRoads(false)
      map.triggerRepaint()
    },
    cover(next) {
      covered = next
      if (!next) map.triggerRepaint()
    },
    setDark(next) {
      night = next
    },
    destroy() {
      on = false
      clearTimeout(timer)
      map.off('sourcedata', onTiles)
      map.off('moveend', onMoveEnd)
      try {
        widenRoads(false)
        remove()
      } catch {
        // 닫힌 지도 — 할 일 없음
      }
    },
  }
}

/** 길을 실제 폭(m)으로 — 확대할수록 두 배씩 */
function realWidth(): ExpressionSpecification {
  const meters: ExpressionSpecification = [
    '*',
    ['match', ['get', 'class'], ...CLASSES.flatMap((c) => [c, roadWidth(c)]), 4] as unknown as ExpressionSpecification,
    ['case', ['==', ['get', 'ramp'], 1], 0.5, 1],
  ]
  const at = (z: number): ExpressionSpecification => ['*', meters, 2 ** z / METERS_PER_PX_Z0]
  return ['interpolate', ['exponential', 2], ['zoom'], 13, at(13), 20, at(20)]
}

/** 단지를 원점으로 한 m 좌표(x 동, y 북, z 위) → 화면. 좌표가 작아야 떨리지 않으므로 64비트로 미리 곱해 둔다 */
function localMatrix(m: ArrayLike<number>, { lng, lat }: { lng: number; lat: number }): Float32Array {
  const rad = (lat * Math.PI) / 180
  const x = (lng + 180) / 360
  const y = (1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2
  const k = 1 / (EARTH_M * Math.cos(rad))
  const out = new Float32Array(16)
  for (let i = 0; i < 4; i++) {
    out[i] = m[i] * k
    out[4 + i] = -m[4 + i] * k
    out[8 + i] = m[8 + i] * k
    out[12 + i] = m[i] * x + m[4 + i] * y + m[12 + i]
  }
  return out
}

interface Gpu {
  draw(gl: WebGL2RenderingContext, matrix: Float32Array, cars: Float32Array, count: number, base: number, night: boolean): void
  destroy(gl: WebGL2RenderingContext): void
}

const VERTEX = `#version 300 es
uniform mat4 u_matrix;
uniform float u_base;
uniform float u_night;
layout(location = 0) in vec3 a_pos;
layout(location = 1) in vec3 a_normal;
layout(location = 2) in float a_cabin;
layout(location = 3) in vec4 a_place;
layout(location = 4) in vec4 a_size;
layout(location = 5) in vec3 a_color;
out vec3 v_color;
void main() {
  vec3 p = a_cabin > 0.5
    ? vec3((a_pos.x * 0.52 - 0.06) * a_size.x, a_pos.y * 0.86 * a_size.y, a_size.z + a_pos.z * a_size.w)
    : vec3(a_pos.x * a_size.x, a_pos.y * a_size.y, a_pos.z * a_size.z);
  vec2 dir = a_place.zw;
  vec2 xy = vec2(p.x * dir.x - p.y * dir.y, p.x * dir.y + p.y * dir.x) + a_place.xy;
  vec2 n = vec2(a_normal.x * dir.x - a_normal.y * dir.y, a_normal.x * dir.y + a_normal.y * dir.x);
  float light = a_normal.z > 0.5 ? 1.0 : 0.62 + 0.16 * dot(n, vec2(-0.6, -0.8));
  vec3 color = a_color;
  // 지붕 아래 옆면은 유리
  if (a_cabin > 0.5 && a_normal.z < 0.5) color = vec3(0.16, 0.19, 0.23);
  color *= light * mix(1.0, 0.74, u_night);
  // 앞은 전조등, 뒤는 미등
  if (a_cabin < 0.5 && a_normal.x > 0.5) color = mix(color, vec3(1.0, 0.95, 0.76), mix(0.35, 0.95, u_night));
  if (a_cabin < 0.5 && a_normal.x < -0.5) color = mix(color, vec3(0.92, 0.12, 0.08), mix(0.35, 0.9, u_night));
  v_color = color;
  gl_Position = u_matrix * vec4(xy, u_base + 0.25 + p.z, 1.0);
}`
/**
 * 어두운 테마에서 켜는 불빛 — 차 앞 길에 번지는 전조등(노란 흰빛)과 뒤에 번지는 미등(빨강). 길바닥에 눕힌 네모 둘에
 * 끝으로 갈수록 옅게 칠하고, 지도 색에 더해서(additive) 비치는 것처럼 보이게 한다
 */
const GLOW_VERTEX = `#version 300 es
uniform mat4 u_matrix;
uniform float u_base;
layout(location = 0) in vec3 a_pos;
layout(location = 3) in vec4 a_place;
layout(location = 4) in vec4 a_size;
out vec2 v_at;
out float v_rear;
void main() {
  bool rear = a_pos.z > 0.5;
  float w = a_size.y;
  float x = rear ? -0.42 * a_size.x - a_pos.x * w * 1.7 : 0.42 * a_size.x + a_pos.x * w * 4.6;
  float y = a_pos.y * w * (rear ? 0.8 : mix(0.55, 1.25, a_pos.x));
  vec2 dir = a_place.zw;
  v_at = a_pos.xy;
  v_rear = a_pos.z;
  gl_Position = u_matrix * vec4(vec2(x * dir.x - y * dir.y, x * dir.y + y * dir.x) + a_place.xy, u_base + 0.35, 1.0);
}`
const GLOW_FRAGMENT = `#version 300 es
precision mediump float;
in vec2 v_at;
in float v_rear;
out vec4 color;
void main() {
  float fade = pow(1.0 - v_at.x, 1.6) * (1.0 - v_at.y * v_at.y);
  color = vec4((v_rear > 0.5 ? vec3(0.75, 0.07, 0.04) : vec3(0.52, 0.45, 0.28)) * fade, 0.0);
}`
const FRAGMENT = `#version 300 es
precision mediump float;
in vec3 v_color;
out vec4 color;
void main() { color = vec4(v_color, 1.0); }`

function link(gl: WebGL2RenderingContext, vertex: string, fragment: string): WebGLProgram | null {
  const program = gl.createProgram()
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(type)
    if (!shader) return null
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    gl.attachShader(program, shader)
    gl.deleteShader(shader)
  }
  gl.linkProgram(program)
  // 차가 안 그려져도 지도는 그대로 쓸 수 있게
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.warn('차 그리기 준비 실패', gl.getProgramInfoLog(program))
    return null
  }
  return program
}

function createGpu(gl: WebGL2RenderingContext): Gpu | null {
  const program = link(gl, VERTEX, FRAGMENT)
  const glow = link(gl, GLOW_VERTEX, GLOW_FRAGMENT)
  if (!program || !glow) return null
  const uniform = { matrix: gl.getUniformLocation(program, 'u_matrix'), base: gl.getUniformLocation(program, 'u_base'), night: gl.getUniformLocation(program, 'u_night') }
  const glowUniform = { matrix: gl.getUniformLocation(glow, 'u_matrix'), base: gl.getUniformLocation(glow, 'u_base') }
  const shape = carShape()
  const vao = gl.createVertexArray()
  const shapeBuffer = gl.createBuffer()
  const carBuffer = gl.createBuffer()
  gl.bindVertexArray(vao)
  gl.bindBuffer(gl.ARRAY_BUFFER, shapeBuffer)
  gl.bufferData(gl.ARRAY_BUFFER, shape, gl.STATIC_DRAW)
  const attribute = (at: number, size: number, stride: number, offset: number, each: number) => {
    gl.enableVertexAttribArray(at)
    gl.vertexAttribPointer(at, size, gl.FLOAT, false, stride * 4, offset * 4)
    gl.vertexAttribDivisor(at, each)
  }
  attribute(0, 3, 7, 0, 0)
  attribute(1, 3, 7, 3, 0)
  attribute(2, 1, 7, 6, 0)
  gl.bindBuffer(gl.ARRAY_BUFFER, carBuffer)
  attribute(3, 4, CAR_FLOATS, 0, 1)
  attribute(4, 4, CAR_FLOATS, 4, 1)
  attribute(5, 3, CAR_FLOATS, 8, 1)
  // 불빛 — 앞뒤 네모 둘: 차에서 멀어지는 쪽(0~1), 양옆(-1~1), 뒤인지. 차 자리·크기는 같은 버퍼를 본다
  const glowShape = new Float32Array([0, 1].flatMap((rear) => [0, -1, 1, -1, 1, 1, 0, -1, 1, 1, 0, 1].flatMap((v, i) => (i % 2 ? [v, rear] : [v]))))
  const glowVao = gl.createVertexArray()
  const glowBuffer = gl.createBuffer()
  gl.bindVertexArray(glowVao)
  gl.bindBuffer(gl.ARRAY_BUFFER, glowBuffer)
  gl.bufferData(gl.ARRAY_BUFFER, glowShape, gl.STATIC_DRAW)
  attribute(0, 3, 3, 0, 0)
  gl.bindBuffer(gl.ARRAY_BUFFER, carBuffer)
  attribute(3, 4, CAR_FLOATS, 0, 1)
  attribute(4, 4, CAR_FLOATS, 4, 1)
  gl.bindVertexArray(null)
  return {
    draw(ctx, matrix, cars, count, base, night) {
      if (count === 0) return
      ctx.useProgram(program)
      ctx.uniformMatrix4fv(uniform.matrix, false, matrix)
      ctx.uniform1f(uniform.base, base)
      ctx.uniform1f(uniform.night, night ? 1 : 0)
      ctx.bindVertexArray(vao)
      ctx.bindBuffer(ctx.ARRAY_BUFFER, carBuffer)
      ctx.bufferData(ctx.ARRAY_BUFFER, cars.subarray(0, count * CAR_FLOATS), ctx.DYNAMIC_DRAW)
      ctx.drawArraysInstanced(ctx.TRIANGLES, 0, shape.length / 7, count)
      if (night) {
        // 빛은 더하기만 하고 깊이는 남기지 않는다 — 뒤에 그릴 건물을 막지 않게. 바꾼 상태는 MapLibre 가 층마다 다시 맞춘다
        ctx.useProgram(glow)
        ctx.uniformMatrix4fv(glowUniform.matrix, false, matrix)
        ctx.uniform1f(glowUniform.base, base)
        ctx.enable(ctx.BLEND)
        ctx.blendFunc(ctx.ONE, ctx.ONE)
        ctx.depthMask(false)
        ctx.bindVertexArray(glowVao)
        ctx.drawArraysInstanced(ctx.TRIANGLES, 0, glowShape.length / 3, count)
        ctx.depthMask(true)
        ctx.blendFunc(ctx.ONE, ctx.ONE_MINUS_SRC_ALPHA)
      }
      ctx.bindVertexArray(null)
    },
    destroy(ctx) {
      ctx.deleteProgram(program)
      ctx.deleteProgram(glow)
      ctx.deleteVertexArray(glowVao)
      ctx.deleteBuffer(glowBuffer)
      ctx.deleteVertexArray(vao)
      ctx.deleteBuffer(shapeBuffer)
      ctx.deleteBuffer(carBuffer)
    },
  }
}

/** 상자 둘(몸통·지붕), 바닥면은 안 보여 뺀다 — 꼭짓점마다 자리 3, 면 방향 3, 지붕인지 1 */
function carShape(): Float32Array {
  const out: number[] = []
  const face = (corners: [number, number, number][], normal: [number, number, number], cabin: number) => {
    for (const i of [0, 1, 2, 0, 2, 3]) out.push(...corners[i], ...normal, cabin)
  }
  const h = 0.5
  for (const cabin of [0, 1]) {
    face([[-h, -h, 1], [h, -h, 1], [h, h, 1], [-h, h, 1]], [0, 0, 1], cabin)
    face([[h, -h, 0], [h, h, 0], [h, h, 1], [h, -h, 1]], [1, 0, 0], cabin)
    face([[-h, h, 0], [-h, -h, 0], [-h, -h, 1], [-h, h, 1]], [-1, 0, 0], cabin)
    face([[h, h, 0], [-h, h, 0], [-h, h, 1], [h, h, 1]], [0, 1, 0], cabin)
    face([[-h, -h, 0], [h, -h, 0], [h, -h, 1], [-h, -h, 1]], [0, -1, 0], cabin)
  }
  return new Float32Array(out)
}
