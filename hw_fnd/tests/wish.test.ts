import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { HomePick, Wish } from '../src/api/home.ts'
import { EMPTY_WISH, budgetOf, commuteText, minutesText, moneyText, pickPrice, pickReasons, regionText, shortWon, sizeText, tradesText, typesText, widenings } from '../src/utils/wish.ts'

const EOK = 100_000_000
const wish = (patch: Partial<Wish>): Wish => ({ ...EMPTY_WISH, ...patch })
const pick = (patch: Partial<HomePick>): HomePick => ({ listing: null, complex: null, trade: 'SALE', price: 10 * EOK, monthlyRent: null, area: 84.9, rooms: null, buildYear: 2004, needed: 10.4 * EOK, commuteMinutes: null, score: 50, ...patch })
const names: Record<string, string> = { '11710': '서울특별시 송파구', '41135': '경기도 성남시 분당구' }

test('예산 — 가진 돈을 안 적었으면 모른다, 빌릴 돈은 더한다', () => {
  assert.equal(budgetOf(wish({ loan: EOK })), null)
  assert.equal(budgetOf(wish({ cash: 0 })), 0)
  assert.equal(budgetOf(wish({ cash: 2 * EOK, loan: EOK })), 3 * EOK)
})

test('짧은 금액', () => {
  assert.equal(shortWon(80_000_000), '8,000만')
  assert.equal(shortWon(3.5 * EOK), '3.5억')
  assert.equal(shortWon(15 * EOK), '15억')
})

test('조건을 글로 — 안 골랐거나 다 골랐으면 모두로', () => {
  assert.equal(regionText(['11710'], (c) => names[c]), '송파구')
  assert.equal(regionText(['41135', '11710'], (c) => names[c]), '성남시 분당구 외 1곳')
  assert.equal(typesText([]), '모든 형태')
  assert.equal(tradesText(['SALE', 'JEONSE', 'MONTHLY']), '매매·전세·월세')
  assert.equal(tradesText(['JEONSE']), '전세')
  assert.equal(sizeText(wish({ areaMax: 60, buildYearMin: 2016 })), '60㎡까지 · 2016년부터 지은 집')
  assert.equal(sizeText(wish({})), '크기·연식 상관없음')
})

test('월세 한도는 월세를 볼 때만 적는다', () => {
  assert.equal(moneyText(wish({ cash: EOK, monthlyMax: 800_000, trades: ['MONTHLY'] })), '1억까지 · 월세 80만까지')
  assert.equal(moneyText(wish({ cash: EOK, monthlyMax: 800_000, trades: ['SALE'] })), '1억까지')
  assert.equal(moneyText(wish({})), '예산 상관없음')
})

test('출퇴근 — 다니는 곳이 없으면 시간 조건도 뜻이 없다', () => {
  assert.equal(commuteText(wish({ commuteMax: 45 }), null), '다니는 곳 안 정함')
  assert.equal(commuteText(wish({ commuteMax: 45 }), '서울시청'), '서울시청까지 대중교통 45분')
  assert.equal(minutesText(59), '59분')
  assert.equal(minutesText(60), '1시간')
  assert.equal(minutesText(95), '1시간 35분')
})

test('넓히기 — 멀어서 빠진 곳이 있으면 출퇴근부터, 네 가지까지', () => {
  const w = wish({ cash: 5 * EOK, commuteMax: 45, areaMin: 60, buildYearMin: 2016, trades: ['SALE'], types: ['APT'] })
  const all = widenings(w, { listings: 0, complexes: 10, matched: 0, tooFar: 4 })
  assert.equal(all.length, 4)
  assert.deepEqual(all[0], { label: '이동 시간 60분까지', patch: { commuteMax: 60 } })
  assert.deepEqual(all[1], { label: '예산 5,000만 올리기', patch: { loan: 50_000_000 } })
  assert.deepEqual(widenings(wish({}), null), [])
})

test('넓히기 — 두 시간이 넘으면 시간을 안 본다', () => {
  assert.deepEqual(widenings(wish({ commuteMax: 120 }), null)[0].patch, { commuteMax: null })
})

test('추천 가격과 까닭', () => {
  assert.equal(pickPrice(pick({})), '매매 10억원')
  assert.equal(pickPrice(pick({ trade: 'MONTHLY', price: EOK, monthlyRent: 800_000 })), '월세 1억원 / 80만원')
  const why = pickReasons(wish({ cash: 12 * EOK, commuteMax: 60 }), pick({ commuteMinutes: 45 }))
  assert.deepEqual(
    why.map((r) => [r.key, !!r.good]),
    [
      ['money', true],
      ['commute', true],
      ['area', false],
      ['year', false],
    ],
  )
  assert.equal(why[0].text, '예산 안 · 1.6억 남아요')
  // 예산을 안 적었으면 돈 이야기는 하지 않는다
  assert.equal(pickReasons(wish({}), pick({}))[0].key, 'area')
})
