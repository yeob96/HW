import assert from 'node:assert/strict'
import { test } from 'node:test'
import { CAR_FLOATS, type RoadLine, TrafficSim } from '../src/utils/trafficSim.ts'

/** 늘 같은 순서로 나오는 난수 */
function seeded(seed = 7) {
  let a = seed
  return () => {
    a = (a * 1103515245 + 12345) % 2147483648
    return a / 2147483648
  }
}
const run = (sim: TrafficSim, seconds: number, each?: () => void) => {
  for (let t = 0; t < seconds; t += 1 / 60) {
    sim.step(1 / 60)
    each?.()
  }
}
const cars = (sim: TrafficSim) => {
  const buf = new Float32Array(CAR_FLOATS * 500)
  const n = sim.fill(buf)
  return Array.from({ length: n }, (_, i) => ({ x: buf[i * CAR_FLOATS], y: buf[i * CAR_FLOATS + 1], cos: buf[i * CAR_FLOATS + 2], size: buf[i * CAR_FLOATS + 4] }))
}

const twoWay: RoadLine = { points: [[-300, 0], [300, 0]], cls: 'primary', oneway: 0 }

test('양방향 길 — 오른쪽으로 달린다 (동쪽으로 가는 차는 길 남쪽)', () => {
  const sim = new TrafficSim(100, seeded())
  sim.setRoads([twoWay], 400)
  run(sim, 3)
  const list = cars(sim).filter((c) => c.size > 0)
  assert.ok(list.some((c) => c.cos > 0.99) && list.some((c) => c.cos < -0.99))
  for (const c of list) assert.ok(c.cos > 0 ? c.y < 0 : c.y > 0, `x ${c.x} y ${c.y}`)
})

test('일방통행은 정해진 방향으로만', () => {
  const sim = new TrafficSim(100, seeded())
  sim.setRoads([{ ...twoWay, oneway: -1 }], 400)
  run(sim, 2)
  for (const c of cars(sim)) assert.ok(c.cos < -0.99)
})

test('길 끝에서 이어진 길로 넘어가고 튀지 않는다', () => {
  const sim = new TrafficSim(1, seeded(3))
  // 동쪽으로 갔다가 북쪽으로 꺾이는 일방통행 고리 — 끊긴 곳이 없으니 차가 계속 이어 달린다
  const ring: [number, number][] = [[0, 0], [100, 0], [100, 100], [0, 100]]
  sim.setRoads(ring.map((p, i) => ({ points: [p, ring[(i + 1) % 4]], cls: 'secondary', oneway: 1 }) as RoadLine), 400)
  run(sim, 1)
  let [last] = cars(sim)
  let far = 0
  run(sim, 20, () => {
    const [c] = cars(sim)
    far = Math.max(far, Math.hypot(c.x - last.x, c.y - last.y))
    last = c
  })
  assert.ok(far > 0 && far < 4, `한 프레임에 ${far}m`)
})

test('막다른 길에서는 작아지며 사라지고, 차 수는 그대로', () => {
  const sim = new TrafficSim(30, seeded())
  sim.setRoads([twoWay], 400)
  const before = sim.count
  let small = false
  run(sim, 30, () => {
    small ||= cars(sim).some((c) => c.size > 0 && c.size < 2)
  })
  assert.ok(small)
  assert.equal(sim.count, before)
})

test('차 수 — 길이에 따라 늘고 상한을 넘지 않으며, 보이는 자리 밖의 길은 뺀다', () => {
  const sim = new TrafficSim(20, seeded())
  sim.setRoads([twoWay], 400)
  assert.equal(sim.count, 20)
  const few = new TrafficSim(500, seeded())
  few.setRoads([twoWay, { points: [[5000, 0], [6000, 0]], cls: 'primary', oneway: 0 }], 400)
  assert.equal(few.count, Math.round((600 / 40) * 2))
  few.setRoads([], 400)
  assert.equal(few.count, 0)
})

test('길을 다시 받아도 그대로인 길의 차는 제자리', () => {
  const sim = new TrafficSim(100, seeded())
  sim.setRoads([twoWay], 400)
  run(sim, 1)
  const before = cars(sim)
  sim.setRoads([twoWay, { points: [[0, 0], [0, 300]], cls: 'minor', oneway: 0 }], 400)
  assert.deepEqual(cars(sim).slice(0, before.length), before)
})
