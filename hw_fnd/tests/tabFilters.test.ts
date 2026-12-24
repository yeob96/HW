import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Presale, RentalNotice } from '../src/api/client.ts'
import type { ListingCard } from '../src/api/platform.ts'
import { LISTING_SORTS, listingDetailCount, listingNarrowed, listingPlaces, listingPriceShort, listingQueryFrom, patchListingParams, tradePatch } from '../src/utils/listingQuery.ts'
import { EMPTY_PRESALE, HH_LAST, type PresaleFilters, matchesPresale, moveInText, presaleDetailCount } from '../src/utils/presaleFilters.ts'
import { matchesAreas } from '../src/utils/regionMatch.ts'
import { EMPTY_RENTAL, type RentalFilters, compareRentalDeadline, matchesRental, rentalDetailCount, rentalStage } from '../src/utils/rentalFilters.ts'

const TODAY = '2026-12-24'

test('지역 맞추기 — 짧은 시도 이름, 광주·전남, 전국 공고', () => {
  assert.equal(matchesAreas([], '서울', null), true)
  assert.equal(matchesAreas(['경기도>김포시'], '경기', '경기도 김포시 사우동 1'), true)
  assert.equal(matchesAreas(['경기도>김포시'], '경기', '경기도 파주시 동패동 1'), false)
  assert.equal(matchesAreas(['경기도>수원시 장안구'], null, '경기도 수원시 파장동 1'), true)
  assert.equal(matchesAreas(['전남광주통합특별시'], '전남', null), true)
  assert.equal(matchesAreas(['서울특별시'], '부산', null), false)
  assert.equal(matchesAreas(['서울특별시'], '전국', null, true), true)
})

const rental = (p: Partial<RentalNotice>) => ({ id: 'PBLN1', name: '김포 행복주택', region: '경기도', address: null, status: '공고중', type: '행복주택', supplier: 'LH', receiptStart: null, receiptEnd: null, closeDate: '2026-12-30', postedDate: '2026-12-20', complexes: [], ...p }) as unknown as RentalNotice
const rentalOk = (n: Partial<RentalNotice>, f: Partial<RentalFilters> = {}) => matchesRental(rental(n), { ...EMPTY_RENTAL, ...f }, TODAY)

test('임대 조건 — 민간·공공, 상태, 검색어, 마감, 상시 모집', () => {
  assert.equal(rentalOk({}), true)
  assert.equal(rentalOk({}, { kinds: { public: false, private: true } }), false)
  assert.equal(rentalOk({ id: 'PR1' }, { kinds: { public: false, private: true } }), true)
  assert.equal(rentalOk({ status: '정정공고중' }, { statuses: ['공고중'] }), true)
  assert.equal(rentalOk({ status: '접수마감' }, { statuses: ['공고중', '접수중'] }), false)
  assert.equal(rentalOk({}, { q: '행복' }), true)
  assert.equal(rentalOk({}, { q: '매입' }), false)
  assert.equal(rentalOk({}, { closeWithin: '3' }), false)
  assert.equal(rentalOk({}, { closeWithin: '7' }), true)
  assert.equal(rentalOk({ closeDate: null }, { closeWithin: '7' }), false)
  assert.equal(rentalOk({ receiptStart: '2026-01-01', receiptEnd: '2026-12-31' }), false)
  assert.equal(rentalOk({ receiptStart: '2026-01-01', receiptEnd: '2026-12-31' }, { hideOngoing: false }), true)
  assert.equal(rentalOk({ closeDate: '2026-12-20' }, { hideClosed: true }), false)
  assert.equal(rentalDetailCount(EMPTY_RENTAL), 0)
  assert.equal(rentalDetailCount({ ...EMPTY_RENTAL, hideOngoing: false, suppliers: ['LH'] }), 2)
})

test('임대 차례 — 접수마감 표시가 붙은 것은 날짜가 남았어도 뒤로', () => {
  assert.equal(rentalStage(rental({ status: '접수마감' }), TODAY).stage, 'closed')
  const list = [rental({ id: 'a', status: '접수마감' }), rental({ id: 'b', closeDate: '2026-12-29' }), rental({ id: 'c', closeDate: '2026-12-25' })]
  assert.deepEqual(list.sort((a, b) => compareRentalDeadline(a, b, TODAY)).map((n) => n.id), ['c', 'b', 'a'])
})

const presale = (p: Partial<Presale>) => ({ houseManageNo: '1', pblancNo: '1', houseName: '김포 자이', area: '경기', address: '경기도 김포시 사우동 1', supplyKind: '민영', houseType: 'APT', receiptStart: '2026-12-28', receiptEnd: '2026-12-30', announceDate: '2026-12-10', totalHouseholds: 300, moveInMonth: '202806', range: { priceMin: 50_000, priceMax: 80_000, areaMin: 59, areaMax: 84 }, ...p }) as unknown as Presale
const presaleOk = (p: Partial<Presale>, f: Partial<PresaleFilters>) => matchesPresale(presale(p), { ...EMPTY_PRESALE, ...f }, TODAY)

test('분양 조건 — 상태, 분양가 범위가 걸치기만 해도, 세대수, 공고 시기, 입주', () => {
  assert.equal(presaleOk({}, {}), true)
  assert.equal(presaleOk({}, { stages: ['open'] }), false)
  assert.equal(presaleOk({}, { stages: ['open', 'soon'] }), true)
  assert.equal(presaleOk({}, { minPrice: '700000000' }), true)
  assert.equal(presaleOk({}, { minPrice: '900000000' }), false)
  assert.equal(presaleOk({}, { maxPrice: '500000000' }), true)
  assert.equal(presaleOk({}, { maxPrice: '400000000' }), false)
  assert.equal(presaleOk({ range: null }, { maxPrice: '400000000' }), false)
  assert.equal(presaleOk({}, { minHh: 5 }), false)
  assert.equal(presaleOk({}, { maxHh: 4 }), true)
  assert.equal(presaleOk({ totalHouseholds: null }, { maxHh: HH_LAST }), true)
  assert.equal(presaleOk({ announceDate: '2026-11-20' }, { announcedWithin: '1' }), false)
  assert.equal(presaleOk({}, { moveIn: '12' }), false)
  assert.equal(presaleOk({}, { moveIn: '24' }), true)
  assert.equal(presaleOk({}, { kinds: { public: true, private: false } }), false)
  assert.equal(presaleDetailCount({ ...EMPTY_PRESALE, minPrice: '1', maxPrice: '2', moveIn: '12' }), 2)
  assert.equal(moveInText('202806'), '2028.06')
  assert.equal(moveInText('2028'), null)
})

const listing = (p: Partial<ListingCard>) => ({ id: 'a', title: '래미안 101동', address: '경기도 김포시 고촌읍 신곡리 1', tradeType: 'SALE', price: 540_000_000, deposit: null, monthlyRent: null, areaM2: 84, lat: 37.6, lng: 126.7, createdAt: '2026-12-01T00:00:00Z', ...p }) as ListingCard

test('매물 조건 — 주소에 담고 되읽는다. 거래 방식을 바꾸면 금액을, 무엇을 바꾸든 쪽을 비운다', () => {
  const p = patchListingParams(new URLSearchParams('page=3&priceMax=500000000&q=자이'), { ...tradePatch('MONTHLY'), lawdCds: ['41570', '41110'], roomsMin: 2 })
  assert.equal(p.get('page'), null)
  assert.equal(p.get('priceMax'), null)
  const q = listingQueryFrom(p)
  assert.deepEqual([q.tradeType, q.lawdCds, q.roomsMin, q.q, q.priceMax, q.sort], ['MONTHLY', ['41570', '41110'], 2, '자이', null, 'RECENT'])
  assert.equal(listingDetailCount(q), 1)
  assert.equal(listingNarrowed(q), true)
  assert.equal(listingNarrowed(listingQueryFrom(new URLSearchParams('lawdCds=41570&sort=PRICE_ASC'))), false)
})

test('매물의 자리와 짧은 금액, 차례', () => {
  const places = listingPlaces([listing({}), listing({ id: 'b', tradeType: 'JEONSE', price: null, deposit: 300_000_000 }), listing({ id: 'c', price: null })])
  assert.deepEqual([places[0].sido, places[0].sgg, places[0].town], ['경기도', '김포시', '고촌읍 신곡리'])
  assert.deepEqual([...places].sort(LISTING_SORTS[1].compare).map((p) => p.id), ['b', 'a', 'c'])
  assert.equal(listingPriceShort(listing({})), '5.4억')
  assert.equal(listingPriceShort(listing({ price: 80_000_000 })), '8,000만')
  assert.equal(listingPriceShort(listing({ tradeType: 'JEONSE', deposit: 300_000_000 })), '전세 3억')
  assert.equal(listingPriceShort(listing({ tradeType: 'MONTHLY', deposit: 50_000_000, monthlyRent: 800_000 })), '월세 5000/80')
})
