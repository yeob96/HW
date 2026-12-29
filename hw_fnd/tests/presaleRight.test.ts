import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { PresalePayment } from '../src/api/platform.ts'
import { USUAL_PLAN, buildSchedule, nextPayment, paymentLabels, scheduleGap } from '../src/utils/presaleRight.ts'

const EOK = 100_000_000
const MAN = 10_000
const plan = { ...USUAL_PLAN, basePrice: 6 * EOK, optionPrice: 2000 * MAN, contractOn: '2025-03-31', moveInOn: '2027-12-01' }

test('일정 만들기 — 계약일과 입주 사이를 고르게, 합은 분양가 + 옵션비', () => {
  const rows = buildSchedule(plan)
  assert.deepEqual(rows.map((r) => [r.kind, r.dueOn, r.amount / MAN, r.loan / MAN]), [
    ['CONTRACT', '2025-03-31', 6000, 0],
    ['OPTION', '2025-03-31', 200, 0],
    ['MIDDLE', '2025-07-31', 6000, 6000],
    ['MIDDLE', '2025-11-30', 6000, 6000],
    ['MIDDLE', '2026-03-31', 6000, 6000],
    ['MIDDLE', '2026-07-31', 6000, 6000],
    ['MIDDLE', '2026-11-30', 6000, 6000],
    ['MIDDLE', '2027-03-31', 6000, 6000],
    ['BALANCE', '2027-12-01', 18000, 0],
    ['OPTION', '2027-12-01', 1800, 0],
  ])
  assert.equal(scheduleGap(rows, plan.basePrice, plan.optionPrice), 0)
  assert.deepEqual(paymentLabels(rows).slice(0, 4), ['계약금', '옵션비 1회', '중도금 1회', '중도금 2회'])
})

test('일정 만들기 — 나누어떨어지지 않아도 합이 맞고, 중도금이 없거나 일부만 대출일 수 있다', () => {
  const odd = buildSchedule({ ...plan, basePrice: 523_456_789, middleCount: 7, loanCount: 2 })
  assert.equal(scheduleGap(odd, 523_456_789, plan.optionPrice), 0)
  assert.equal(odd.filter((r) => r.loan > 0).length, 2)
  assert.deepEqual(buildSchedule({ ...plan, middlePct: 0, optionPrice: null }).map((r) => r.kind), ['CONTRACT', 'BALANCE'])
})

test('일정 만들기 — 분양가나 날짜를 모르거나 거꾸로면 비운다', () => {
  assert.deepEqual(buildSchedule({ ...plan, basePrice: null }), [])
  assert.deepEqual(buildSchedule({ ...plan, contractOn: '2028-01-01' }), [])
})

test('다음에 낼 돈 — 같은 날의 것은 합친다', () => {
  const row = (dueOn: string, amount: number, loan: number, paid: boolean) => ({ kind: 'MIDDLE', dueOn, amount, loan, paid }) as PresalePayment
  const rows = [row('2026-01-01', 5, 0, true), row('2027-05-01', 7, 7, false), row('2027-02-01', 3, 2, false), row('2027-02-01', 4, 0, false)]
  assert.deepEqual(nextPayment(rows, '2026-12-29'), { dueOn: '2027-02-01', amount: 7, loan: 2 })
  assert.equal(nextPayment(rows.slice(0, 1), '2026-12-29'), null)
})
