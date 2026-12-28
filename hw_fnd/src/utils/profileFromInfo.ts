import type { MemberInfo } from '../api/memberInfo'
import type { Account, AgeBand, Children, EligibilityProfile, Marriage, Special } from './eligibility'

/**
 * 회원정보의 '청약·임대 정보' → "신청 가능한 공고만" 조건 (구간).
 * 회원 정보에는 사실(생년월일·혼인신고일 …)만 있고, 그걸 계층 조건으로 읽는 일은 여기·eligibility.ts(규칙) 쪽이 한다.
 * 알 수 없는 칸은 '' (모름) 으로 둔다 — 판정이 '확인 필요' 로 간다.
 *
 * 세대 월소득(도시근로자 대비 %)은 가구원 수별 기준표가 해마다 바뀌어 여기서 바꾸지 않는다 — 사용자가 고른다.
 */
export function profileFromInfo(info: MemberInfo, today: Date): Partial<EligibilityProfile> {
  if (!info.consented) return {}
  const out: Partial<EligibilityProfile> = {}

  const age = fullYears(info.basic?.birthDate, today)
  if (age != null) out.age = ageBand(age)

  // 무주택: 가진 주택·분양권·입주권이 있으면 아니오, 없고 "세대 전원 무주택" 이라고 밝혔으면 예
  const holdings = info.summary?.holdings ?? 0
  if (holdings > 0) out.homeless = 'no'
  else if (info.property?.householdHomeless != null) out.homeless = info.property.householdHomeless ? 'yes' : 'no'

  const fam = info.family
  if (fam?.maritalStatus) {
    out.marriage = marriage(fam.maritalStatus, fam.marriageDate, today)
    // 혼인 묶음을 저장했으면 자녀 목록이 비어도 "없음"
    out.children = childBand(fam.children.length)
  }

  const w = info.welfare
  if (w?.subscriptionAccount === false) out.account = 'none'
  else if (w?.subscriptionAccount) {
    const months = fullMonths(w.subscriptionSince, today)
    if (months != null) out.account = accountBand(months)
  }

  const specials: Special[] = []
  if (w?.housingBenefit) specials.push('basic')
  if (fam?.singleParent) specials.push('singleParent')
  const studying = info.career?.educations.some(
    (e) => (e.schoolType === 'UNIVERSITY' || e.schoolType === 'JUNIOR_COLLEGE') && (e.status === 'ENROLLED' || e.status === 'ON_LEAVE' || e.status === 'ADMITTED' || e.status === 'RETURNING'),
  )
  if (studying) specials.push('student')
  // 장애인·국가유공자는 청약·임대 정보에 없어, 비었을 때 "해당 없음" 으로 단정하지 않는다
  if (specials.length) out.specials = specials
  return out
}

function parse(d: string | null | undefined): Date | null {
  if (!d) return null
  const t = new Date(`${d}T00:00:00`)
  return Number.isNaN(t.getTime()) ? null : t
}

/** 만 나이 */
export function fullYears(birth: string | null | undefined, today: Date): number | null {
  const b = parse(birth)
  if (!b) return null
  let y = today.getFullYear() - b.getFullYear()
  if (today.getMonth() < b.getMonth() || (today.getMonth() === b.getMonth() && today.getDate() < b.getDate())) y--
  return y
}

function fullMonths(from: string | null | undefined, today: Date): number | null {
  const b = parse(from)
  if (!b) return null
  let m = (today.getFullYear() - b.getFullYear()) * 12 + (today.getMonth() - b.getMonth())
  if (today.getDate() < b.getDate()) m--
  return Math.max(0, m)
}

function ageBand(age: number): AgeBand {
  if (age < 19) return 'u19'
  if (age <= 39) return '19-39'
  if (age <= 64) return '40-64'
  return '65+'
}

function marriage(status: string, date: string | null, today: Date): Marriage {
  if (status === 'ENGAGED') return 'engaged'
  if (status !== 'MARRIED') return 'single'
  const years = fullYears(date, today)
  if (years == null) return ''
  return years < 7 ? 'newlywed' : 'married'
}

function childBand(n: number): Children {
  return n >= 3 ? '3+' : (String(n) as Children)
}

function accountBand(months: number): Account {
  if (months < 6) return 'lt6'
  if (months < 12) return '6-12'
  if (months < 24) return '12-24'
  return '24+'
}
