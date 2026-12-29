import assert from 'node:assert/strict'
import { test } from 'node:test'
import { outsideLinks } from '../src/utils/outsideLinks.ts'

const at = { lat: 37.4967, lng: 127.1069 }
const linkOf = (brand: string, place: Partial<Parameters<typeof outsideLinks>[0]>) => decodeURIComponent(outsideLinks({ query: '가락동 헬리오시티', address: null, ...at, ...place }).find((l) => l.brand === brand)!.href)
const daangn = (address: string | null) => linkOf('daangn', { address }).replace('https://realty.daangn.com/', '')

test('당근은 시도/시군구/동으로 연다', () => {
  assert.equal(daangn('서울특별시 송파구 가락동 913'), 'map/서울특별시/송파구/가락동')
  assert.equal(daangn('경기도 수원시 장안구 조원동 881'), 'map/경기도/수원시 장안구/조원동')
  assert.equal(daangn('경기도 양평군 양평읍 양근리 1'), 'map/경기도/양평군/양평읍')
  assert.equal(daangn('전라북도 전주시 완산구 효자동1가 1'), 'map/전북특별자치도/전주시 완산구/효자동1가')
  assert.equal(daangn('세종특별자치시 나성동 1'), 'map/세종특별자치시/나성동')
})

test('도로명 주소는 괄호 안의 동, 행정동은 법정동으로, 건물 동(101동)은 아니다', () => {
  assert.equal(daangn('서울특별시 송파구 송파대로 345 (가락동, 헬리오시티)'), 'map/서울특별시/송파구/가락동')
  assert.equal(daangn('서울특별시 송파구 가락1동 1'), 'map/서울특별시/송파구/가락동')
  assert.equal(daangn('서울특별시 송파구 송파대로 345 101동 1203호'), 'map/서울특별시/송파구')
})

test('지역을 모르면 당근 첫 화면', () => {
  assert.equal(daangn(null), '')
  assert.equal(daangn('파주메디컬클러스터 A1'), '')
})

test('직방·다방은 물건 종류의 지도를 좌표로 연다', () => {
  assert.equal(linkOf('zigbang', {}), 'https://www.zigbang.com/home/apt/map?latitude=37.496700&longitude=127.106900&zoom=4')
  assert.equal(linkOf('zigbang', { type: 'VILLA' }), 'https://www.zigbang.com/home/villa/map?latitude=37.496700&longitude=127.106900&zoom=4')
  assert.equal(linkOf('dabang', { type: 'OFFI' }), 'https://www.dabangapp.com/map/officetel?m_lat=37.496700&m_lng=127.106900&m_zoom=16')
  assert.equal(linkOf('dabang', { type: 'LAND' }), 'https://www.dabangapp.com/map/apt?m_lat=37.496700&m_lng=127.106900&m_zoom=16')
})
