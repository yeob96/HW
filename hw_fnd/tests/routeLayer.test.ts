// 출퇴근 경로 그리기·문구 테스트 — npm test
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { Route, RouteLeg } from '../src/api/client.ts'
import {
  ROUTE_LEG_COLORS,
  describeLeg,
  formatDistance,
  formatMinutes,
  routeToGeoJSON,
  summarizeRoute,
} from '../src/components/routeLayer.ts'

const leg = (p: Partial<RouteLeg>): RouteLeg => ({
  type: 'WALK',
  minutes: 5,
  distanceM: 300,
  name: null,
  from: null,
  to: null,
  stops: null,
  path: [
    [127.0, 37.0],
    [127.01, 37.01],
  ],
  straight: true,
  ...p,
})

const transit: Route = {
  mode: 'TRANSIT',
  minutes: 73,
  distanceM: 51000,
  fare: 3050,
  transfers: 1,
  path: [],
  bbox: [127.0, 37.0, 127.1, 37.1],
  legs: [
    leg({}),
    leg({ type: 'BUS', minutes: 22, name: '3000, M6427', from: '구래역', to: '김포공항역', stops: 9, straight: false }),
    leg({ type: 'SUBWAY', minutes: 41, name: '수도권 9호선', from: '김포공항', to: '신논현', stops: 14, straight: false }),
    leg({ type: 'CAR', path: [[127.0, 37.0]] }),
  ],
  source: '대중교통 길찾기(국가교통DB 시간표)',
}

describe('경로 → GeoJSON', () => {
  it('구간마다 선 하나, 색은 종류별, 도보·직선은 점선', () => {
    const fc = routeToGeoJSON(transit)
    assert.equal(fc.features.length, 3, '점이 하나뿐인 구간은 그리지 않는다')
    assert.deepEqual(
      fc.features.map((f) => [f.properties?.type, f.properties?.color, f.properties?.dashed]),
      [
        ['WALK', ROUTE_LEG_COLORS.WALK, true],
        ['BUS', ROUTE_LEG_COLORS.BUS, false],
        ['SUBWAY', ROUTE_LEG_COLORS.SUBWAY, false],
      ],
    )
    assert.deepEqual(fc.features[1].geometry.coordinates, transit.legs[1].path)
  })
})

describe('문구', () => {
  it('시간', () => {
    assert.equal(formatMinutes(25), '25분')
    assert.equal(formatMinutes(60), '1시간')
    assert.equal(formatMinutes(232), '3시간 52분')
  })
  it('거리', () => {
    assert.equal(formatDistance(850), '850m')
    assert.equal(formatDistance(16545), '16.5km')
  })
  it('구간 한 줄', () => {
    assert.equal(describeLeg(transit.legs[1]), '버스 3000, M6427 · 구래역 → 김포공항역 · 9정거장 · 22분')
    assert.equal(describeLeg(transit.legs[2]), '지하철 수도권 9호선 · 김포공항 → 신논현 · 14개 역 · 41분')
    assert.equal(describeLeg(transit.legs[0]), '도보 · 300m · 5분')
  })
  it('경로 요약', () => {
    assert.equal(summarizeRoute(transit), '대중교통 1시간 13분 · 환승 1회 · 3,050원')
    assert.equal(
      summarizeRoute({ ...transit, mode: 'CAR', minutes: 36, distanceM: 16545, fare: 1000, transfers: null }),
      '자차 36분 · 16.5km · 통행료 1,000원',
    )
    assert.equal(summarizeRoute({ ...transit, transfers: 0, fare: null }), '대중교통 1시간 13분 · 환승 없음')
  })
})
