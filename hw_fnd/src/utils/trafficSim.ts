/**
 * 길 위를 달리는 작은 차들 — 단지를 고르면 지도가 미니어처처럼 보이게 (그리기는 components/trafficLayer.ts).
 * 평소에는 실제 교통량이 아니라 꾸밈이고, 도로의 소통 상태를 받으면(setFlow) 막히는 만큼 차를 늘리고 늦춘다. 길은 지도 타일의 선을 쓰고, 좌표는 고른 단지를 원점으로 한 m (x 동쪽, y 북쪽).
 */

export type RoadClass = 'motorway' | 'trunk' | 'primary' | 'secondary' | 'tertiary' | 'minor'

export interface RoadLine {
  points: [number, number][]
  cls: RoadClass
  /** 1 선이 그어진 방향으로만, -1 거꾸로만, 0 양쪽 */
  oneway: -1 | 0 | 1
  /** 나들목·연결로 — 폭을 반으로 */
  ramp?: boolean
}

/** 길 폭(m)·한쪽 차로 수·차 사이 간격(m, 한쪽 기준)·빠르기(m/s — 빨리 감은 영상처럼 실제의 두 배쯤) */
const ROAD: Record<RoadClass, { width: number; lanes: number; gap: number; speed: number; rank: number }> = {
  motorway: { width: 13, lanes: 2, gap: 44, speed: 50, rank: 5 },
  trunk: { width: 13, lanes: 2, gap: 44, speed: 44, rank: 5 },
  primary: { width: 14, lanes: 2, gap: 40, speed: 32, rank: 4 },
  secondary: { width: 12, lanes: 2, gap: 46, speed: 28, rank: 3 },
  tertiary: { width: 9, lanes: 1, gap: 60, speed: 23, rank: 2 },
  minor: { width: 6, lanes: 1, gap: 170, speed: 14, rank: 1 },
}

/** 소통 상태 — 널널 · 중간 · 막힘 */
export type FlowLevel = 'FREE' | 'SLOW' | 'JAM'

/** 소통 상태를 아는 도로 — points 는 달리는 방향대로 */
export interface FlowLine {
  points: [number, number][]
  level: FlowLevel
}

/** 평소(모르는 길)에 견준 차 수·빠르기 */
interface Flow {
  cars: number
  speed: number
}
const FLOW: Record<FlowLevel, Flow> = {
  FREE: { cars: 0.5, speed: 1 },
  SLOW: { cars: 1.1, speed: 0.55 },
  JAM: { cars: 2.5, speed: 0.22 },
}
const USUAL: Flow = { cars: 1, speed: 1 }
/** 다 막혀도 차 수 상한의 몇 배까지만 */
export const BUSY_MAX = 2
/** 지도의 길과 소통 상태 도로를 같은 길로 볼 거리(m, 골목은 짧게)·방향 차이 */
const FLOW_NEAR = 16
const FLOW_NEAR_MINOR = 8
const FLOW_TURN = (30 * Math.PI) / 180
/** 길을 따라 이 간격(m)마다 견준다 */
const FLOW_STEP = 25
const FLOW_CELL = 40
/** 견준 자리 가운데 이만큼은 맞아야 그 길의 상태로 본다 */
const FLOW_SHARE = 0.4

/** 길을 실제 폭으로 그릴 때 — 연결로는 반 */
export const roadWidth = (cls: RoadClass, ramp = false) => ROAD[cls].width * (ramp ? 0.5 : 1)

/** 화면에서 승용차가 이보다(px) 짧아지면 키워서 그린다 — 큰 단지나 휴대폰은 지도가 덜 확대돼 차가 점처럼 보인다 */
const MIN_CAR_PX = 5
const CAR_MAX = 4.5
/**
 * 1m 가 몇 px 인지에 따라 차와 길을 실제보다 몇 배로 그릴지. 차를 키우면 마주 오는 차와 겹치므로 길 폭(과 차로 사이)도 넓히되,
 * 똑같이 넓히면 멀리서 길이 동네를 덮어 늘어난 몫의 반만
 */
export function viewScale(pxPerM: number): { car: number; road: number } {
  const car = Math.min(CAR_MAX, Math.max(1, MIN_CAR_PX / (SEDAN.length * pxPerM)))
  return { car, road: 1 + (car - 1) / 2 }
}
/** viewScale 이 꺾이는 1m 당 px — 이 사이사이는 길 폭이 1m 당 px 에 곧게 비례한다 */
export const scaleBends = () => [MIN_CAR_PX / SEDAN.length / CAR_MAX, MIN_CAR_PX / SEDAN.length]

/** 이만큼(m) 떨어진 끝점까지 같은 교차로로 본다 */
const JOIN_M = 1.5
/** 새로 나타나거나 막다른 길에서 사라질 때 커지고 작아지는 시간(초)·거리(m) */
const GROW_SEC = 0.6
const SHRINK_M = 14
/** 교차로에서 이보다 많이 꺾지 않는다 (도) */
const MAX_TURN = (115 * Math.PI) / 180

interface Edge {
  key: string
  x: number[]
  y: number[]
  /** 꼭짓점까지의 거리 */
  at: number[]
  len: number
  road: (typeof ROAD)[RoadClass]
  width: number
  oneway: -1 | 0 | 1
  /** 한 방향 차로 수 */
  lanes: number
  /** 선이 그어진 방향·거꾸로 달리는 차의 소통 상태 */
  flow: [Flow, Flow]
}

/** 소통 상태 도로를 짧게 자른 조각 */
interface FlowPiece {
  ax: number
  ay: number
  bx: number
  by: number
  heading: number
  level: FlowLevel
}

interface Turn {
  edge: Edge
  dir: 1 | -1
  /** 그 길에서 달리기 시작하는 자리 (달리는 방향으로 잰 거리) */
  s: number
}

interface Car {
  edge: Edge
  dir: 1 | -1
  s: number
  lane: number
  v: number
  /** 이 차가 내고 싶은 빠르기 — 길 빠르기의 몇 배 */
  pace: number
  heading: number
  next: Turn | null
  age: number
  x: number
  y: number
  kind: Kind
  color: [number, number, number]
}

interface Kind {
  length: number
  width: number
  body: number
  cabin: number
}
const SEDAN: Kind = { length: 5.6, width: 2.5, body: 1.0, cabin: 0.8 }
const TRUCK: Kind = { length: 8.6, width: 2.9, body: 3.2, cabin: 0 }
const BUS: Kind = { length: 12.5, width: 3, body: 3.5, cabin: 0 }

/** 우리나라 길에 많은 흰색·회색·검정 위주, 가끔 빨강·파랑·주황(택시) */
const SEDAN_COLORS: [number, number, number][] = [
  [0.96, 0.96, 0.95], [0.96, 0.96, 0.95], [0.96, 0.96, 0.95], [0.78, 0.79, 0.8], [0.55, 0.57, 0.6],
  [0.16, 0.17, 0.19], [0.16, 0.17, 0.19], [0.82, 0.16, 0.14], [0.15, 0.33, 0.68], [0.95, 0.55, 0.12],
]
const BUS_COLORS: [number, number, number][] = [[0.13, 0.42, 0.78], [0.2, 0.6, 0.3], [0.83, 0.2, 0.17]]
const TRUCK_COLORS: [number, number, number][] = [[0.93, 0.93, 0.9], [0.24, 0.42, 0.7]]

/** 차 한 대가 그리는 쪽에 넘기는 수 — x, y, cos, sin, 길이, 폭, 몸통 높이, 지붕 높이, 빨강, 초록, 파랑 */
export const CAR_FLOATS = 11

export class TrafficSim {
  private edges: Edge[] = []
  private weights: number[] = []
  private total = 0
  private cars: Car[] = []
  private grid = new Map<string, { edge: Edge; i: number }[]>()
  private readonly maxCars: number
  private readonly random: () => number
  /** 차와 길을 실제보다 몇 배로 그리는지 (viewScale) — 앞차와의 간격·길에서 비켜 달리는 거리도 그만큼 */
  scale = { car: 1, road: 1 }
  private radius = 0
  private flowGrid = new Map<string, FlowPiece[]>()
  /** 길마다 한 번만 견준다 */
  private flowOf = new Map<string, [Flow, Flow]>()

  constructor(maxCars: number, random: () => number = Math.random) {
    this.maxCars = maxCars
    this.random = random
  }

  get count() {
    return this.cars.length
  }

  /**
   * 길을 바꿔 끼운다 — 지도 타일이 이어서 오거나 보는 자리가 넓어졌을 때. 그대로 있는 길의 차는 달리던 대로 두고,
   * 사라진 길의 차만 없앤다. radius(m) 밖의 길은 쓰지 않는다
   */
  setRoads(roads: RoadLine[], radius: number) {
    if (radius !== this.radius) this.flowOf.clear()
    this.radius = radius
    const edges = new Map<string, Edge>()
    for (const r of roads) {
      const edge = toEdge(r)
      if (edge && !edges.has(edge.key) && edge.x.some((x, i) => Math.hypot(x, edge.y[i]) <= radius)) edges.set(edge.key, edge)
    }
    this.edges = [...edges.values()]
    this.grid.clear()
    for (const edge of this.edges) {
      for (let i = 0; i < edge.x.length; i++) {
        const cell = cellOf(edge.x[i], edge.y[i])
        const list = this.grid.get(cell)
        if (list) list.push({ edge, i })
        else this.grid.set(cell, [{ edge, i }])
      }
    }
    /** 평소의 차 수와, 소통 상태를 넣은 차 수 */
    let usual = 0
    let want = 0
    this.total = 0
    this.weights = this.edges.map((e) => {
      e.flow = this.matchFlow(e)
      const oneWay = this.lengthInside(e) / e.road.gap
      usual += oneWay * (e.oneway === 0 ? 2 : 1)
      const n = oneWay * ((e.oneway === -1 ? 0 : e.flow[0].cars) + (e.oneway === 1 ? 0 : e.flow[1].cars))
      want += n
      return (this.total += n)
    })
    // 달리던 차는 새로 만든 같은 길로 옮겨 태우고, 다음 갈 길도 다시 고른다
    this.cars = this.cars.filter((c) => {
      const edge = edges.get(c.edge.key)
      if (!edge) return false
      c.edge = edge
      c.next = this.chooseNext(edge, c.dir)
      return true
    })
    // 상한에 걸려 있어도 막히는 만큼 늘고 널널한 만큼 줄게 — 평소 수에 비율을 곱한다
    const size = usual === 0 ? 0 : Math.min(this.maxCars * BUSY_MAX, Math.round((Math.min(this.maxCars, Math.round(usual)) * want) / usual))
    this.cars.length = Math.min(this.cars.length, size)
    // 처음 채울 때는 이미 달리던 것처럼, 뒤에 더하는 차는 작게 나타나 커진다
    const settled = this.cars.length === 0
    while (this.cars.length < size) {
      const car = this.spawn()
      if (!car) break
      if (settled) car.age = GROW_SEC
      this.cars.push(car)
    }
  }

  /** 도로의 지금 소통 상태 — 다음에 길을 끼울 때(setRoads)부터 차 수와 빠르기에 쓴다. 비우면 평소대로 */
  setFlow(lines: FlowLine[]) {
    this.flowGrid.clear()
    this.flowOf.clear()
    for (const { points, level } of lines) {
      for (let i = 1; i < points.length; i++) {
        const [x0, y0] = points[i - 1]
        const [x1, y1] = points[i]
        const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / FLOW_CELL)
        for (let k = 0; k < n; k++) {
          const piece = { ax: x0 + ((x1 - x0) * k) / n, ay: y0 + ((y1 - y0) * k) / n, bx: x0 + ((x1 - x0) * (k + 1)) / n, by: y0 + ((y1 - y0) * (k + 1)) / n, heading: Math.atan2(y1 - y0, x1 - x0), level }
          const cell = flowCell((piece.ax + piece.bx) / 2, (piece.ay + piece.by) / 2)
          const list = this.flowGrid.get(cell)
          if (list) list.push(piece)
          else this.flowGrid.set(cell, [piece])
        }
      }
    }
    // 달리던 차는 평소대로 뿌린 것이라 새로 뿌린다
    if (lines.length > 0) this.cars = []
  }

  clear() {
    this.cars = []
    this.flowGrid.clear()
    this.flowOf.clear()
    this.edges = []
    this.total = 0
    this.grid.clear()
  }

  step(dt: number) {
    if (dt <= 0) return
    this.keepDistance(dt)
    for (let i = 0; i < this.cars.length; i++) {
      const c = this.cars[i]
      c.age += dt
      c.s += c.v * dt
      // 짧은 길 여럿을 한 번에 지날 수도 있다
      for (let hop = 0; hop < 5 && c.s >= c.edge.len; hop++) {
        const turn = c.next
        if (!turn) break
        const over = c.s - c.edge.len
        c.edge = turn.edge
        c.dir = turn.dir
        c.s = turn.s + over
        c.lane = Math.min(c.lane, turn.edge.lanes - 1)
        c.next = this.chooseNext(c.edge, c.dir)
      }
      if (c.s >= c.edge.len || Math.hypot(c.x, c.y) > this.radius * 1.15) {
        const fresh = this.spawn()
        if (fresh) this.cars[i] = fresh
        continue
      }
      this.place(c, dt)
    }
  }

  /** 그릴 수를 채우고 차 수를 돌려준다. grow 는 나타나고 사라질 때의 크기 (0~1) */
  fill(out: Float32Array, grow = 1): number {
    let o = 0
    for (const c of this.cars) {
      const left = c.next ? 1 : Math.min(1, (c.edge.len - c.s) / SHRINK_M)
      const k = this.scale.car * grow * Math.min(1, c.age / GROW_SEC) * Math.max(0, left)
      out[o++] = c.x
      out[o++] = c.y
      out[o++] = Math.cos(c.heading)
      out[o++] = Math.sin(c.heading)
      out[o++] = c.kind.length * k
      out[o++] = c.kind.width * k
      out[o++] = c.kind.body * k
      out[o++] = c.kind.cabin * k
      out[o++] = c.color[0]
      out[o++] = c.color[1]
      out[o++] = c.color[2]
    }
    return this.cars.length
  }

  /** 앞차에 붙으면 앞차만큼 늦추고, 떨어지면 다시 제 빠르기로 */
  private keepDistance(dt: number) {
    const lanes = new Map<Edge, Car[]>()
    for (const c of this.cars) {
      const list = lanes.get(c.edge)
      if (list) list.push(c)
      else lanes.set(c.edge, [c])
    }
    for (const list of lanes.values()) {
      if (list.length > 1) list.sort((a, b) => a.dir - b.dir || a.lane - b.lane || a.s - b.s)
      for (let i = 0; i < list.length; i++) {
        const c = list[i]
        const want = speedOf(c.edge, c.dir) * c.pace
        const lead = list[i + 1]
        let target = want
        if (lead && lead.dir === c.dir && lead.lane === c.lane) {
          const gap = lead.s - c.s - ((lead.kind.length + c.kind.length) / 2) * this.scale.car
          if (gap < 4) target = Math.min(want, lead.v * 0.7)
          else if (gap < 14) target = Math.min(want, lead.v)
        }
        c.v += (target - c.v) * Math.min(1, dt * 4)
      }
    }
  }

  private place(c: Car, dt: number) {
    const p = pointAt(c.edge, c.dir > 0 ? c.s : c.edge.len - c.s)
    const heading = c.dir > 0 ? p.heading : p.heading + Math.PI
    // 꺾인 곳에서 휙 돌지 않고 부드럽게
    c.heading += angleBetween(c.heading, heading) * Math.min(1, dt * 9)
    const side = sideOf(c.edge, c.lane) * this.scale.road
    // 달리는 방향의 오른쪽으로 비켜서 (우측통행)
    c.x = p.x + Math.sin(c.heading) * side
    c.y = p.y - Math.cos(c.heading) * side
  }

  private spawn(): Car | null {
    if (this.total <= 0) return null
    const pick = this.random() * this.total
    let lo = 0
    let hi = this.weights.length - 1
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (this.weights[mid] <= pick) lo = mid + 1
      else hi = mid
    }
    const edge = this.edges[lo]
    const dir: 1 | -1 = edge.oneway !== 0 ? edge.oneway : this.random() * (edge.flow[0].cars + edge.flow[1].cars) < edge.flow[0].cars ? 1 : -1
    let s = 0
    // 긴 길은 보이는 자리 밖까지 뻗는다 — 안쪽에 떨어질 때까지 몇 번 고른다
    for (let i = 0; i < 6; i++) {
      s = this.random() * edge.len
      const p = pointAt(edge, dir > 0 ? s : edge.len - s)
      if (Math.hypot(p.x, p.y) <= this.radius) break
    }
    const big = edge.road.rank >= 2 ? this.random() : 1
    const kind = big < 0.06 ? BUS : big < 0.14 ? TRUCK : SEDAN
    const colors = kind === BUS ? BUS_COLORS : kind === TRUCK ? TRUCK_COLORS : SEDAN_COLORS
    const pace = 0.85 + this.random() * 0.3
    const car: Car = {
      edge,
      dir,
      s,
      lane: Math.floor(this.random() * edge.lanes),
      v: speedOf(edge, dir) * pace,
      pace,
      heading: 0,
      next: this.chooseNext(edge, dir),
      age: 0,
      x: 0,
      y: 0,
      kind,
      color: colors[Math.floor(this.random() * colors.length)],
    }
    const at = pointAt(edge, dir > 0 ? s : edge.len - s).heading
    car.heading = dir > 0 ? at : at + Math.PI
    this.place(car, 0)
    return car
  }

  /** 길 끝에서 이어 갈 길 — 곧은 길·큰 길일수록 자주. 없으면 null (거기서 사라진다) */
  private chooseNext(edge: Edge, dir: 1 | -1): Turn | null {
    const last = edge.x.length - 1
    const [end, before] = dir > 0 ? [last, last - 1] : [0, 1]
    const heading = Math.atan2(edge.y[end] - edge.y[before], edge.x[end] - edge.x[before])
    const options: { turn: Turn; weight: number }[] = []
    let sum = 0
    const add = (next: Edge, i: number, way: 1 | -1) => {
      const j = i + way
      if (j < 0 || j >= next.x.length || (next.oneway !== 0 && next.oneway !== way)) return
      const off = Math.abs(angleBetween(heading, Math.atan2(next.y[j] - next.y[i], next.x[j] - next.x[i])))
      if (off > MAX_TURN) return
      const weight = (Math.cos(off) + 1.1) ** 3 * next.road.rank
      sum += weight
      options.push({ turn: { edge: next, dir: way, s: way > 0 ? next.at[i] : next.len - next.at[i] }, weight })
    }
    for (const { edge: next, i } of this.near(edge.x[end], edge.y[end])) {
      if (next === edge) continue
      add(next, i, 1)
      add(next, i, -1)
    }
    let pick = this.random() * sum
    for (const o of options) {
      pick -= o.weight
      if (pick <= 0) return o.turn
    }
    return options.at(-1)?.turn ?? null
  }

  /** 그 길의 두 방향에 가장 많이 맞는 소통 상태 — 길을 따라 몇 군데에서 가깝고 나란한 도로를 찾는다. 모르면 평소대로 */
  private matchFlow(e: Edge): [Flow, Flow] {
    if (this.flowGrid.size === 0) return [USUAL, USUAL]
    const known = this.flowOf.get(e.key)
    if (known) return known
    const reach = e.road.rank > 1 ? FLOW_NEAR : FLOW_NEAR_MINOR
    const votes: Partial<Record<FlowLevel, number>>[] = [{}, {}]
    let tried = 0
    const n = Math.max(1, Math.round(e.len / FLOW_STEP))
    for (let i = 0; i < n; i++) {
      const p = pointAt(e, ((i + 0.5) / n) * e.len)
      if (Math.hypot(p.x, p.y) > this.radius) continue
      tried++
      for (const way of [0, 1]) {
        const level = this.flowAt(p.x, p.y, way === 0 ? p.heading : p.heading + Math.PI, reach)
        if (level) votes[way][level] = (votes[way][level] ?? 0) + 1
      }
    }
    const pick = (vote: Partial<Record<FlowLevel, number>>): Flow => {
      const list = Object.entries(vote) as [FlowLevel, number][]
      if (list.reduce((sum, [, v]) => sum + v, 0) < Math.max(1, tried * FLOW_SHARE)) return USUAL
      return FLOW[list.reduce((a, b) => (b[1] > a[1] ? b : a))[0]]
    }
    const flow: [Flow, Flow] = [pick(votes[0]), pick(votes[1])]
    this.flowOf.set(e.key, flow)
    return flow
  }

  private flowAt(x: number, y: number, heading: number, reach: number): FlowLevel | null {
    let best: FlowLevel | null = null
    let gap = reach
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (const f of this.flowGrid.get(flowCell(x + dx * FLOW_CELL, y + dy * FLOW_CELL)) ?? []) {
          if (Math.abs(angleBetween(heading, f.heading)) > FLOW_TURN) continue
          const [vx, vy] = [f.bx - f.ax, f.by - f.ay]
          const t = Math.max(0, Math.min(1, ((x - f.ax) * vx + (y - f.ay) * vy) / (vx * vx + vy * vy)))
          const d = Math.hypot(f.ax + vx * t - x, f.ay + vy * t - y)
          if (d <= gap) [best, gap] = [f.level, d]
        }
      }
    }
    return best
  }

  private near(x: number, y: number) {
    const out: { edge: Edge; i: number }[] = []
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (const v of this.grid.get(cellOf(x + dx * JOIN_M, y + dy * JOIN_M)) ?? []) {
          if (Math.hypot(v.edge.x[v.i] - x, v.edge.y[v.i] - y) <= JOIN_M) out.push(v)
        }
      }
    }
    return out
  }

  private lengthInside(e: Edge) {
    let sum = 0
    for (let i = 1; i < e.x.length; i++) {
      if (Math.hypot((e.x[i] + e.x[i - 1]) / 2, (e.y[i] + e.y[i - 1]) / 2) <= this.radius) sum += e.at[i] - e.at[i - 1]
    }
    return sum
  }
}

const speedOf = (e: Edge, dir: 1 | -1) => e.road.speed * e.flow[dir > 0 ? 0 : 1].speed
const flowCell = (x: number, y: number) => `${Math.floor(x / FLOW_CELL)},${Math.floor(y / FLOW_CELL)}`
const cellOf = (x: number, y: number) => `${Math.floor(x / JOIN_M)},${Math.floor(y / JOIN_M)}`

function toEdge(r: RoadLine): Edge | null {
  const x: number[] = []
  const y: number[] = []
  const at: number[] = []
  for (const [px, py] of r.points) {
    const n = x.length
    const step = n === 0 ? 0 : Math.hypot(px - x[n - 1], py - y[n - 1])
    if (n > 0 && step < 0.05) continue
    x.push(px)
    y.push(py)
    at.push(n === 0 ? 0 : at[n - 1] + step)
  }
  const len = at.at(-1) ?? 0
  if (x.length < 2 || len < 3) return null
  const road = ROAD[r.cls]
  const width = roadWidth(r.cls, r.ramp)
  const lanes = r.ramp ? 1 : r.oneway === 0 ? road.lanes : road.lanes + 1
  const id = [x[0], y[0], x.at(-1)!, y.at(-1)!, len].map((v) => Math.round(v))
  return { key: `${r.cls}|${r.oneway}|${id.join(',')}`, x, y, at, len, road, width, oneway: r.oneway, lanes, flow: [USUAL, USUAL] }
}

/** 길 가운데에서 오른쪽으로 몇 m — 양방향은 오른쪽 절반을, 일방통행은 길 전체를 차로로 나눈다 */
function sideOf(e: Edge, lane: number): number {
  const part = (lane + 0.5) / e.lanes
  return e.oneway === 0 ? (e.width / 2) * part : e.width * (part - 0.5)
}

function pointAt(e: Edge, t: number): { x: number; y: number; heading: number } {
  let lo = 1
  let hi = e.at.length - 1
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (e.at[mid] < t) lo = mid + 1
    else hi = mid
  }
  const dx = e.x[lo] - e.x[lo - 1]
  const dy = e.y[lo] - e.y[lo - 1]
  const k = (t - e.at[lo - 1]) / (e.at[lo] - e.at[lo - 1])
  return { x: e.x[lo - 1] + dx * k, y: e.y[lo - 1] + dy * k, heading: Math.atan2(dy, dx) }
}

/** a 에서 b 로 돌 각 (−π ~ π) */
function angleBetween(a: number, b: number): number {
  return ((((b - a) % (2 * Math.PI)) + 3 * Math.PI) % (2 * Math.PI)) - Math.PI
}
