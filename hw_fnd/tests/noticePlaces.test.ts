import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { NoticePoint, Presale, RentalComplex, RentalNotice } from '../src/api/client.ts'
import {
  compareDeadline,
  complexOf,
  fullSido,
  noticeIdOf,
  noticeTitle,
  periodText,
  presalePlaces,
  regionOf,
  rentText,
  rentalPlaces,
  rentalWhere,
  salePriceShort,
  salePriceText,
  stageText,
  townOf,
} from '../src/utils/noticePlaces.ts'

const complex = (name: string | null, address: string | null, deposit: number | null = null): RentalComplex => ({ name, address, deposit, houseType: null, households: null, heating: null, monthlyRent: null, contractPay: null, middlePay: null, balance: null })
const rental = (id: string, region: string | null, address: string | null, complexes: RentalComplex[], name = '충주시 국민임대주택 예비입주자 모집공고') => ({ id, name, region, address, complexes }) as RentalNotice
const presale = (no: string, area: string, address: string | null) => ({ houseManageNo: no, pblancNo: no, houseName: `단지 ${no}`, area, address }) as Presale
const point = (id: string, label: string, lng = 127, lat = 37): NoticePoint => ({ id, label, lng, lat, approx: false })

test('시도 이름 — 짧든 길든 지도의 이름으로, 시도로 시작하지 않는 말은 아니다', () => {
  assert.equal(fullSido('경기'), '경기도')
  assert.equal(fullSido('광주'), '전남광주통합특별시')
  assert.equal(fullSido('전라남도'), '전남광주통합특별시')
  assert.equal(fullSido('광주연구개발특구'), null)
  assert.equal(fullSido(null), null)
})

test('주소에서 시도·시군구 — 구가 나뉜 시, 세종, 시도가 없는 주소', () => {
  assert.deepEqual(regionOf('경기도 수원시 권선구 당수로 178'), { sido: '경기도', sgg: '수원시 권선구' })
  assert.deepEqual(regionOf('인천광역시 중구 신흥동3가 7-79번지 일원'), { sido: '인천광역시', sgg: '중구' })
  assert.deepEqual(regionOf('세종특별자치시 산울동 1'), { sido: '세종특별자치시', sgg: null })
  assert.deepEqual(regionOf('파주메디컬클러스터 도시개발구역 A2', '경기'), { sido: '경기도', sgg: null })
  assert.deepEqual(regionOf('김포 풍무역세권 C5블록 (경기도 김포시 사우동 527-1 일원)', '경기'), { sido: '경기도', sgg: '김포시' })
  assert.deepEqual(regionOf(null, '경상남도'), { sido: '경상남도', sgg: null })
  assert.deepEqual(regionOf(null, '경상남도 외 15곳'), { sido: null, sgg: null })
})

test('공고 이름 줄이기 — 어디의 무엇인지만', () => {
  const cases: [string, string][] = [
    ['[충북지역본부]청년 매입임대주택 예비입주자 모집 공고(261215)', '청년 매입임대주택'],
    ['수원당수 A-5블록 신혼희망타운 행복주택 예비입주자 모집공고', '수원당수 A-5블록 신혼희망타운 행복주택'],
    ['영암남풍 고령자복지주택(영구임대) 소득기준완화 예비입주자 모집', '영암남풍 고령자복지주택(영구임대)'],
    ['2026년 영주시 일반 매입임대주택 입주자 및 예비입주자 모집 공고', '영주시 일반 매입임대주택'],
    ['울산광역시 국민임대주택 예비입주자 정례모집 공고(2025.09.15.)', '울산광역시 국민임대주택'],
    ['2026 다자녀 전세임대 입주자 수시모집 공고', '다자녀 전세임대'],
    ['[정정공고]대전대동2 1BL 공공분양 추가 입주자모집공고[선착순 동호지정/계약금 정액제(천만원)]', '대전대동2 1BL 공공분양'],
    ['의정부우정 A-1블록 공공분양주택 잔여세대 추가입주자모집공고(순번추첨 동호지정)', '의정부우정 A-1블록 공공분양주택'],
    ['화성동탄2 C-27블록 오피스텔 분양광고', '화성동탄2 C-27블록 오피스텔'],
    // 모집공고가 아닌 이름은 그대로
    ['서면 지원 더뷰 드림아파트(공공지원민간임대)', '서면 지원 더뷰 드림아파트(공공지원민간임대)'],
    ['시흥 은계 에피트(조합원 취소분)(2회차)', '시흥 은계 에피트(조합원 취소분)(2회차)'],
    ['모집공고', '모집공고'],
  ]
  for (const [name, want] of cases) assert.equal(noticeTitle(name), want)
})

test('임대 공고 — 단지마다 한 자리, 되풀이되는 단지는 싼 것 하나, 첫 자리의 id 는 공고 id', () => {
  const n = rental('MH1', '충청북도', '충청북도 충주시 창현로 1 외 1곳', [complex(null, null), complex('가', '충청북도 충주시 창현로 1', 300), complex('나', '충청북도 제천시 의병대로 2', 500), complex('가', '충청북도 충주시 창현로 1', 200)])
  const places = rentalPlaces([n], [point('MH1', '가', 127.1), point('MH1', '가', 127.1)])
  assert.deepEqual(places.map((p) => [p.id, p.title, p.sgg, p.lng, p.complex?.deposit, p.where]), [
    ['MH1', '가', '충주시', 127.1, 200, null],
    ['MH1~2', '나', '제천시', null, 500, null],
  ])
  assert.equal(noticeIdOf('MH1~2'), 'MH1')
  assert.equal(complexOf(n, 'MH1~2')?.name, '나')
  assert.equal(complexOf(n, 'MH1')?.name, '가')
})

test('임대 공고 — 주소가 없으면 시도 전체의 하나, 여러 시도를 걸치면 시도도 비운다', () => {
  const [a, b, c] = rentalPlaces([rental('A', '경상남도', null, [complex(null, null)]), rental('B', '경기도 외 15곳', null, []), rental('C', '경기', '경기도 의왕시 백운밸리 A1BL', [])], [])
  assert.deepEqual([a.title, a.sido, a.sgg, a.where], ['충주시 국민임대주택', '경상남도', null, '경상남도 전체'])
  assert.deepEqual([b.sido, b.where], [null, '경기도 외 15곳'])
  assert.deepEqual([c.sido, c.sgg, c.where], ['경기도', '의왕시', null])
})

test('분양 공고 — 관심과 같은 id, LH 는 단지마다', () => {
  const places = presalePlaces([presale('1', '서울', '서울특별시 관악구 신림동 505-1'), presale('LH2', '경기', null), presale('LH3', '경북', null)], [point('1', '단지 1'), point('LH2', '1단지'), point('LH2', '2단지', 128)])
  assert.deepEqual(places.map((p) => [p.id, p.title, p.sido, p.sgg, p.lng, p.where]), [
    ['1:1', '단지 1', '서울특별시', '관악구', 127, null],
    ['LH2:LH2', '1단지', '경기도', null, 127, null],
    ['LH2:LH2~1', '2단지', '경기도', null, 128, null],
    ['LH3:LH3', '단지 LH3', '경상북도', null, null, '경상북도 전체'],
  ])
})

test('동네 이름', () => {
  assert.equal(townOf('경기도 의왕시 삼동 192-244번지 일원', '의왕시'), '삼동')
  assert.equal(townOf('경기도 평택시 고덕면 여염리 1', '평택시'), '고덕면 여염리')
  assert.equal(townOf('인천광역시 중구 신흥동3가 7-79', '중구'), '신흥동3가')
  assert.equal(townOf('경기도 의왕시 백운밸리 도시개발사업 A1BL', '의왕시'), '백운밸리')
  assert.equal(townOf('경기도 하남시 A1블록', '하남시'), null)
  assert.equal(townOf('김포 풍무역세권 C5블록 (경기도 김포시 사우동 527-1 일원)', '김포시'), '사우동')
  assert.equal(townOf(null, null), null)
})

test('접수 — 글과 차례', () => {
  const today = '2026-12-24'
  assert.deepEqual(stageText('2026-12-29', '2026-12-30', today), { stage: 'upcoming', text: '접수 D-5', soon: false })
  assert.deepEqual(stageText('2026-12-21', '2026-12-26', today), { stage: 'open', text: '마감 D-2', soon: true })
  assert.deepEqual(stageText('2026-12-24', '2026-12-24', today), { stage: 'open', text: '오늘 마감', soon: true })
  assert.equal(stageText(null, '2027-01-05', today).text, '마감 D-12')
  assert.equal(stageText(null, null, today).text, '일정 미정')
  assert.equal(stageText('2026-12-01', '2026-12-02', today).stage, 'closed')
  const list = [['2026-12-01', '2026-12-02'], ['2026-12-30', '2027-01-02'], [null, null], ['2026-12-10', '2026-12-31'], ['2026-12-20', '2026-12-25'], ['2026-12-01', '2026-12-20']].map(([start, end]) => ({ start, end }))
  assert.deepEqual(list.sort((a, b) => compareDeadline(a, b, today)).map((x) => x.end), ['2026-12-25', '2026-12-31', '2027-01-02', null, '2026-12-20', '2026-12-02'])
  assert.equal(periodText('2026-12-29', '2026-12-30'), '12.29 ~ 12.30')
  assert.equal(periodText('2026-12-29', '2027-01-02'), '2026.12.29 ~ 2027.01.02')
  assert.equal(periodText('2026-12-29', '2026-12-29'), '12.29')
  assert.equal(periodText(null, '2027-01-05'), '~ 01.05')
})

test('금액', () => {
  assert.equal(rentText({ deposit: 9_330_000, monthlyRent: 82_630 }), '보증금 933만 · 월 8만')
  assert.equal(rentText({ deposit: 100_000_000, monthlyRent: null }), '보증금 1억')
  assert.equal(rentText({ deposit: null, monthlyRent: null }), null)
  const range = { priceMin: 43_390, priceMax: 75_840, areaMin: null, areaMax: null }
  assert.equal(salePriceText(range), '4억 3,390만 ~ 7억 5,840만원')
  assert.equal(salePriceShort(range), '4.3~7.6억')
  assert.equal(salePriceShort({ ...range, priceMin: 75_840 }), '7.6억')
  assert.equal(salePriceText(null), null)
})

test('주소 없는 임대 공고 — 이름에 시군구가 적혀 있으면 그곳, 아니면 시도 전체', () => {
  const named = rental('a', '경기도', null, [], '장애인 자립특화형 주택 여기가 입주자 모집공고(경기도 김포시)')
  const [p] = rentalPlaces([named], [])
  assert.deepEqual([p.sido, p.sgg, p.where, p.title], ['경기도', '김포시', '경기도 김포시', '장애인 자립특화형 주택 여기가'])
  assert.equal(rentalWhere(rental('b', '경상남도', null, [])), '경상남도 전체')
  assert.equal(rentalWhere(rental('c', '경상남도 외 15곳', null, [])), '경상남도 외 15곳')
})
