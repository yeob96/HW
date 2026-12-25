import assert from 'node:assert/strict'
import { test } from 'node:test'
import { areaGroups, basisText, changePct, compareHouse, contractOf, converted, dealsOf, myPrice, recentHousePrice, recentPrice } from '../src/utils/contractPrice.ts'

const today = new Date(2026, 11, 25)
const source = {
  trades: [
    { dealDate: '2026-11-01', area: 84.9, price: 50_000, cancelled: false },
    { dealDate: '2026-10-01', area: 84.2, price: 54_000, cancelled: false },
    { dealDate: '2026-10-05', area: 84.9, price: 99_000, cancelled: true },
    { dealDate: '2026-09-01', area: 59.9, price: 30_000, cancelled: false },
    { dealDate: '2026-01-01', area: 84.9, price: 10_000, cancelled: false },
  ],
  rents: [
    { dealDate: '2026-12-01', area: 84.9, deposit: 30_000, monthlyRent: 0 },
    { dealDate: '2026-12-02', area: 84.9, deposit: 5_000, monthlyRent: 100 },
    { dealDate: '2026-11-02', area: 84.9, deposit: 10_000, monthlyRent: 80 },
  ],
}

test('계약마다 견주는 거래가 다르다', () => {
  assert.equal(contractOf('OWN'), 'trade')
  assert.equal(contractOf('JEONSE'), 'jeonse')
  assert.equal(contractOf('MONTHLY'), 'monthly')
  assert.equal(contractOf('FREE'), null)
  assert.equal(dealsOf(source, 'jeonse').length, 1)
  assert.equal(dealsOf(source, 'monthly').length, 2)
})

test('월세는 연 5%로 보증금에 합친다', () => {
  assert.equal(converted(5_000, 100), 29_000)
})

test('같은 평형의 최근 6개월 평균 — 해제·다른 평형·오래된 거래는 뺀다', () => {
  assert.deepEqual(recentPrice(source, 'trade', 84.9, today), { avg: 52_000, count: 2, deposit: null, monthlyRent: null })
  assert.deepEqual(recentPrice(source, 'monthly', 84.9, today), { avg: 29_100, count: 2, deposit: 7_500, monthlyRent: 90 })
  assert.equal(recentPrice(source, 'trade', 135, today).avg, null)
})

test('내 계약 금액(원 → 만원)과 대비 %', () => {
  const home = { acquiredPrice: 400_000_000, deposit: 250_000_000, monthlyRent: null }
  assert.equal(myPrice({ ...home, tenure: 'OWN' }), 40_000)
  assert.equal(myPrice({ ...home, tenure: 'JEONSE' }), 25_000)
  assert.equal(myPrice({ ...home, tenure: 'MONTHLY' }), null)
  assert.equal(myPrice({ acquiredPrice: null, deposit: 50_000_000, monthlyRent: 1_000_000, tenure: 'MONTHLY' }), 29_000)
  assert.equal(changePct(25_000, 30_000), 20)
  assert.equal(changePct(40_000, 36_000), -10)
  assert.equal(changePct(null, 30_000), null)
  assert.equal(changePct(25_000, null), null)
})

test('평형 고르기는 1㎡ 안쪽으로 붙은 면적을 거래가 많은 하나로 묶는다', () => {
  const groups = areaGroups([101.9, 59.9, 85, 84.9, 102, 74.9], [84.9, 84.9, 85, 102, 101.9, 101.9])
  assert.deepEqual(groups.map((g) => g.area), [59.9, 74.9, 84.9, 101.9])
  assert.deepEqual(groups[2].members, [84.9, 85])
})

const sale = (area: number, price: number, sameBuilding: boolean, dealDate = '2026-11-01') => ({ dealDate, area, price, sameBuilding })
const around = {
  umdNm: '역삼동',
  trades: [sale(40, 30_000, true), sale(40.5, 32_000, true), sale(42, 40_000, false), sale(38, 20_000, false), sale(41, 90_000, false), sale(60, 70_000, false), sale(40, 1_000, false, '2026-01-01')],
  rents: [],
}

test('빌라는 같은 건물의 같은 평형이 있으면 그 평균', () => {
  assert.deepEqual(recentHousePrice(around, 'trade', 40, today), { scope: 'building', avg: 31_000, count: 2, deposit: null, monthlyRent: null })
})

test('같은 건물에 없으면 같은 동의 비슷한 크기(±10%) 중간값 — 튀는 값에 휘둘리지 않는다', () => {
  const others = { ...around, trades: around.trades.filter((t) => !t.sameBuilding) }
  // 36~44㎡: 2억 · 4억 · 9억 → 4억. 60㎡ 와 6개월 전 거래는 빠진다
  assert.deepEqual(recentHousePrice(others, 'trade', 40, today), { scope: 'town', avg: 40_000, count: 3, deposit: null, monthlyRent: null })
  assert.equal(recentHousePrice(others, 'trade', 100, today).avg, null)
  const compared = compareHouse({ tenure: 'OWN', acquiredPrice: 320_000_000, deposit: null, monthlyRent: null, areaM2: 40 }, others, today)
  assert.equal(compared?.pct, 25)
  assert.equal(basisText(compared!.scope, compared!.town), '역삼동 비슷한 크기 중간값')
})

