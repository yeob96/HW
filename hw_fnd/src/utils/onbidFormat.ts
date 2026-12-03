import type { OnbidItem } from '../api/client'

/** 공매 물건 표시용 작은 함수들 (목록 화면과 같은 규칙) */

/** 아파트·주택·상가 등 건물인지 — 토지면 연식·건물면적을 보이지 않는다 */
export function isBuilding(i: Pick<OnbidItem, 'usgMclsNm'>): boolean {
  return i.usgMclsNm != null && i.usgMclsNm !== '토지'
}

/** 건물 연식 — 사용승인일로 "1998년 (28년차)". 없으면 null */
export function formatAge(useAprDay: string | null): string | null {
  if (useAprDay && /^\d{8}$/.test(useAprDay)) {
    const year = Number(useAprDay.slice(0, 4))
    const age = new Date().getFullYear() - year + 1
    return `${year}년 (${age}년차)`
  }
  return null
}

/** yyyyMMdd → "1998.03.12" */
export function formatYmdDot(v: string | null): string {
  if (!v || v.length < 8) return v ?? '-'
  return `${v.slice(0, 4)}.${v.slice(4, 6)}.${v.slice(6, 8)}`
}

/** ㎡ → "84.9㎡ (25.7평)" */
export function formatArea(sqms: number): string {
  return `${sqms.toLocaleString('ko-KR', { maximumFractionDigits: 1 })}㎡ (${(sqms / 3.3058).toLocaleString('ko-KR', { maximumFractionDigits: 1 })}평)`
}

/** yyyyMMddHHmm → "12.01 10:00" */
export function formatShort(v: string | null): string {
  if (!v || v.length < 12) return v ?? '-'
  return `${v.slice(4, 6)}.${v.slice(6, 8)} ${v.slice(8, 10)}:${v.slice(10, 12)}`
}

/** 입찰 마감까지 남은 날 (오늘 = 0, 지났으면 음수). 날짜가 없으면 null */
export function daysLeft(end: string | null): number | null {
  if (!end || end.length < 8) return null
  const endDate = new Date(Number(end.slice(0, 4)), Number(end.slice(4, 6)) - 1, Number(end.slice(6, 8)))
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  return Math.round((endDate.getTime() - today.getTime()) / 86_400_000)
}

/** 입찰 마감까지 — "오늘 마감", "D-3", "마감" */
export function dDay(end: string | null): string {
  const days = daysLeft(end)
  if (days == null) return ''
  if (days < 0) return '마감'
  if (days === 0) return '오늘 마감'
  return `D-${days}`
}

/** yyyyMMddHHmm 이 지금보다 앞인지 (KST 문자열 비교 — 브라우저 시간대가 한국이라고 본다) */
export function isPast(v: string | null): boolean {
  if (!v || v.length < 12) return false
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, '0')
  const now = `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}${p(d.getHours())}${p(d.getMinutes())}`
  return v.slice(0, 12) < now
}

/** 감정가 대비 % — 70% 이하면 강조 */
export function ratioTone(ratio: number): string {
  return ratio <= 70 ? 'font-semibold text-orange-600 dark:text-orange-400' : 'text-neutral-500 dark:text-neutral-400'
}
