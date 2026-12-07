import type { CalTone } from '../components/EventCalendar'

/**
 * 임대 공급 유형별 색 — 갤러리(달력)의 띠 색과 검색 칸 유형 칩의 색을 같게 맞춘다.
 * 공공임대 유형(마이홈포털 공급유형)은 고정 — 검색 칸에도 이 순서로 늘 보인다(공고 없는 유형은 흐리게).
 * 처음 보는 유형은 고정 색과 겹치지 않는 남은 색에서 이름으로 골라 늘 같은 색이 되게.
 */
const FIXED: Record<string, CalTone> = {
  국민임대: 'blue',
  영구임대: 'violet',
  행복주택: 'green',
  매입임대: 'amber',
  전세임대: 'rose',
  장기전세: 'teal',
  '50년임대': 'indigo',
  통합공공임대: 'cyan',
  공공지원민간임대: 'fuchsia',
}
/** 고정 유형 — 검색 칸 칩 순서 */
export const RENTAL_TYPES = Object.keys(FIXED)
/** 고정 색과 겹치지 않는 남은 색 */
const SPARE: CalTone[] = ['lime', 'orange', 'pink', 'red', 'yellow']

export function rentalTypeTone(type: string | null | undefined): CalTone {
  if (!type) return 'gray'
  const fixed = FIXED[type]
  if (fixed) return fixed
  let h = 0
  for (const ch of type) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return SPARE[h % SPARE.length]
}
