import assert from 'node:assert/strict'
import { test } from 'node:test'
import { CAR_FLOATS, type RoadLine, TrafficSim, viewScale } from '../src/utils/trafficSim.ts'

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

const flow = (level: 'FREE' | 'SLOW' | 'JAM', points: [number, number][] = [[-300, -5], [300, -5]]) => ({ level, points })

test('소통 상태 — 막히면 차가 늘고 느려지고, 널널하면 준다', () => {
  const count = (level?: 'FREE' | 'SLOW' | 'JAM') => {
    const sim = new TrafficSim(100, seeded())
    // 두 방향 모두 같은 상태
    if (level) sim.setFlow([flow(level), flow(level, [[300, 5], [-300, 5]])])
    sim.setRoads([twoWay], 400)
    const before = cars(sim).map((c) => c.x)
    run(sim, 1 / 60)
    const step = cars(sim).map((c, i) => Math.abs(c.x - before[i]))
    return { n: sim.count, fast: Math.max(...step) }
  }
  const [usual, free, slow, jam] = [count(), count('FREE'), count('SLOW'), count('JAM')]
  assert.ok(free.n < usual.n && usual.n <= slow.n && slow.n < jam.n, `${free.n} ${usual.n} ${slow.n} ${jam.n}`)
  assert.ok(jam.fast < slow.fast && slow.fast < free.fast)
})

test('소통 상태는 달리는 방향마다 따로 — 동쪽만 막히면 동쪽 차가 많다', () => {
  const sim = new TrafficSim(400, seeded())
  sim.setFlow([flow('JAM'), flow('FREE', [[300, 5], [-300, 5]])])
  sim.setRoads([twoWay], 400)
  const list = cars(sim)
  const east = list.filter((c) => c.cos > 0).length
  assert.ok(east > (list.length - east) * 2.5, `동 ${east} / 서 ${list.length - east}`)
})

test('소통 상태 — 멀거나 가로지르는 도로는 상관없고, 상한에 걸려도 두 배까지만', () => {
  const plain = new TrafficSim(400, seeded())
  plain.setRoads([twoWay], 400)
  const other = new TrafficSim(400, seeded())
  other.setFlow([flow('JAM', [[-300, 60], [300, 60]]), flow('JAM', [[0, -300], [0, 300]])])
  other.setRoads([twoWay], 400)
  assert.equal(other.count, plain.count)
  const full = new TrafficSim(10, seeded())
  full.setFlow([flow('JAM'), flow('JAM', [[300, 5], [-300, 5]])])
  full.setRoads([twoWay], 400)
  assert.equal(full.count, 20)
})

test('멀리서 보면 차를 키우고, 마주 오는 차와 겹치지 않게 길도 넓힌다', () => {
  // 가까이서는 실제 크기, 휴대폰에서 큰 단지(1m 가 0.28px)를 볼 때도 승용차가 4.5px 은 되게
  assert.deepEqual(viewScale(1), { car: 1, road: 1 })
  assert.ok(5.6 * viewScale(0.28).car * 0.28 >= 4.5)
  const far = viewScale(0.28)
  assert.ok(far.road > 1 && far.road < far.car)
  assert.deepEqual(viewScale(0.01), viewScale(0.1), '아주 멀어도 끝없이 키우지 않는다')

  const side = (scale: { car: number; road: number }) => {
    const sim = new TrafficSim(100, seeded())
    sim.scale = scale
    sim.setRoads([twoWay], 400)
    const list = cars(sim).filter((c) => c.cos > 0.99)
    return { y: Math.min(...list.map((c) => -c.y)), size: Math.max(...list.map((c) => c.size)) }
  }
  const [near, wide] = [side({ car: 1, road: 1 }), side(far)]
  assert.ok(Math.abs(wide.y - near.y * far.road) < 0.01)
  assert.ok(wide.size > near.size * 3)
})
