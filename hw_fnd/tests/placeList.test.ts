import assert from 'node:assert/strict'
import { test } from 'node:test'
import { type MapPlace, cityFinder, cityOfPlaces, countCities, groupSpots, placeName, shortTitle } from '../src/utils/placeList.ts'

const CITIES = [
  { code: '41110', name: '수원시', sido: '경기도' },
  { code: '41480', name: '파주시', sido: '경기도' },
  { code: '36110', name: '세종시', sido: '세종특별자치시' },
  { code: '11140', name: '중구', sido: '서울특별시' },
  { code: '26110', name: '중구', sido: '부산광역시' },
]
const place = (id: string, sido: string | null, sgg: string | null, lng: number | null = null, lat: number | null = null): MapPlace => ({ id, title: id, sido, sgg, lat, lng, approx: false })

test('시군구 찾기 — 구가 나뉜 시는 시 하나, 세종은 시군구 없이, 같은 이름의 구는 시도로 가른다', () => {
  const find = cityFinder(CITIES)
  assert.equal(find('경기도', '수원시 장안구'), '41110')
  assert.equal(find('세종특별자치시', null), '36110')
  assert.equal(find('부산광역시', '중구'), '26110')
  assert.equal(find('경기도', '없는시'), null)
  assert.equal(find(null, '중구'), null)
})

test('물건의 시군구 — 이름이 먼저, 모르면 좌표, 둘 다 모르면 빠진다', () => {
  const at = () => '41480'
  const codes = cityOfPlaces([place('a', '경기도', '수원시', 1, 1), place('b', null, null, 1, 1), place('c', null, null)], CITIES, at)
  assert.deepEqual([...codes], [['a', '41110'], ['b', '41480']])
  assert.deepEqual([...countCities(codes.values())], [['41110', 1], ['41', 2], ['41480', 1]])
})

test('같은 자리 묶기 — 차례를 지키고 좌표가 없으면 뺀다', () => {
  const spots = [...groupSpots([place('a', null, null, 127, 37), place('b', null, null), place('c', null, null, 128, 37), place('d', null, null, 127, 37)]).values()]
  assert.deepEqual(spots.map((s) => s.items.map((i) => i.id)), [['a', 'd'], ['c']])
})

test('이름에서 시도·시군구 빼기', () => {
  assert.equal(shortTitle('경기도 의정부시 가능동 356-6 스마트시티', '의정부시'), '가능동 356-6 스마트시티')
  assert.equal(shortTitle('인천 남동구 만수동 1011-1', '남동구'), '만수동 1011-1')
  assert.equal(shortTitle('상주국민체육센터 내 구내매점', '상주시'), '상주국민체육센터 내 구내매점')
})

test('건물 이름과 호수를 앞에, 동네는 따로', () => {
  const name = (n: string, usage: string | null = null) => placeName(n, '파주시', usage)
  assert.deepEqual(name('경기도 파주시 문산읍 선유리 772-27외 2필지 온누리파크1단지 제102동 401호 다세대주택', '다세대주택'), { title: '온누리파크1단지 102동 401호', area: '문산읍 선유리' })
  assert.deepEqual(name('부전동 98-10 진효파크빌오피스텔 제6층 제607호'), { title: '진효파크빌오피스텔 607호', area: '부전동' })
  assert.deepEqual(name('주삼동 563-32, 골든게이트여수비즈밸리 915호 업무시설', '업무시설'), { title: '골든게이트여수비즈밸리 915호', area: '주삼동' })
  assert.deepEqual(name('죽전동 1492 효성헤링턴플레이스 제지층 제비202호'), { title: '효성헤링턴플레이스 비202호', area: '죽전동' })
  assert.deepEqual(name('성산동 5 마포농수산물시장 1층 마트매장'), { title: '마포농수산물시장 1층 마트매장', area: '성산동' })
  assert.deepEqual(name('방이동 89 올림픽선수기자촌아파트 제328동 제9층 제906호(지분 1/2)'), { title: '올림픽선수기자촌아파트 328동 906호(지분 1/2)', area: '방이동' })
  assert.deepEqual(name('연산동 100-1 엠타워 제7층 제702호'), { title: '엠타워 702호', area: '연산동' })
})

test('건물 이름이 없으면 지번까지 이름에 둔다', () => {
  const name = (n: string, usage: string | null = null) => placeName(n, null, usage)
  assert.deepEqual(name('북가좌동 290-24 203호 다세대주택', '다세대주택'), { title: '북가좌동 290-24 203호', area: null })
  assert.deepEqual(name('신평면 신당리 233-5'), { title: '신평면 신당리 233-5', area: null })
  assert.deepEqual(name('용암동 230-1, 230-2, 230-4'), { title: '용암동 230-1, 230-2, 230-4', area: null })
  assert.deepEqual(name('범천동 980-107  (토지 및 건물)'), { title: '범천동 980-107 (토지 및 건물)', area: null })
  assert.deepEqual(name('국채보상로 지하 470, 가열 89호 판매시설', '판매시설'), { title: '국채보상로 지하 470, 가열 89호 판매시설', area: null })
  assert.deepEqual(name('대치동 903-27 B102호 근린생활시설', '근린생활시설'), { title: '대치동 903-27 B102호', area: null })
  assert.deepEqual(name('부평동 12-3 B동 15-2호'), { title: '부평동 12-3 B동 15-2호', area: null })
  assert.deepEqual(name('삼거동 7 근린생활시설(임대 3)'), { title: '삼거동 7 근린생활시설(임대 3)', area: null })
  assert.deepEqual(name('석장동 산 105 수련시설'), { title: '석장동 산 105 수련시설', area: null })
  assert.deepEqual(name('퇴계로3 주차장'), { title: '퇴계로3 주차장', area: null })
})

test('시도·시군구를 몰라도 (내 목록) 앞의 지역을 뗀다', () => {
  const short = (n: string, usage: string | null) => placeName(n, null, usage).title
  assert.equal(short('서울특별시 강남구 대치동 903-27 B102호 근린생활시설', '근린생활시설'), '대치동 903-27 B102호')
  assert.equal(short('경기도 수원시 장안구 정자동 11-1 백설마을 제101동 제2층 제201호 아파트', '아파트'), '백설마을 101동 201호')
  assert.equal(short('인천 남동구 만수동 1011-1', '대지'), '만수동 1011-1')
  assert.equal(short('전북특별자치도 김제시 공덕면 공덕리 960', '전'), '공덕면 공덕리 960')
  assert.equal(short('세종특별자치시 조치원읍 신흥리 12', null), '조치원읍 신흥리 12')
  assert.equal(short('인천광역시 서구 청라동 96-2 B07호 근린생활시설', '근린생활시설'), '청라동 96-2 B07호')
  assert.equal(short('전남광주통합특별시 여수시 주삼동 563-32, 골든게이트여수비즈밸리 915호 업무시설', '업무시설'), '골든게이트여수비즈밸리 915호')
  assert.equal(short('서울지방항공청 국유재산 대부', null), '서울지방항공청 국유재산 대부')
  assert.equal(short('상주국민체육센터 내 구내매점', null), '상주국민체육센터 내 구내매점')
  assert.equal(short('부산도시철도 2호선 금련산역 임대시설물(18호)', null), '부산도시철도 2호선 금련산역 임대시설물(18호)')
})
