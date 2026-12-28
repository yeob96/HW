import type { ReportStatus, Sanction, SanctionLevel, SafetyTarget } from '../api/safety'

export const LEVEL_NAME: Record<SanctionLevel, string> = { WARNING: '경고', REPORT_LIMIT: '신고 제한', LIMIT: '이용 정지', BAN: '영구 정지' }
export const CAUSE_NAME: Record<Sanction['cause'], string> = { MANNER: '비매너', ILLEGAL: '불법행위', FALSE_REPORT: '허위 신고' }
export const REPORT_STATUS: Record<ReportStatus, string> = { OPEN: '살펴보는 중', CONFIRMED: '위반 확인', DISMISSED: '위반을 확인하지 못함', FALSE_REPORT: '사실이 아닌 신고' }
export const TARGET_NAME: Record<SafetyTarget, string> = { LISTING: '매물', CHAT: '채팅', POST: '이야기' }

/** 2026. 12. 28. */
export const dayText = (at: string) => new Date(at).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul' })
/** 12월 28일 오후 3:20 */
export const momentText = (at: string) => new Date(at).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' })

/** 이용 정지 · 7일 */
export function levelText(s: { level: SanctionLevel; startsAt: string; endsAt: string | null }): string {
  if (!s.endsAt || s.level === 'WARNING' || s.level === 'BAN') return LEVEL_NAME[s.level]
  return `${LEVEL_NAME[s.level]} · ${Math.round((Date.parse(s.endsAt) - Date.parse(s.startsAt)) / 86_400_000)}일`
}

/** 지금 어떤 상태인지 */
export function standingText(s: Pick<Sanction, 'level' | 'endsAt' | 'canceledAt'>, now = Date.now()): string {
  if (s.canceledAt) return `${dayText(s.canceledAt)} 거둠`
  if (s.level === 'WARNING') return '기록만 남아요'
  if (s.endsAt == null) return '계속'
  return Date.parse(s.endsAt) > now ? `${momentText(s.endsAt)}까지` : '끝남'
}
