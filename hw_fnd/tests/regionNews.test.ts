import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { newsPlaces, newsSource, newsText } from '../src/utils/regionNews.ts'

/** 한 변이 1 인 칸 — 왼쪽 아래 (x, y) */
const cell = (sgg: string, x: number, y: number): GeoJSON.Feature => ({
  type: 'Feature',
  properties: { sgg },
  geometry: { type: 'Polygon', coordinates: [[[x, y], [x + 1, y], [x + 1, y + 1], [x, y + 1], [x, y]]] },
})
const GG = '경기도'
const REGIONS = [
  { code: '1', sido: GG, name: '하남시' },
  { code: '2', sido: GG, name: '성남시 수정구' },
  { code: '3', sido: GG, name: '성남시 중원구' },
  { code: '4', sido: '서울특별시', name: '강동구' },
  { code: '5', sido: GG, name: '광주시' },
]

test('붙어 있는 지역 — 많이 맞닿은 순, 구가 나뉜 시는 하나로', () => {
  // 하남 두 칸(0,0)(1,0) 위에 성남 두 구, 왼쪽에 강동, 광주는 떨어져 있다
  const areas = [cell('1', 0, 0), cell('1', 1, 0), cell('2', 0, 1), cell('3', 1, 1), cell('4', -1, 0), cell('5', 9, 9)]
  assert.deepEqual(newsPlaces(REGIONS[0], REGIONS, areas).map((p) => p.label), ['하남시', '성남시', '강동구'])
  assert.deepEqual(newsPlaces(REGIONS[1], REGIONS, areas)[0], { code: '2', label: '성남시' })
  // 같은 시의 다른 구는 붙어 있는 지역이 아니다
  assert.ok(!newsPlaces(REGIONS[1], REGIONS, areas).slice(1).some((p) => p.label === '성남시'))
  assert.equal(newsPlaces(REGIONS[0], REGIONS, areas, 1).length, 2)
  assert.deepEqual(newsPlaces(REGIONS[0], REGIONS, []), [{ code: '1', label: '하남시' }])
})

test('실제 지도 — 하남시 옆은 광주·강동·송파·남양주·성남·구리', () => {
  const geo = JSON.parse(readFileSync(new URL('../public/geo/korea-emd-areas.geojson', import.meta.url), 'utf8')) as GeoJSON.FeatureCollection
  const regions = new Map<string, { code: string; sido: string; name: string }>()
  for (const f of geo.features) {
    const p = f.properties as { sgg: string; sggnm: string; sido: string }
    regions.set(p.sgg, { code: p.sgg, name: p.sggnm, sido: p.sido })
  }
  const hanam = [...regions.values()].find((r) => r.name === '하남시')!
  const labels = newsPlaces(hanam, [...regions.values()], geo.features, 8).map((p) => p.label)
  assert.equal(labels[0], '하남시')
  for (const near of ['광주시', '강동구', '송파구', '남양주시', '구리시']) assert.ok(labels.includes(near), `${near} 없음: ${labels}`)
  assert.ok(labels.some((l) => l.startsWith('성남시')))
})

test('기사 제목 — 굵은 곳만 나누고 나머지 태그는 글자 그대로', () => {
  assert.deepEqual(newsText('<b>하남시</b>, &quot;교통&quot; &#39;계획&#39; &amp; &hellip;'), [
    { text: '하남시', bold: true },
    { text: ', "교통" \'계획\' & &hellip;', bold: false },
  ])
  assert.deepEqual(newsText('<img src=x onerror=alert(1)>'), [{ text: '<img src=x onerror=alert(1)>', bold: false }])
})

test('기사를 낸 곳', () => {
  assert.equal(newsSource('https://www.example.com/a?b=1'), 'example.com')
  assert.equal(newsSource('이상한 주소'), '')
})
