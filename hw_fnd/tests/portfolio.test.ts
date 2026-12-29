import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { AssetItem, AssetProperty, PresaleItem } from '../src/api/platform.ts'
import { addMonths, contractAdvice, contractState, dday } from '../src/utils/contractDates.ts'
import { monthlyLines, portfolio, sortAssets, upcomingContracts } from '../src/utils/portfolio.ts'

const EOK = 100_000_000
const MAN = 10_000
const TODAY = '2026-12-28'

const item = (id: string, p: Partial<AssetProperty>, i: Partial<AssetItem> = {}): AssetItem =>
  ({
    property: { id, name: id, residence: false, tenure: 'OWN', propertyType: 'APT', loanBalance: null, loanPayment: null, deposit: null, monthlyRent: null, maintenanceFee: null, acquiredPrice: null, contractFrom: null, contractTo: null, ...p },
    value: null, valueBasis: 'NONE', gain: null, gainPct: null, liability: 0, equity: null, monthlyInterest: 0, monthlyLoan: 0, monthlyCost: 0, ...i,
  }) as unknown as AssetItem

test('달 더하기 — 없는 날은 그 달의 마지막 날', () => {
  assert.equal(addMonths('2027-08-31', -6), '2027-02-28')
  assert.equal(addMonths('2028-08-31', -6), '2028-02-29')
  assert.equal(addMonths('2027-01-15', -2), '2026-11-15')
  assert.equal(addMonths('2025-03-01', 24), '2027-03-01')
})

const state = (contractTo: string, more: object = {}) => contractState({ propertyType: 'APT', contractFrom: null, contractTo, ...more }, TODAY)!

test('계약의 지금 — 갱신 요구는 만기 6개월 전부터 2개월 전까지, 양 끝 날을 넣는다', () => {
  assert.equal(state('2027-06-29').phase, 'calm')
  assert.equal(state('2027-06-28').phase, 'renew')
  assert.equal(state('2027-02-28').phase, 'renew')
  assert.equal(state('2027-02-27').phase, 'last')
  assert.equal(state(TODAY).phase, 'last')
  assert.equal(state('2026-12-27').phase, 'over')
  assert.equal(contractState({ propertyType: 'APT', contractTo: null }, TODAY), null)
})

test('주택이 아니면 갱신 요구 기간을 말하지 않는다', () => {
  const s = state('2027-04-28', { propertyType: 'STORE' })
  assert.deepEqual([s.phase, s.renewFrom, s.renewTo], ['calm', null, null])
  assert.ok(!contractAdvice(s, true).includes('갱신'))
  assert.equal(state('2027-01-28', { propertyType: 'STORE' }).phase, 'last')
})

test('지나온 만큼 — 시작일을 모르면 없고, 0과 1 사이', () => {
  assert.equal(state('2027-12-28').progress, null)
  assert.equal(state('2027-12-28', { contractFrom: '2025-12-28' }).progress, 0.5)
  assert.equal(state('2026-12-01', { contractFrom: '2024-12-01' }).progress, 1)
  assert.equal(state('2029-01-01', { contractFrom: '2027-01-01' }).progress, 0)
  assert.deepEqual([dday(3), dday(0), dday(-2)], ['D-3', '오늘', '2일 지남'])
})

const HOME = item('home', { tenure: 'JEONSE', residence: true, deposit: 5 * EOK, loanBalance: 2 * EOK, maintenanceFee: 20 * MAN, contractTo: '2027-03-01' }, { value: 8 * EOK, monthlyInterest: 60 * MAN, monthlyLoan: 60 * MAN, monthlyCost: 80 * MAN })
const LET = item('let', { deposit: 1 * EOK, monthlyRent: 90 * MAN, loanBalance: 1 * EOK, loanPayment: 50 * MAN, acquiredPrice: 4 * EOK, contractTo: '2027-01-10' }, { value: 5 * EOK, gain: 1 * EOK, gainPct: 25, monthlyLoan: 50 * MAN, monthlyCost: -40 * MAN })
const LAND = item('land', { propertyType: 'LAND', acquiredPrice: 1 * EOK }, {})

test('모아보기 — 빌려 사는 집은 그 집의 시세가 아니라 맡겨 둔 보증금이 자산, 받아 둔 보증금은 빚', () => {
  const all = portfolio([HOME, LET, LAND])
  assert.deepEqual([all.value, all.loan, all.held], [10 * EOK, 3 * EOK, 1 * EOK])
  // 시세를 모르는 토지는 오른 폭에서 뺀다
  assert.deepEqual([all.gain, all.gainPct], [1 * EOK, 25])
  assert.deepEqual(all.monthly.map((l) => [l.label, l.amount / MAN]), [['대출', 110], ['관리비', 20], ['받는 월세', -90]])
  assert.equal(all.monthlyNet, 40 * MAN)
  assert.deepEqual([portfolio([LAND]).gain, portfolio([]).monthlyNet], [null, 0])
})

test('모아보기 — 분양권은 시세에서 안 낸 대금을 뺀 값, 빚은 나간 대출과 쌓인 이자', () => {
  const right = { value: 2 * EOK, liability: 1 * EOK, cost: 6 * EOK, gain: 1 * EOK, monthlyCost: 30 * MAN } as unknown as PresaleItem
  const unknown = { value: null, liability: 0, cost: 5 * EOK, gain: null, monthlyCost: 0 } as unknown as PresaleItem
  const all = portfolio([LET], [right, unknown])
  assert.deepEqual([all.value, all.loan, all.gain, all.gainPct], [7 * EOK, 2 * EOK, 2 * EOK, 20])
  assert.deepEqual(all.monthly.map((l) => [l.label, l.amount / MAN]), [['대출', 80], ['받는 월세', -90]])
})

test('한 채의 한 달 — 셈이 서버의 합과 같다', () => {
  for (const i of [HOME, LET, LAND]) assert.equal(monthlyLines(i).reduce((a, l) => a + l.amount, 0), i.monthlyCost)
})

test('다가오는 만기와 정렬 — 모르는 값은 뒤로', () => {
  assert.deepEqual(upcomingContracts([HOME, LET, LAND], TODAY).map((x) => x.item.property.id), ['let', 'home'])
  assert.deepEqual(upcomingContracts([HOME, LET], TODAY, 30).map((x) => x.item.property.id), ['let'])
  const ids = (s: Parameters<typeof sortAssets>[1]) => sortAssets([LAND, HOME, LET], s).map((i) => i.property.id)
  assert.deepEqual(ids('due'), ['let', 'home', 'land'])
  assert.deepEqual(ids('gain'), ['let', 'land', 'home'])
  assert.deepEqual(ids('monthly'), ['home', 'land', 'let'])
})
