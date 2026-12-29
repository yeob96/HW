// 다니는 곳까지 가는 길 문구·주소 테스트 — npm test
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { Route, RouteLeg } from '../src/api/client.ts'
import { ROUTE_LEG_COLORS, commuteFacts, commuteSteps, compareRoutes, directionLinks, formatDistance, formatMinutes, lineName } from '../src/utils/commute.ts'

const leg = (p: Partial<RouteLeg>): RouteLeg => ({ type: 'WALK', minutes: 5, distanceM: 300, name: null, from: null, to: null, stops: null, path: [], straight: true, ...p })

const transit: Route = {
  mode: 'TRANSIT',
  minutes: 53,
  distanceM: 18721,
  fare: null,
  transfers: 2,
  path: [],
  bbox: null,
  legs: [
    leg({ minutes: 12, distanceM: 804 }),
    leg({ type: 'SUBWAY', minutes: 1, name: '서울8호선', from: '송파', to: '석촌', stops: 1, color: '#d11d70' }),
    leg({ minutes: 2, distanceM: 102 }),
    leg({ type: 'SUBWAY', minutes: 15, name: '수도권 9호선', from: '석촌', to: '고속터미널', stops: 5 }),
    leg({ type: 'BUS', minutes: 13, name: '9007', from: '호남고속.신세계', to: '서울시청', stops: 4 }),
    leg({ minutes: 7, distanceM: 486 }),
  ],
  source: '',
}

describe('대중교통 단계', () => {
  it('걷기 → 타기 → 갈아타기 → 타기 → 다니는 곳까지 걷기', () => {
    const steps = commuteSteps(transit)
    assert.deepEqual(
      steps.map((s) => s.kind),
      ['walk', 'ride', 'transfer', 'ride', 'transfer', 'ride', 'walk'],
    )
    assert.deepEqual(steps[0], { kind: 'walk', minutes: 12, distanceM: 804, to: '송파' })
    assert.deepEqual(steps[1], { kind: 'ride', type: 'SUBWAY', line: '8호선', color: '#d11d70', from: '송파', to: '석촌', stops: '1개 역', minutes: 1 })
    assert.deepEqual(steps[2], { kind: 'transfer', minutes: 2, at: '석촌', next: '9호선' })
    assert.deepEqual(steps[4], { kind: 'transfer', minutes: 0, at: '고속터미널', next: '9007' }, '걷지 않고 갈아타는 곳도 빠뜨리지 않는다')
    assert.deepEqual(steps[6], { kind: 'walk', minutes: 7, distanceM: 486, to: null })
  })
  it('노선 색을 모르면 종류별 색, 버스는 정거장', () => {
    const steps = commuteSteps(transit)
    const bus = steps[5]
    assert.equal(bus.kind === 'ride' && bus.color, ROUTE_LEG_COLORS.BUS)
    assert.equal(bus.kind === 'ride' && bus.stops, '4정거장')
  })
  it('걸어서만 가는 길', () => {
    assert.deepEqual(commuteSteps({ legs: [leg({ minutes: 9, distanceM: 600 })] }), [{ kind: 'walk', minutes: 9, distanceM: 600, to: null }])
  })
})

describe('문구', () => {
  it('시간·거리', () => {
    assert.equal(formatMinutes(25), '25분')
    assert.equal(formatMinutes(60), '1시간')
    assert.equal(formatMinutes(232), '3시간 52분')
    assert.equal(formatDistance(850), '850m')
    assert.equal(formatDistance(16545), '16.5km')
  })
  it('현거주지와 견주기', () => {
    const at = (minutes: number, distanceM: number) => ({ minutes, distanceM })
    assert.equal(compareRoutes(at(10, 2900), at(25, 8100)), '15분 빠르고 5.2km 가까워요')
    assert.equal(compareRoutes(at(80, 2900), at(10, 8100)), '1시간 10분 느리고 5.2km 가까워요')
    assert.equal(compareRoutes(at(10, 2900), at(12, 2930)), '2분 빨라요')
    assert.equal(compareRoutes(at(10, 3500), at(10, 2900)), '600m 멀어요')
    assert.equal(compareRoutes(at(10, 2900), at(10, 2910)), '현거주지와 비슷해요')
  })
  it('노선 이름 — 서울·수도권은 뗀다', () => {
    assert.equal(lineName({ type: 'SUBWAY', name: '서울8호선' }), '8호선')
    assert.equal(lineName({ type: 'SUBWAY', name: '수도권 2호선' }), '2호선')
    assert.equal(lineName({ type: 'SUBWAY', name: '신분당선' }), '신분당선')
    assert.equal(lineName({ type: 'SUBWAY', name: '부산1호선' }), '부산1호선')
    assert.equal(lineName({ type: 'BUS', name: null }), '버스')
  })
  it('짧은 설명', () => {
    assert.equal(commuteFacts(transit), '환승 2회 · 걷기 21분')
    assert.equal(commuteFacts({ ...transit, transfers: 0, legs: [transit.legs[1]] }), '환승 없음')
    assert.equal(commuteFacts({ ...transit, distanceM: 600, legs: [leg({})] }), '걸어서 600m')
    assert.equal(commuteFacts({ ...transit, mode: 'CAR', distanceM: 16545, fare: 1000, transfers: null }), '16.5km · 통행료 1,000원')
    assert.equal(commuteFacts({ ...transit, mode: 'CAR', distanceM: 16545, fare: 0, transfers: null }), '16.5km')
  })
})

describe('네이버·카카오 길찾기 주소', () => {
  const from = { name: '래미안 1단지, 상가/주택', lat: 37.4966, lng: 127.1067 }
  const to = { name: '서울시청', lat: 37.5657, lng: 126.9769 }
  it('카카오 — 이름,위도,경도. 이름의 쉼표·빗금은 뺀다', () => {
    const { kakao } = directionLinks(from, to, 'TRANSIT')
    assert.equal(decodeURIComponent(kakao), 'https://map.kakao.com/link/by/traffic/래미안 1단지  상가 주택,37.4966,127.1067/서울시청,37.5657,126.9769')
    assert.match(directionLinks(from, to, 'CAR').kakao, /\/link\/by\/car\//)
  })
  it('네이버 — 웹 메르카토르 좌표', () => {
    const { naver } = directionLinks(from, to, 'TRANSIT')
    assert.match(naver, /\/directions\/14149453\.1,4508554\.\d,.*\/14135003\.9,4518254\.\d,.*,,\/-\/transit$/)
    assert.match(directionLinks(from, to, 'CAR').naver, /\/-\/car$/)
  })
})
