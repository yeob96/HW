import type { CalTone } from '../components/EventCalendar'

/**
 * 임대 공급 유형별 색 — 갤러리(달력)의 띠 색과 검색 칸 유형 체크박스의 점 색을 같게 맞춘다.
 * 자주 나오는 유형은 고정, 처음 보는 유형은 남은 색을 이름으로 골라 늘 같은 색이 되게.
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
const SPARE: CalTone[] = ['lime', 'orange', 'fuchsia', 'cyan', 'indigo', 'teal']

export function rentalTypeTone(type: string | null | undefined): CalTone {
  if (!type) return 'gray'
  const fixed = FIXED[type]
  if (fixed) return fixed
  let h = 0
  for (const ch of type) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return SPARE[h % SPARE.length]
}
