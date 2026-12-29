import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { StudioBuilding } from '../src/api/platform.ts'
import { NO_FILTER, STUDIO_SORTS, buildingName, studioNarrowed, studioPin, studioPlaces, studioPrice, typicalDeal } from '../src/utils/studio.ts'

const deal = (deposit: number, monthlyRent: number, area = 20) => ({ dealDate: '2026-12-01', area, floor: 3, deposit, monthlyRent })
const building = (patch: Partial<StudioBuilding>): StudioBuilding => ({ id: 'OFFI-11620-신림동-10-1', kind: 'OFFI', name: '별빛오피스텔', address: '서울특별시 관악구 신림동 10-1', umdNm: '신림동', buildYear: 2015, lat: 37.48, lng: 126.93, deals: [deal(1000, 60)], ...patch })

test('보통 계약 — 보증금을 월세로 바꿔 견준 가운데의 실제 계약 하나', () => {
  assert.equal(typicalDeal([]), null)
  // 보증금이 큰 대신 월세가 싼 계약도 같은 줄에 세운다
  assert.deepEqual(typicalDeal([deal(500, 40), deal(10000, 10), deal(1000, 50)]), deal(10000, 10))
})

test('거르기 — 월세와 전세를 가르고, 맞는 계약이 없는 건물은 빠진다', () => {
  const list = [building({ deals: [deal(1000, 60), deal(9000, 0), deal(500, 90)] }), building({ id: 'RH', kind: 'RH', name: '행복빌라', deals: [deal(8000, 0)] })]
  assert.deepEqual(studioPlaces(list, NO_FILTER).map((p) => [p.title, p.deals.length]), [['별빛오피스텔', 2]])
  assert.deepEqual(studioPlaces(list, { ...NO_FILTER, trade: 'JEONSE' }).map((p) => p.typical.deposit), [9000, 8000])
  assert.deepEqual(studioPlaces(list, { ...NO_FILTER, rentMax: 70 })[0].deals, [deal(1000, 60)])
  assert.equal(studioPlaces(list, { ...NO_FILTER, depositMax: 300 }).length, 0)
  assert.equal(studioPlaces(list, { ...NO_FILTER, kind: 'RH' }).length, 0)
  assert.equal(studioPlaces(list, { ...NO_FILTER, q: '신림 동' }).length, 1)
  assert.deepEqual([studioPlaces(list, NO_FILTER)[0].sido, studioPlaces(list, NO_FILTER)[0].sgg], ['서울특별시', '관악구'])
  assert.equal(studioNarrowed(NO_FILTER), false)
  assert.equal(studioNarrowed({ ...NO_FILTER, rentMax: 70 }), true)
})

test('이름 — 국토부가 지번을 이름 자리에 적은 빌라는 동과 지번으로', () => {
  assert.equal(buildingName(building({ name: '(10-1)' })), '신림동 10-1')
  assert.equal(buildingName(building({ name: null })), '신림동 10-1')
  assert.equal(buildingName(building({ name: '푸르지오시티2' })), '푸르지오시티2')
})

test('금액 글자와 차례', () => {
  assert.equal(studioPrice(deal(1000, 65)), '보증금 1,000만원 · 월 65만원')
  assert.equal(studioPrice(deal(12000, 0)), '전세 1억 2,000만원')
  assert.equal(studioPrice(deal(10000, 0)), '전세 1억원')
  assert.equal(studioPin(deal(1000, 65)), '월 65만원')
  const list = studioPlaces([building({ id: 'a', deals: [deal(1000, 90)] }), building({ id: 'b', deals: [deal(1000, 50), deal(1000, 55)] })], NO_FILTER)
  const by = (v: string) => [...list].sort(STUDIO_SORTS.find((s) => s.value === v)!.compare).map((p) => p.id)
  assert.deepEqual(by('MANY'), ['b', 'a'])
  assert.deepEqual(by('CHEAP'), ['b', 'a'])
})
