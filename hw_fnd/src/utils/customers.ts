import type { Customer, CustomerStage } from '../api/platform'

/** 고객관리의 단계 — 관심 → 대화 → 방문 → 가격 제안 → 거래 끝 */
export const STAGES: readonly { key: string; label: string; stages: readonly CustomerStage[] }[] = [
  { key: 'like', label: '관심', stages: ['LIKED', 'SENT'] },
  { key: 'talk', label: '대화', stages: ['TALK'] },
  { key: 'visit', label: '방문', stages: ['VISIT'] },
  { key: 'offer', label: '가격 제안', stages: ['OFFER'] },
  { key: 'done', label: '거래 끝', stages: ['DONE'] },
]

export const STAGE_NAME: Record<CustomerStage, string> = { LIKED: '관심 누름', SENT: '답 기다림', TALK: '대화 중', VISIT: '방문 약속', OFFER: '가격 제안', DONE: '거래 끝' }

/** 단계와 매물로 거르기. 비우면 모두 */
export function customersIn(all: Customer[], stage: string | null, listingId: string | null): Customer[] {
  const stages = STAGES.find((s) => s.key === stage)?.stages
  return all.filter((c) => (!stages || stages.includes(c.stage)) && (!listingId || c.listing.id === listingId))
}

/** 관심만 누른 손님에게 처음 건네는 말 — 고쳐서 보낸다 */
export function greeting(title: string): string {
  return `안녕하세요, 관심 가져 주신 ‘${title}’ 매물이에요. 궁금한 점이 있거나 보러 오고 싶으시면 편하게 말씀해 주세요.`
}
