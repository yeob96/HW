import type { Presale } from '../api/client'
import { type Stage, compareDeadline, stageOf, stageText } from './noticePlaces.ts'
import { matchesAreas } from './regionMatch.ts'

/** 분양 공고의 검색 조건 — 지도와 달력·목록이 같은 조건을 쓴다 */
export interface PresaleFilters {
  /** 공급 주체 — 민간(민영)·공공(국민) */
  kinds: { private: boolean; public: boolean }
  areas: string[]
  /** 청약 상태 — 여러 개 골라 하나라도 맞으면. 비우면 전체. soon 은 7일 안에 접수를 시작하는 공고 (요약의 '7일 안 접수') */
  stages: StageFilter[]
  q: string
  /** 주택 구분 (APT · 오피스텔 …) — 비우면 전체 */
  houseTypes: string[]
  /** 분양가 범위 — 원 단위 글자, 비우면 제한 없음. 주택형 가운데 하나라도 들면 맞다 */
  minPrice: string
  maxPrice: string
  /** 세대수 범위 칸 (HOUSEHOLD_STEPS) */
  minHh: number
  maxHh: number
  /** 공고 시기 — '' 6개월 전체, '1' · '3' 개월 이내 */
  announcedWithin: string
  /** 입주 예정 — '' 전체, '12' · '24' 개월 이내, 'later' 2년 넘어 */
  moveIn: string
}

export type StageFilter = Exclude<Stage, 'unknown'> | 'soon'
export const STAGE_OPTIONS: readonly { value: StageFilter; label: string }[] = [
  { value: 'open', label: '청약 접수중' },
  { value: 'upcoming', label: '접수 예정' },
  { value: 'soon', label: '7일 안 접수 시작' },
  { value: 'closed', label: '접수 마감' },
]
export const STAGE_LABEL: Record<Stage, string> = { upcoming: '접수 예정', open: '청약 접수중', closed: '접수 마감', unknown: '일정 미정' }

/** 세대수 슬라이더 칸 — 맨 끝은 "3,000세대 이상 (제한 없음)" */
export const HOUSEHOLD_STEPS = [0, 50, 100, 200, 300, 500, 700, 1000, 1500, 2000, 3000]
export const HH_LAST = HOUSEHOLD_STEPS.length - 1

export const EMPTY_PRESALE: PresaleFilters = {
  kinds: { private: true, public: true },
  areas: [],
  stages: [],
  q: '',
  houseTypes: [],
  minPrice: '',
  maxPrice: '',
  minHh: 0,
  maxHh: HH_LAST,
  announcedWithin: '',
  moveIn: '',
}

/** 상세검색에 걸린 조건 수. 민간·공공은 어디에 두는지가 화면마다 달라 부르는 쪽이 더한다 */
export const presaleDetailCount = (f: PresaleFilters): number =>
  [f.houseTypes.length > 0, f.minPrice || f.maxPrice, f.minHh > 0 || f.maxHh < HH_LAST, f.announcedWithin, f.moveIn].filter(Boolean).length

/** 공공 = 주택상세구분 "국민"(청약홈 공공분양·LH), 나머지는 민간 */
export const isPublicPresale = (p: Presale): boolean => p.supplyKind === '국민'

export const presaleStage = (p: Presale, today: string): Stage => stageOf(p.receiptStart, p.receiptEnd, today)
export const presaleStageText = (p: Presale, today: string) => stageText(p.receiptStart, p.receiptEnd, today)
export const comparePresaleDeadline = (a: Presale, b: Presale, today: string): number =>
  compareDeadline({ start: a.receiptStart, end: a.receiptEnd }, { start: b.receiptStart, end: b.receiptEnd }, today)

/** yyyy-MM-dd 에서 며칠 뒤·몇 달 앞 */
export function addDays(iso: string, days: number): string {
  return new Date(Date.parse(iso) + days * 86_400_000).toISOString().slice(0, 10)
}
function monthsBefore(iso: string, months: number): string {
  const d = new Date(iso)
  d.setUTCMonth(d.getUTCMonth() - months)
  return d.toISOString().slice(0, 10)
}

/** 오늘부터 7일 안에 청약 접수를 시작 */
export const startsWithinWeek = (p: Presale, today: string): boolean => !!p.receiptStart && p.receiptStart >= today && p.receiptStart <= addDays(today, 7)

/** 입주 예정 — "202803" → "2028.03", 모르면 null */
export const moveInText = (month: string | null): string | null => (month && month.length >= 6 ? `${month.slice(0, 4)}.${month.slice(4, 6)}` : null)

/** 입주 예정 (yyyyMM) 이 조건에 맞는지 */
function moveInMatches(month: string | null, cond: string, today: string): boolean {
  if (!month || month.length < 6) return false
  const index = (ym: string) => Number(ym.slice(0, 4)) * 12 + Number(ym.slice(-2))
  const diff = index(month.slice(0, 6)) - index(today.slice(0, 7))
  return cond === 'later' ? diff > 24 : diff <= Number(cond)
}

export function matchesPresale(p: Presale, f: PresaleFilters, today: string): boolean {
  if (!f.kinds[isPublicPresale(p) ? 'public' : 'private']) return false
  if (!matchesAreas(f.areas, p.area, p.address)) return false
  if (f.stages.length > 0 && !f.stages.some((s) => (s === 'soon' ? startsWithinWeek(p, today) : presaleStage(p, today) === s))) return false
  const q = f.q.trim()
  if (q && ![p.houseName, p.address, p.builder].some((v) => v?.includes(q))) return false
  if (f.houseTypes.length > 0 && !(p.houseType && f.houseTypes.includes(p.houseType))) return false
  if (f.minPrice || f.maxPrice) {
    // 분양가는 만원 단위
    const { priceMin, priceMax } = p.range ?? {}
    if (priceMin == null || priceMax == null) return false
    if (f.minPrice && priceMax * 10_000 < Number(f.minPrice)) return false
    if (f.maxPrice && priceMin * 10_000 > Number(f.maxPrice)) return false
  }
  const hh = p.totalHouseholds
  if (f.minHh > 0 && (hh == null || hh < HOUSEHOLD_STEPS[f.minHh])) return false
  if (f.maxHh < HH_LAST && (hh == null || hh > HOUSEHOLD_STEPS[f.maxHh])) return false
  if (f.announcedWithin && (!p.announceDate || p.announceDate < monthsBefore(today, Number(f.announcedWithin)))) return false
  return !f.moveIn || moveInMatches(p.moveInMonth, f.moveIn, today)
}
