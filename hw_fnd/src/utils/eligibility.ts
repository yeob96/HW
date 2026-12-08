import type { Presale, RentalNotice } from '../api/client'

/**
 * "신청 가능한 공고만" 판정 — 화면에서만 한다. 사용자가 고른 조건(구간)은 서버·브라우저 어디에도 저장하지 않는다.
 * 설계: docs/eligibility-filter.md
 *
 * 판정은 셋: 가능 · 확인 필요 · 불가. 조건 하나하나는 통과(yes)·탈락(no)·모름(unknown)을 내고
 *  - 계층(청년·신혼부부 …) 하나라도 전부 통과하면 가능
 *  - 아니고 모름이 섞인 계층이 있으면 확인 필요 (빈 칸 · 구간 경계 · 규칙 없는 유형)
 *  - 모든 계층이 탈락이면 불가
 * 자산·자동차 기준과 규제지역 요건은 보지 않는다 — 화면에 "공고문에서 확인" 문구.
 */

/** 나이 구간 (만 나이) */
export type AgeBand = '' | 'u19' | '19-39' | '40-64' | '65+'
/** 혼인 — 신혼 = 혼인 7년 이내, 예비 = 결혼 예정 */
export type Marriage = '' | 'single' | 'engaged' | 'newlywed' | 'married'
export type Children = '' | '0' | '1' | '2' | '3+'
/** 세대 월평균소득 — 도시근로자 가구원수별 월평균소득 대비 % "이하" 구간. over = 150% 넘게 */
export type IncomeBand = '' | '50' | '70' | '100' | '120' | '150' | 'over'
/** 청약통장 — 없음 · 가입 6개월 미만 · 6~12개월 · 1~2년 · 2년 이상 */
export type Account = '' | 'none' | 'lt6' | '6-12' | '12-24' | '24+'
export type Special = 'basic' | 'disabled' | 'veteran' | 'singleParent' | 'student'

export interface EligibilityProfile {
  age: AgeBand
  /** 세대 전원 무주택 */
  homeless: '' | 'yes' | 'no'
  marriage: Marriage
  children: Children
  income: IncomeBand
  account: Account
  /** 해당하는 것 — null 은 아직 안 고름, [] 는 "해당 없음" */
  specials: Special[] | null
}

export const EMPTY_PROFILE: EligibilityProfile = { age: '', homeless: '', marriage: '', children: '', income: '', account: '', specials: null }

export const SPECIAL_LABEL: Record<Special, string> = {
  basic: '수급자·차상위',
  disabled: '장애인',
  veteran: '국가유공자',
  singleParent: '한부모',
  student: '대학생·취준생',
}

/** 고른 칸 수 / 전체 칸 수 */
export function profileFilled(p: EligibilityProfile): [number, number] {
  const filled = [p.age, p.homeless, p.marriage, p.children, p.income, p.account].filter(Boolean).length + (p.specials ? 1 : 0)
  return [filled, 7]
}

export type Verdict = '가능' | '확인 필요' | '불가'
export interface Judgement {
  verdict: Verdict
  /** 가능(또는 확인 필요)한 계층 — 청년 · 신혼부부 … */
  via: string[]
  /** 확인 필요·불가의 이유, 가능이어도 덧붙일 말 */
  reasons: string[]
}

type Check = { ok: 'yes' | 'no' | 'unknown'; why?: string }
const yes: Check = { ok: 'yes' }

// ── 조건 하나하나 ──────────────────────────────────────────────

function homeless(p: EligibilityProfile): Check {
  if (p.homeless === 'yes') return yes
  if (p.homeless === 'no') return { ok: 'no', why: '세대 전원 무주택이어야 해요' }
  return { ok: 'unknown', why: '무주택 여부를 골라 주세요' }
}

const INCOME_STEPS: Exclude<IncomeBand, ''>[] = ['50', '70', '100', '120', '150', 'over']
/** 구간의 [아래, 위] % — 위는 "이하" */
function incomeRange(b: Exclude<IncomeBand, ''>): [number, number] {
  const i = INCOME_STEPS.indexOf(b)
  const top = b === 'over' ? Infinity : Number(b)
  const bottom = i === 0 ? 0 : Number(INCOME_STEPS[i - 1])
  return [bottom, top]
}

/**
 * 소득 기준 limit% 이하 — 구간의 위가 기준 안이면 통과, 아래가 기준+20%p 를 넘어도 탈락.
 * 그 사이는 확인 필요: 1·2인 가구 가산, 맞벌이 완화, 면적별 기준이 공고마다 달라서.
 */
function incomeAtMost(p: EligibilityProfile, limit: number): Check {
  if (!p.income) return { ok: 'unknown', why: '소득 구간을 골라 주세요' }
  const [bottom, top] = incomeRange(p.income)
  if (top <= limit) return yes
  if (bottom >= limit + 20) return { ok: 'no', why: `소득이 기준(도시근로자 ${limit}% 안팎)을 넘어요` }
  return { ok: 'unknown', why: `소득이 기준(${limit}%) 경계예요 — 가구원 수·맞벌이 가산을 공고문에서 확인` }
}

function hasSpecial(p: EligibilityProfile, keys: Special[], label: string): Check {
  if (p.specials == null) return { ok: 'unknown', why: '해당하는 대상을 골라 주세요' }
  return keys.some((k) => p.specials!.includes(k)) ? yes : { ok: 'no', why: `${label} 대상이 아니에요` }
}

// ── 계층 ──────────────────────────────────────────────────

export type Crowd = '일반' | '청년' | '신혼부부' | '고령자' | '대학생' | '다자녀' | '수급자 등'

const CROWD: Record<Crowd, (p: EligibilityProfile) => Check[]> = {
  일반: () => [],
  청년: (p) => [p.age ? (p.age === '19-39' ? yes : { ok: 'no', why: '청년(만 19~39세)이 아니에요' }) : { ok: 'unknown', why: '나이를 골라 주세요' }],
  신혼부부: (p) => [
    p.marriage ? (p.marriage === 'newlywed' || p.marriage === 'engaged' ? yes : { ok: 'no', why: '신혼(혼인 7년 이내)·예비부부가 아니에요' }) : { ok: 'unknown', why: '혼인 상태를 골라 주세요' },
  ],
  고령자: (p) => [p.age ? (p.age === '65+' ? yes : { ok: 'no', why: '고령자(만 65세 이상)가 아니에요' }) : { ok: 'unknown', why: '나이를 골라 주세요' }],
  대학생: (p) => [hasSpecial(p, ['student'], '대학생·취준생')],
  // 다자녀 기준이 공고마다 2명·3명 이상으로 달라 2명은 확인 필요
  다자녀: (p) => [
    !p.children
      ? { ok: 'unknown', why: '자녀 수를 골라 주세요' }
      : p.children === '3+'
        ? yes
        : p.children === '2'
          ? { ok: 'unknown', why: '다자녀 기준(2명·3명 이상)이 공고마다 달라요' }
          : { ok: 'no', why: '다자녀(2~3명 이상) 대상이 아니에요' },
  ],
  '수급자 등': (p) => [hasSpecial(p, ['basic', 'disabled', 'veteran', 'singleParent'], '수급자·장애인·유공자·한부모')],
}

/** 공고명에 대상 계층이 적혀 있으면 그 계층만 본다 ("26년 4차 청년 매입임대주택") */
const NAME_CROWDS: [RegExp, Crowd][] = [
  [/청년/, '청년'],
  [/신혼|신생아/, '신혼부부'],
  [/고령/, '고령자'],
  [/대학생/, '대학생'],
  [/다자녀/, '다자녀'],
  [/수급|주거급여/, '수급자 등'],
]

// ── 임대 유형별 규칙 ───────────────────────────────────────────

/**
 * 공급 유형 → 계층별 소득 기준(도시근로자 월평균소득 대비 %, null 은 소득 안 봄). 모든 공공임대는 무주택이 기본.
 * 2026-12-07 확인 (정보 사이트 기준 — 공고문과 다를 수 있음):
 *  국민임대 70%(1인 90·2인 80) · 영구임대 50%/수급자 · 통합공공임대 150%(1인 170·2인 160) · 다자녀 매입 70%
 *  출처끼리 엇갈리는 것은 낮은 쪽으로: 행복주택 청년 80~100% → 80, 매입 청년 100~120% → 100, 신혼 100~120% → 100
 *  장기전세는 찾지 못해 120 그대로. 경계 구간은 incomeAtMost 가 확인 필요로 넘긴다.
 */
const RENTAL_RULES: Record<string, Partial<Record<Crowd, number | null>>> = {
  국민임대: { 일반: 70 },
  영구임대: { '수급자 등': null, 일반: 50 },
  행복주택: { 청년: 80, 신혼부부: 100, 대학생: 100, 고령자: 100, '수급자 등': null },
  매입임대: { 청년: 100, 신혼부부: 100, 다자녀: 70, '수급자 등': null, 일반: 50 },
  전세임대: { 청년: 100, 신혼부부: 100, 다자녀: 70, '수급자 등': null, 일반: 50 },
  장기전세: { 일반: 120 },
  '50년임대': { 일반: 70 },
  통합공공임대: { 일반: 150 },
  공공지원민간임대: { 일반: null, 청년: 120, 신혼부부: 120 },
}

export function judgeRental(n: RentalNotice, p: EligibilityProfile): Judgement {
  const rule = n.type ? RENTAL_RULES[ruleKey(n.type)] : undefined
  if (!rule) return { verdict: '확인 필요', via: [], reasons: [`${n.type ?? '이 유형'}은 아직 판정 규칙이 없어요 — 공고문에서 확인`] }
  const named = NAME_CROWDS.filter(([re]) => re.test(n.name)).map(([, c]) => c)
  // 이름에 계층이 있으면 그 계층만 (유형 규칙에 없는 계층이면 일반 기준 소득으로)
  const crowds: [Crowd, number | null][] = named.length
    ? named.map((c) => [c, c in rule ? rule[c]! : (rule.일반 ?? null)])
    : (Object.entries(rule) as [Crowd, number | null][])
  return combine(
    crowds.map(([c, limit]) => ({
      label: c,
      checks: [homeless(p), ...CROWD[c](p), ...(limit == null ? [] : [incomeAtMost(p, limit)])],
    })),
    ['자산·자동차 기준은 보지 않았어요'],
  )
}

/** 계층마다 누가 해당하는지 — 상세 화면 '신청 자격'에 그대로 쓴다 (판정 CROWD 와 같은 기준) */
const CROWD_WHO: Record<Crowd, string | null> = {
  일반: null,
  청년: '만 19~39세',
  신혼부부: '혼인 7년 이내 또는 예비부부',
  고령자: '만 65세 이상',
  대학생: '대학생·취업준비생',
  다자녀: '미성년 자녀 2~3명 이상 (공고마다 달라요)',
  '수급자 등': '수급자·차상위, 장애인, 국가유공자, 한부모 등',
}

export interface CrowdCriteria {
  crowd: Crowd
  /** 해당 조건 (나이·혼인 …). 일반 공급이면 null */
  who: string | null
  /** 소득 기준 (도시근로자 가구원수별 기준) — "월평균소득 80% 이하" · "소득 기준 없음" */
  income: string
}

/**
 * 공고의 신청 자격 요약 — 판정(judgeRental)과 같은 규칙표(RENTAL_RULES)에서.
 * 공고명에 계층이 있으면 그 계층만. 규칙이 없는 유형이면 crowds 가 빈 배열 (공고문에서 확인).
 */
export function rentalCriteria(n: RentalNotice): { crowds: CrowdCriteria[]; common: string[] } {
  const common = ['세대 구성원 모두 무주택']
  const rule = n.type ? RENTAL_RULES[ruleKey(n.type)] : undefined
  if (!rule) return { crowds: [], common }
  const named = NAME_CROWDS.filter(([re]) => re.test(n.name)).map(([, c]) => c)
  const crowds: [Crowd, number | null][] = named.length
    ? named.map((c) => [c, c in rule ? rule[c]! : (rule.일반 ?? null)])
    : (Object.entries(rule) as [Crowd, number | null][])
  return {
    crowds: crowds.map(([crowd, limit]) => ({
      crowd,
      who: CROWD_WHO[crowd],
      income: limit == null ? '소득 기준 없음' : `월평균소득 ${limit}% 이하`,
    })),
    common,
  }
}

/** 유형 이름이 조금씩 달라도 (국민임대(일반), 행복주택(신혼희망) …) 규칙을 찾게 */
function ruleKey(type: string): string {
  return Object.keys(RENTAL_RULES).find((k) => type.replace(/\s/g, '').includes(k)) ?? type
}

// ── 분양 ──────────────────────────────────────────────────

export function judgePresale(s: Presale, p: EligibilityProfile): Judgement {
  // 오피스텔·도시형생활주택 등은 청약통장 없이 누구나
  if (s.houseType && s.houseType !== 'APT') return { verdict: '가능', via: ['누구나'], reasons: [`${s.houseType}는 청약통장 없이 신청해요`] }
  const notes: string[] = []
  const account: Check = !p.account
    ? { ok: 'unknown', why: '청약통장을 골라 주세요' }
    : p.account === 'none'
      ? { ok: 'no', why: '아파트 청약은 청약통장이 있어야 해요' }
      : yes
  if (p.account === 'lt6' || p.account === '6-12') notes.push('통장 가입 기간이 짧으면 1순위가 아닐 수 있어요 (2순위로)')
  if (p.account === '12-24') notes.push('투기과열·조정지역이면 1순위는 가입 2년 이상')
  const adult: Check = p.age === 'u19' ? { ok: 'unknown', why: '미성년자는 세대주 등 요건이 따로 있어요' } : yes
  const pub = s.supplyKind === '국민'
  const checks = [account, adult, ...(pub ? [homeless(p)] : [])]
  if (pub) notes.push('공공분양은 소득·자산 기준도 있어요')
  else notes.push('규제지역이면 세대주·재당첨 요건이 붙어요')
  return combine([{ label: pub ? '일반공급(국민)' : '일반공급(민영)', checks }], notes)
}

// ── 묶기 ──────────────────────────────────────────────────

function combine(groups: { label: string; checks: Check[] }[], notes: string[]): Judgement {
  const scored = groups.map((g) => ({
    label: g.label,
    ok: g.checks.some((c) => c.ok === 'no') ? 'no' : g.checks.some((c) => c.ok === 'unknown') ? 'unknown' : 'yes',
    why: g.checks.filter((c) => c.ok !== 'yes').map((c) => c.why!),
  }))
  const passed = scored.filter((g) => g.ok === 'yes')
  if (passed.length) return { verdict: '가능', via: passed.map((g) => g.label), reasons: notes }
  const unsure = scored.filter((g) => g.ok === 'unknown')
  if (unsure.length) return { verdict: '확인 필요', via: unsure.map((g) => g.label), reasons: unique(unsure.flatMap((g) => g.why)) }
  return { verdict: '불가', via: [], reasons: unique(scored.flatMap((g) => g.why)) }
}

function unique(list: string[]): string[] {
  return [...new Set(list)]
}
