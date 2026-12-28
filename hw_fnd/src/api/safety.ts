import { type MeView, apiBlob, apiGet, apiSend, apiUpload } from './client'

// 사람 차단·신고·제재. 화면은 상대의 회원 id 를 모른다 — 보던 매물·채팅방·글로 가리킨다

export type SafetyTarget = 'LISTING' | 'CHAT' | 'POST'
/** 누구를(무엇을) 신고하는지 — 고를 수 있는 사유가 다르다 */
export type Against = 'LISTING' | 'SELLER' | 'BUYER' | 'WRITER'
export type ReasonGroup = 'MANNER' | 'ILLEGAL' | 'ETC'

export interface ReportReason {
  code: string
  group: ReasonGroup
  label: string
  /** 관련 법 조문 (불법행위만) */
  law: string | null
}

export const fetchReportReasons = (against: Against, signal?: AbortSignal) => apiGet<ReportReason[]>(`/api/report-reasons?against=${against}`, { signal })

// ── 차단 ──

export interface Block {
  id: string
  name: string
  createdAt: string
}
export const fetchBlocks = (signal?: AbortSignal) => apiGet<Block[]>('/api/blocks', { signal })
export const blockPerson = (targetType: SafetyTarget, targetId: string) => apiSend<Block>('/api/blocks', 'POST', { targetType, targetId })
export const unblockPerson = (id: string) => apiSend<null>(`/api/blocks/${id}`, 'DELETE')

// ── 신고 ──

export interface ReportInput {
  targetType: SafetyTarget
  targetId: string
  reasons: string[]
  detail: string | null
  /** 이 사람의 매물·메시지도 안 보기 */
  block: boolean
}
export const REPORT_MAX_DETAIL = 500
export const REPORT_MAX_IMAGES = 5
export const sendReport = (input: ReportInput) => apiSend<{ id: string }>('/api/reports', 'POST', input) as Promise<{ id: string }>
/** 증거 사진 — 관리자만 본다 */
export function attachReportImages(id: string, files: Blob[]): Promise<unknown> {
  const form = new FormData()
  files.forEach((f, i) => form.append('files', f, `capture-${i + 1}.jpg`))
  return apiUpload(`/api/reports/${id}/images`, form)
}

export type ReportStatus = 'OPEN' | 'CONFIRMED' | 'DISMISSED' | 'FALSE_REPORT'
export interface MyReport {
  id: string
  targetType: SafetyTarget
  label: string | null
  reasons: string[]
  /** 지금 누가 보고 있는지 */
  track: 'AI' | 'ADMIN'
  status: ReportStatus
  createdAt: string
  handledAt: string | null
}
export const fetchMyReports = (signal?: AbortSignal) => apiGet<MyReport[]>('/api/reports/mine', { signal })

// ── 제재 ──

export type SanctionLevel = 'WARNING' | 'REPORT_LIMIT' | 'LIMIT' | 'BAN'
export interface Sanction {
  id: string
  level: SanctionLevel
  cause: 'MANNER' | 'ILLEGAL' | 'FALSE_REPORT'
  reasons: string[]
  targetLabel: string | null
  explanation: string
  /** AI 가 정했는지 — 이의신청하면 사람이 다시 본다 */
  byAi: boolean
  startsAt: string
  endsAt: string | null
  canceledAt: string | null
  appeal: 'OPEN' | 'KEPT' | 'ACCEPTED' | null
  appealText: string | null
  appealReply: string | null
  canAppeal: boolean
  appealUntil: string
}
export const fetchMySanctions = (signal?: AbortSignal) => apiGet<Sanction[]>('/api/sanctions/mine', { signal })
export const appealSanction = (id: string, text: string) => apiSend<Sanction>(`/api/sanctions/${id}/appeal`, 'POST', { text })

// ── 약관 ──

export const agreeTerms = (version: string) => apiSend<MeView>('/api/auth/me/terms', 'PUT', { version }) as Promise<MeView>

/** 비매너 신고를 AI 대신 사람이 보게 하려면 false */
export const saveAiJudge = (ok: boolean) => apiSend<MeView>('/api/auth/me/ai-judge', 'PUT', { ok }) as Promise<MeView>

// ── 관리자 ──

export interface EvidenceLine {
  who: 'REPORTED' | 'REPORTER' | 'OTHER'
  at: string | null
  text: string
}
export interface ReviewReport {
  id: string
  targetType: SafetyTarget
  targetId: string
  against: Against
  label: string | null
  /** 고를 수 있는 사유 전부 — reported 가 신고한 것 */
  reasons: (ReportReason & { check: string | null; reported: boolean })[]
  detail: string | null
  /** 신고할 때의 내용 (그 뒤에 고치거나 지워도 남는다) */
  evidence: { facts: string[]; lines: EvidenceLine[]; visitAgreed: boolean; silentDays: number } | null
  images: { id: string; fromTarget: boolean }[]
  track: 'AI' | 'ADMIN'
  aiNote: string | null
  reporterName: string
  reporterFalseReports: number
  reportedName: string
  reportedCount: number
  history: { level: SanctionLevel; reasons: string[]; startsAt: string; endsAt: string | null }[]
  createdAt: string
}
export interface Verdict {
  outcome: Exclude<ReportStatus, 'OPEN'>
  reasons?: string[]
  level?: SanctionLevel
  days?: number | null
  explanation?: string | null
  basis?: string | null
  takeDown?: boolean
}
export interface AdminSanction {
  memberName: string
  basis: string | null
  appealedAt: string | null
  sanction: Sanction
}
export const fetchReports = (signal?: AbortSignal) => apiGet<ReviewReport[]>('/api/reports', { signal })
export const handleReport = (id: string, verdict: Verdict) => apiSend<null>(`/api/reports/${id}/handle`, 'POST', verdict)
export const fetchReportImage = (id: string, signal?: AbortSignal) => apiBlob(`/api/reports/images/${id}`, signal)
export const fetchAppeals = (signal?: AbortSignal) => apiGet<AdminSanction[]>('/api/sanctions/appeals', { signal })
export const fetchSanctions = (signal?: AbortSignal) => apiGet<AdminSanction[]>('/api/sanctions', { signal })
export const answerSanction = (id: string, accept: boolean, reply: string) => apiSend<null>(`/api/sanctions/${id}/answer`, 'POST', { accept, reply })
