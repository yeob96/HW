import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { OnbidPlace, Presale, RentalNotice } from '../src/api/client.ts'
import type { Wish } from '../src/api/home.ts'
import { presalePlaces, rentalPlaces } from '../src/utils/noticePlaces.ts'
import { EMPTY_WISH, widenings } from '../src/utils/wish.ts'
import { auctionType, matchAuctions, matchPresales, matchRentals, regionRank } from '../src/utils/wishMatch.ts'

const TODAY = '2026-12-28'
const EOK = 100_000_000
const PATHS = ['서울특별시>송파구', '경기도>성남시 분당구']
const wish = (patch: Partial<Wish> = {}): Wish => ({ ...EMPTY_WISH, lawdCds: ['11710', '41135'], ...patch })

test('지역 — 그 시군구가 먼저, 같은 시도는 그다음, 구가 나뉜 시는 시까지만 적혀도 맞다', () => {
  assert.equal(regionRank(PATHS, '서울특별시', '송파구'), 2)
  assert.equal(regionRank(PATHS, '서울특별시', '강서구'), 1)
  assert.equal(regionRank(PATHS, '경기도', '성남시'), 2)
  assert.equal(regionRank(PATHS, '경기도', '성남시 중원구'), 1)
  assert.equal(regionRank(PATHS, '부산광역시', '해운대구'), 0)
  assert.equal(regionRank(PATHS, null, null, true), 1)
  assert.equal(regionRank(PATHS, '서울특별시', null), 1)
})

const presale = (no: string, p: Partial<Presale> = {}) =>
  ({ houseManageNo: no, pblancNo: no, houseName: `단지 ${no}`, area: '서울', address: '서울특별시 송파구 가락동 1', category: 'APT', receiptStart: '2026-12-26', receiptEnd: '2026-12-30', moveInMonth: '202806', range: { priceMin: 50_000, priceMax: 80_000, areaMin: 59, areaMax: 84 }, ...p }) as unknown as Presale
const presaleIds = (list: Presale[], w: Wish) => matchPresales(presalePlaces(list, []), w, PATHS, TODAY).map((m) => m.id)

test('분양 — 끝난 것·다른 시도·예산을 넘는 것은 빼고, 찾는 시군구부터 마감이 가까운 순', () => {
  const list = [
    presale('far', { address: '서울특별시 강서구 마곡동 1', receiptEnd: '2026-12-29' }),
    presale('late', { receiptEnd: '2027-01-10' }),
    presale('soon'),
    presale('closed', { receiptStart: '2026-12-01', receiptEnd: '2026-12-03' }),
    presale('busan', { address: '부산광역시 해운대구 우동 1', area: '부산' }),
    presale('dear', { range: { priceMin: 200_000, priceMax: 300_000, areaMin: 59, areaMax: 84 } }),
    presale('unknown', { range: null, receiptEnd: '2027-01-20' }),
  ]
  assert.deepEqual(presaleIds(list, wish({ cash: 7 * EOK })), ['soon:soon', 'late:late', 'unknown:unknown', 'far:far'])
  const [first] = matchPresales(presalePlaces(list, []), wish({ cash: 7 * EOK }), PATHS, TODAY)
  assert.deepEqual(first.reasons.map((r) => r.text), ['찾는 지역 · 송파구', '마감 D-2', '예산에 맞는 평형이 있어요', '2028년 6월 입주'])
})

test('분양 — 오피스텔만 찾으면 아파트는 빼고, 토지만 찾으면 형태는 보지 않는다', () => {
  const list = [presale('apt'), presale('offi', { category: 'URBTY' })]
  assert.deepEqual(presaleIds(list, wish({ types: ['OFFI'] })), ['offi:offi'])
  assert.equal(presaleIds(list, wish({ types: ['LAND'] })).length, 2)
})

test('분양 — 크기가 하나도 안 겹치면 뺀다', () => {
  assert.equal(presaleIds([presale('a')], wish({ areaMax: 40 })).length, 0)
  assert.equal(presaleIds([presale('a')], wish({ areaMin: 85 })).length, 0)
  assert.equal(presaleIds([presale('a')], wish({ areaMin: 60, areaMax: 85 })).length, 1)
})

const rental = (id: string, p: Partial<RentalNotice> = {}) =>
  ({ id, name: `${id} 행복주택`, region: '서울특별시', address: null, status: '접수중', type: '행복주택', supplier: 'LH', receiptStart: '2026-12-26', receiptEnd: '2026-12-30', closeDate: '2026-12-30', deposit: 30_000_000, monthlyRent: 200_000, complexes: [], ...p }) as unknown as RentalNotice

test('임대 — 공고마다 한 장, 여러 단지면 찾는 시군구의 싼 것으로', () => {
  const many = rental('many', {
    complexes: [
      { name: '강서', address: '서울특별시 강서구 마곡동 1', deposit: 10_000_000, monthlyRent: 100_000 },
      { name: '송파 큰 집', address: '서울특별시 송파구 가락동 1', deposit: 50_000_000, monthlyRent: 300_000 },
      { name: '송파 작은 집', address: '서울특별시 송파구 장지동 1', deposit: 20_000_000, monthlyRent: 150_000 },
    ] as RentalNotice['complexes'],
  })
  const found = matchRentals(rentalPlaces([rental('sido'), many], []), wish(), PATHS, TODAY)
  assert.deepEqual(found.map((m) => [m.id, m.item.title, m.near]), [
    ['many', '송파 작은 집', true],
    ['sido', 'sido 행복주택', false],
  ])
})

test('임대 — 보증금은 예산으로, 월세는 월세 한도로 거른다', () => {
  const places = rentalPlaces([rental('a')], [])
  assert.equal(matchRentals(places, wish({ cash: 20_000_000 }), PATHS, TODAY).length, 0)
  assert.equal(matchRentals(places, wish({ cash: 30_000_000, monthlyMax: 100_000 }), PATHS, TODAY).length, 0)
  assert.equal(matchRentals(places, wish({ cash: 30_000_000, monthlyMax: 200_000 }), PATHS, TODAY).length, 1)
})

const item = (id: number, p: Partial<OnbidPlace> = {}) =>
  ({ id, name: null, usage: '아파트', kind: '주거용건물', sdNm: '서울특별시', sggNm: '송파구', emdNm: '가락동', lat: 37, lng: 127, approx: false, appraisal: 10 * EOK, price: 7 * EOK, ratio: 70, failed: 2, endAt: '202701031700', warning: false, caution: false, rent: false, ...p }) as OnbidPlace

test('공매 — 형태를 안 고르면 집만, 위험 표시는 뒤로, 감정가보다 싼 것부터', () => {
  const list = [item(1, { ratio: 90 }), item(2, { warning: true, ratio: 50 }), item(3), item(4, { usage: '임야', kind: '토지' }), item(5, { sggNm: '강서구', ratio: 40 }), item(6, { rent: true }), item(7, { price: 20 * EOK })]
  assert.deepEqual(matchAuctions(list, wish({ cash: 10 * EOK }), PATHS).map((m) => m.id), ['3', '1', '2', '5'])
  assert.deepEqual(matchAuctions(list, wish({ types: ['LAND'] }), PATHS).map((m) => m.id), ['4'])
  assert.deepEqual(matchAuctions(list, wish({ trades: ['MONTHLY'] }), PATHS).map((m) => m.id), ['6'])
  assert.equal(matchAuctions(list, wish(), PATHS).find((m) => m.id === '2')?.reasons[0].bad, true)
})

test('공매 용도 → 집의 형태', () => {
  assert.equal(auctionType({ usage: '도시형생활주택', kind: '주거용건물' }), 'VILLA')
  assert.equal(auctionType({ usage: '오피스텔', kind: '용도복합용건물' }), 'OFFI')
  assert.equal(auctionType({ usage: '근린생활시설', kind: '상가용및업무용건물' }), 'STORE')
  assert.equal(auctionType({ usage: null, kind: null }), 'ETC')
})

test('넓히기는 그 탭이 쓰는 조건만 권한다', () => {
  const w = wish({ cash: EOK, commuteMax: 45, monthlyMax: 500_000, trades: ['SALE'], buildYearMin: 2016 })
  assert.deepEqual(widenings(w, null, ['loan', 'monthlyMax']).map((x) => x.label), ['예산 1,000만 올리기', '월세 한도 안 보기'])
  // 매매만 찾을 때 월세 한도는 뜻이 없다
  assert.ok(!widenings(w, null).some((x) => x.label.startsWith('월세')))
})
