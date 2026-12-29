import type { PresaleType } from '../api/client'
import type { PresaleItem, PresalePayment, PresalePaymentInput } from '../api/platform'
import { addMonths } from './contractDates.ts'

/** 가진 분양권 — 대금을 내는 일정 만들기와 읽기 */

/** 주택형의 이름 — '084.8934A' → '84A' */
export const typeName = (t: Pick<PresaleType, 'area' | 'type'>): string => `${Math.floor(t.area)}${t.type.replace(/[\d.\s]/g, '')}`

export interface SchedulePlan {
  basePrice: number | null
  optionPrice: number | null
  contractOn: string | null
  moveInOn: string | null
  /** 계약금 · 중도금 전체의 비율(%). 나머지가 잔금 */
  contractPct: number
  middlePct: number
  middleCount: number
  /** 중도금 가운데 앞에서부터 몇 번을 대출로 내는지 */
  loanCount: number
}

/** 가장 흔한 꼴 — 계약금 10%, 중도금 60% 를 여섯 번(모두 대출), 잔금 30% */
export const USUAL_PLAN = { contractPct: 10, middlePct: 60, middleCount: 6, loanCount: 6 }
/** 옵션비는 보통 계약할 때 이만큼, 나머지는 입주할 때 */
const OPTION_FIRST = 0.1

const monthsBetween = (from: string, to: string): number => {
  const [y1, m1] = from.split('-').map(Number)
  const [y2, m2] = to.split('-').map(Number)
  return (y2 - y1) * 12 + (m2 - m1)
}

/** 계약일과 입주 예정일 사이를 고르게 나눈 일정. 분양가나 날짜를 모르거나 거꾸로면 빈 목록 */
export function buildSchedule(p: SchedulePlan): PresalePaymentInput[] {
  const { basePrice: base, contractOn, moveInOn } = p
  if (!base || !contractOn || !moveInOn || contractOn >= moveInOn) return []
  const option = p.optionPrice ?? 0
  const count = p.middlePct > 0 ? Math.max(0, Math.round(p.middleCount)) : 0
  const step = Math.max(1, Math.floor(monthsBetween(contractOn, moveInOn) / (count + 1)))
  const contract = Math.round((base * p.contractPct) / 100)
  const middle = count > 0 ? Math.round((base * p.middlePct) / 100 / count) : 0
  const optionFirst = Math.round(option * OPTION_FIRST)
  const rows: PresalePaymentInput[] = [
    { kind: 'CONTRACT', dueOn: contractOn, amount: contract, loan: 0 },
    { kind: 'OPTION', dueOn: contractOn, amount: optionFirst, loan: 0 },
    ...Array.from({ length: count }, (_, i): PresalePaymentInput => ({ kind: 'MIDDLE', dueOn: addMonths(contractOn, step * (i + 1)), amount: middle, loan: i < p.loanCount ? middle : 0 })),
    { kind: 'BALANCE', dueOn: moveInOn, amount: base - contract - middle * count, loan: 0 },
    { kind: 'OPTION', dueOn: moveInOn, amount: option - optionFirst, loan: 0 },
  ]
  return rows.filter((r) => r.amount > 0)
}

const KIND_LABEL = { CONTRACT: '계약금', MIDDLE: '중도금', BALANCE: '잔금', OPTION: '옵션비' } as const

/** 줄마다의 이름 — '중도금 3회'. 한 번뿐인 것은 번호 없이 */
export function paymentLabels(rows: readonly Pick<PresalePaymentInput, 'kind'>[]): string[] {
  const seen = new Map<string, number>()
  return rows.map(({ kind }) => {
    const n = (seen.get(kind) ?? 0) + 1
    seen.set(kind, n)
    return rows.filter((r) => r.kind === kind).length > 1 ? `${KIND_LABEL[kind]} ${n}회` : KIND_LABEL[kind]
  })
}

/** 일정의 합이 분양가 + 옵션비와 얼마나 다른지 — 모자라면 음수 */
export const scheduleGap = (rows: readonly PresalePaymentInput[], basePrice: number | null, optionPrice: number | null): number =>
  rows.reduce((a, r) => a + r.amount, 0) - (basePrice ?? 0) - (optionPrice ?? 0)

/** 다음에 낼 돈 — 같은 날 여러 번이면 합쳐서. 다 냈으면 null */
export function nextPayment(rows: readonly PresalePayment[], today: string): { dueOn: string; amount: number; loan: number } | null {
  const ahead = rows.filter((r) => !r.paid && r.dueOn > today)
  if (ahead.length === 0) return null
  const dueOn = ahead.reduce((a, r) => (r.dueOn < a ? r.dueOn : a), ahead[0].dueOn)
  const same = ahead.filter((r) => r.dueOn === dueOn)
  return { dueOn, amount: same.reduce((a, r) => a + r.amount, 0), loan: same.reduce((a, r) => a + r.loan, 0) }
}

export const INTEREST_LABEL = { DEFERRED: '이자후불제', FREE: '무이자', MONTHLY: '매달 이자 내기' } as const

/** 시세를 어떻게 알았는지, 모르면 무엇을 하면 되는지 */
export function presaleBasisNote(i: PresaleItem): string {
  if (i.basis === 'MANUAL') return '직접 적은 값'
  if (i.basis === 'RIGHT_TRADE') return `이 단지 전매 실거래 ${i.basisCount}건의 가운데 값`
  if (i.basis === 'NEARBY') return `주변 새 아파트 ${i.basisCount}곳으로 어림`
  return '견줄 거래가 없어요. 시세를 직접 적으면 순자산에 들어가요'
}
