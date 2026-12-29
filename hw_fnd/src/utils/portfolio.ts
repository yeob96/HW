import type { AssetItem, PresaleItem } from '../api/platform'
import { type ContractState, contractState } from './contractDates.ts'

/** 가진 부동산 모아보기의 셈 — 무엇으로 이루어졌는지, 한 달에 얼마가 드나드는지, 다가오는 만기 */

export interface Portfolio {
  /** 시세를 아는 집의 값(분양권은 시세 − 안 낸 대금) + 맡겨 둔 보증금 */
  value: number
  /** 남은 대출 — 분양권은 지금까지 나간 중도금 대출과 쌓인 후불 이자 */
  loan: number
  /** 세를 주고 받아 둔, 돌려줄 보증금 */
  held: number
  /** 산 값을 적은 집만 — 오른 돈과 그 비율 */
  gain: number | null
  gainPct: number | null
  monthly: MonthlyLine[]
  /** 한 달에 나가는 돈(+) — 들어오는 돈이 더 많으면 음수 */
  monthlyNet: number
}

export interface MonthlyLine {
  key: 'rent' | 'loan' | 'fee' | 'income'
  label: string
  /** 나가면 +, 들어오면 − */
  amount: number
}

/** 대출로 한 달에 나가는 돈 — 적은 상환액, 없으면 이자. 옛 서버는 이자만 준다 */
export const monthlyLoanOf = (i: AssetItem): number => i.monthlyLoan ?? i.monthlyInterest

/** 한 채의 한 달 — 0 인 줄은 뺀다 */
export function monthlyLines(i: AssetItem): MonthlyLine[] {
  const p = i.property
  const own = p.tenure === 'OWN'
  const rent = p.monthlyRent ?? 0
  const lines: MonthlyLine[] = [
    { key: 'rent', label: '월세', amount: own ? 0 : rent },
    { key: 'loan', label: p.loanPayment != null ? '대출 상환' : '대출 이자', amount: monthlyLoanOf(i) },
    { key: 'fee', label: '관리비', amount: p.maintenanceFee ?? 0 },
    { key: 'income', label: '받는 월세', amount: own ? -rent : 0 },
  ]
  return lines.filter((l) => l.amount !== 0)
}

/** 내 재산으로 치는 값 — 가진 집은 시세, 빌려 사는 집은 맡긴 보증금 (서버의 value 는 빌려 사는 집도 그 집의 시세다) */
const assetValue = (i: AssetItem): number => (i.property.tenure === 'OWN' ? (i.value ?? 0) : (i.property.deposit ?? 0))

export function portfolio(items: readonly AssetItem[], presales: readonly PresaleItem[] = []): Portfolio {
  const sum = (pick: (i: AssetItem) => number) => items.reduce((a, i) => a + pick(i), 0)
  const of = (pick: (i: PresaleItem) => number) => presales.reduce((a, i) => a + pick(i), 0)
  const known = [
    ...items.filter((i) => i.gain != null && i.property.acquiredPrice).map((i) => ({ paid: i.property.acquiredPrice!, gain: i.gain! })),
    ...presales.filter((i) => i.gain != null).map((i) => ({ paid: i.cost, gain: i.gain! })),
  ]
  const paid = known.reduce((a, i) => a + i.paid, 0)
  const gain = known.length > 0 ? known.reduce((a, i) => a + i.gain, 0) : null
  const merged = new Map<MonthlyLine['key'], MonthlyLine>()
  const rights = presales.filter((i) => i.monthlyCost > 0).map((i): MonthlyLine => ({ key: 'loan', label: '대출 이자', amount: i.monthlyCost }))
  for (const line of [...items.flatMap(monthlyLines), ...rights]) {
    const had = merged.get(line.key)
    // 상환액을 적은 집과 이자만 아는 집이 섞이면 '대출'로 부른다
    merged.set(line.key, had ? { ...line, label: had.label === line.label ? line.label : '대출', amount: had.amount + line.amount } : line)
  }
  const order: MonthlyLine['key'][] = ['rent', 'loan', 'fee', 'income']
  const monthly = [...merged.values()].sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key))
  return {
    value: sum(assetValue) + of((i) => i.value ?? 0),
    loan: sum((i) => i.property.loanBalance ?? 0) + of((i) => i.liability),
    held: sum((i) => (i.property.tenure === 'OWN' ? (i.property.deposit ?? 0) : 0)),
    gain,
    gainPct: gain != null && paid > 0 ? Math.round((gain * 1000) / paid) / 10 : null,
    monthly,
    monthlyNet: monthly.reduce((a, l) => a + l.amount, 0),
  }
}

/** 몇 달 안에 끝나는(또는 이미 지난) 계약을 가까운 순으로 */
export function upcomingContracts(items: readonly AssetItem[], today: string, days = 210): { item: AssetItem; state: ContractState }[] {
  return items
    .map((item) => ({ item, state: contractState(item.property, today) }))
    .filter((x): x is { item: AssetItem; state: ContractState } => x.state != null && x.state.left <= days)
    .sort((a, b) => a.state.left - b.state.left)
}

export type AssetSort = 'value' | 'gain' | 'due' | 'monthly'

export const ASSET_SORTS: readonly (readonly [AssetSort, string])[] = [
  ['value', '시세 높은 순'],
  ['gain', '많이 오른 순'],
  ['due', '만기 가까운 순'],
  ['monthly', '매달 많이 나가는 순'],
]

/** 모르는 값은 언제나 뒤로 */
export function sortAssets(items: readonly AssetItem[], sort: AssetSort): AssetItem[] {
  const low = Number.NEGATIVE_INFINITY
  const key = (i: AssetItem): number => {
    if (sort === 'value') return i.value ?? low
    if (sort === 'gain') return i.gainPct ?? low
    if (sort === 'monthly') return i.monthlyCost
    return i.property.contractTo ? -Date.parse(i.property.contractTo) : low
  }
  return [...items].sort((a, b) => (key(a) === key(b) ? 0 : key(b) > key(a) ? 1 : -1))
}
