import type { Presale, RentalNoticeDetail } from '../api/client'
import { formatAreaText } from './area'
import { moveInText } from './presaleFilters'

/** 목록에 없는 것(LH 공고의 주소·세대수·입주)을 공고 원문(d)의 단지로 채운 것 */
export function presaleFacts(p: Presale, d: RentalNoticeDetail | null) {
  const complexes = (d?.complexes ?? []).filter((c) => c.name || c.address)
  const located = complexes.find((c) => c.address)
  return {
    complexes,
    located,
    address: p.address ?? located?.address ?? null,
    households: p.totalHouseholds ?? (complexes.reduce((sum, c) => sum + (c.totalHouseholds ?? 0), 0) || null),
    moveIn: moveInText(p.moveInMonth) ?? p.moveInMonth ?? distinct(complexes.map((c) => c.moveIn)),
    area: distinct(complexes.map((c) => c.exclusiveArea && formatAreaText(c.exclusiveArea))),
  }
}
export type PresaleFacts = ReturnType<typeof presaleFacts>

/** 단지마다 다른 값을 한 줄로 — 같은 값은 한 번만, 없으면 null */
function distinct(values: (string | null)[]): string | null {
  return [...new Set(values.filter((v): v is string => !!v))].join(', ') || null
}
