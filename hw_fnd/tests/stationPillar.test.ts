import assert from 'node:assert/strict'
import { test } from 'node:test'
import { MAX_PILLARS, type StationPlace, lineSummary, pickPillars, stationName } from '../src/utils/stationPillar.ts'

const HOME = { lng: 127.19, lat: 37.56 }
/** 단지에서 동쪽 x m, 북쪽 y m */
const at = (x: number, y: number) => ({ lng: HOME.lng + x / (110_990 * Math.cos((HOME.lat * Math.PI) / 180)), lat: HOME.lat + y / 110_990 })
const station = (name: string, x: number, y: number): StationPlace => ({ name, ...at(x, y), lines: [{ name: '5호선', color: '#794698' }] })

test('역마다 하나 — 단지에서 가장 가까운 출구에 세운다', () => {
  const list = pickPillars([station('미사', 300, 0)], [at(350, 0), at(240, 20), at(320, 60)], HOME)
  assert.equal(list.length, 1)
  assert.equal(list[0].name, '미사')
  assert.deepEqual({ lng: list[0].lng, lat: list[0].lat }, at(240, 20))
})

test('출구를 모르는 역은 역 한가운데에', () => {
  const [p] = pickPillars([station('시청', 500, 0)], [], HOME)
  assert.deepEqual({ lng: p.lng, lat: p.lat }, at(500, 0))
})

test('출구는 가장 가까운 역의 것 — 옆 역 출구를 가져오지 않는다', () => {
  const list = pickPillars([station('가', 600, 0), station('나', 200, 0)], [at(550, 0), at(180, 0)], HOME)
  assert.deepEqual(list.map((p) => p.name), ['나', '가'])
  assert.deepEqual({ lng: list[1].lng, lat: list[1].lat }, at(550, 0))
})

test('먼 역은 빼고, 많으면 가까운 역부터 몇 개만', () => {
  assert.deepEqual(pickPillars([station('멀다', 3000, 0)], [], HOME), [])
  const many = Array.from({ length: 12 }, (_, i) => station(`역${i}`, 100 + i * 80, 0))
  const list = pickPillars(many.reverse(), [], HOME)
  assert.equal(list.length, MAX_PILLARS)
  assert.equal(list[0].name, '역0')
})

test('이름표 — 번호 노선은 묶고, 노선이 많으면 줄인다', () => {
  const s = (...names: string[]) => lineSummary(names.map((name) => ({ name })))
  assert.equal(s('8호선'), '8호선')
  assert.equal(s('9호선', '8호선'), '8·9호선')
  assert.equal(s('부산 2호선', '부산 1호선'), '부산 1·2호선')
  assert.equal(s('수인·분당선', '신분당선'), '수인분당선 · 신분당선')
  assert.equal(s('3호선', '수인·분당선', 'GTX-A'), '3호선 · 수인분당선 외 1')
  assert.equal(s('의정부경전철: 발곡 → 탑석선', '의정부경전철'), '의정부경전철')
  assert.equal(s(), '')
  assert.equal(stationName('송파'), '송파역')
  assert.equal(stationName('서울역'), '서울역')
})
