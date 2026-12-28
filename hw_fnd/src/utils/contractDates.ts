import type { PropertyType } from '../api/platform'
import { daysBetween } from './noticePlaces.ts'

/**
 * 전월세 계약의 지금 — 만기까지 남은 날과 계약 갱신을 요구할 수 있는 때.
 * 주택은 만기 6개월 전부터 2개월 전까지 갱신을 요구할 수 있다 (주택임대차보호법 6조의3). 서버의 만기 알림(6·3·1개월 전)과 같은 날짜를 쓴다
 */
export type ContractPhase = 'calm' | 'renew' | 'last' | 'over'

export interface ContractState {
  /** 만기까지 남은 날 — 지났으면 음수 */
  left: number
  phase: ContractPhase
  /** 계약 기간에서 지나온 만큼 0~1. 시작일을 모르면 null */
  progress: number | null
  /** 갱신 요구 기간 — 주택이 아니면 null */
  renewFrom: string | null
  renewTo: string | null
}

const HOUSES: readonly PropertyType[] = ['APT', 'VILLA', 'HOUSE']
const RENEW_FROM_MONTHS = 6
const RENEW_TO_MONTHS = 2

/** 몇 달 뒤(음수면 앞) 같은 날 — 그 달에 없는 날이면 그 달의 마지막 날 */
export function addMonths(day: string, months: number): string {
  const [y, m, d] = day.split('-').map(Number)
  const first = new Date(Date.UTC(y, m - 1 + months, 1))
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate()
  first.setUTCDate(Math.min(d, last))
  return first.toISOString().slice(0, 10)
}

export function contractState(c: { contractFrom?: string | null; contractTo?: string | null; propertyType: PropertyType }, today: string): ContractState | null {
  if (!c.contractTo) return null
  const to = c.contractTo
  const left = daysBetween(today, to)
  // 오피스텔은 살고 있으면 주택으로 보지만 업무용일 수도 있어, 요구 기간을 단정하지 않는다
  const house = HOUSES.includes(c.propertyType)
  const renewFrom = house ? addMonths(to, -RENEW_FROM_MONTHS) : null
  const renewTo = house ? addMonths(to, -RENEW_TO_MONTHS) : null
  const whole = c.contractFrom ? daysBetween(c.contractFrom, to) : 0
  const progress = whole > 0 ? Math.min(1, Math.max(0, (whole - left) / whole)) : null
  let phase: ContractPhase = 'calm'
  if (left < 0) phase = 'over'
  else if (renewFrom && renewTo) phase = today > renewTo ? 'last' : today >= renewFrom ? 'renew' : 'calm'
  else if (today >= addMonths(to, -RENEW_TO_MONTHS)) phase = 'last'
  return { left, phase, progress, renewFrom, renewTo }
}

/** 'D-120' · '오늘' · '30일 지남' */
export const dday = (left: number): string => (left > 0 ? `D-${left}` : left === 0 ? '오늘' : `${-left}일 지남`)

/** '2027년 3월 1일' */
export function dayText(day: string): string {
  const [y, m, d] = day.split('-').map(Number)
  return `${y}년 ${m}월 ${d}일`
}

/** 지금 할 일 한 줄 — mine 은 내가 세입자인 계약, 아니면 세를 준 계약 */
export function contractAdvice(s: ContractState, mine: boolean): string {
  switch (s.phase) {
    case 'over':
      return mine ? '만기가 지났어요. 이어 살고 있다면 새 만기일로 고쳐 주세요.' : '만기가 지났어요. 세입자가 이어 산다면 새 만기일로 고쳐 주세요.'
    case 'renew':
      return `지금은 ${mine ? '' : '세입자가 '}계약 갱신을 요구할 수 있는 기간이에요. ${dayText(s.renewTo!)}까지예요.`
    case 'last':
      return mine ? '이사할지 더 살지, 보증금은 언제 돌려받을지 확인할 때예요.' : '돌려줄 보증금과 다음 세입자를 준비할 때예요.'
    default:
      return s.renewFrom ? `${dayText(s.renewFrom)}부터 ${mine ? '' : '세입자가 '}계약 갱신을 요구할 수 있어요.` : '만기 전에 다시 알려 드릴게요.'
  }
}
