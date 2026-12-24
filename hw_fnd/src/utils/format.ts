/** 만원 단위 금액을 "O억 O,OOO만원" 형태로 표시 */
export function formatManwon(manwon: number): string {
  const eok = Math.floor(manwon / 10000)
  const rest = Math.round(manwon % 10000)
  if (eok > 0 && rest > 0) return `${eok}억 ${rest.toLocaleString()}만원`
  if (eok > 0) return `${eok}억`
  return `${rest.toLocaleString()}만원`
}

/** 만원 단위 금액을 "O.O억원" 형태(소수점 첫째자리)로 축약 표시 */
export function formatManwonCompact(manwon: number): string {
  return `${(manwon / 10000).toFixed(1)}억원`
}

/** 만원 단위 금액을 "O.O억" 형태로 표시하되, 소수점이 .0이면 정수만 표시 (예: 0억, 7.5억) */
export function formatEokTick(manwon: number): string {
  const eok = manwon / 10000
  const rounded = eok.toFixed(1)
  return rounded.endsWith('.0') ? `${Math.round(eok)}억` : `${rounded}억`
}

/** 예산 슬라이더 눈금 표시: 0은 "0", 최대값은 상한 없음을 뜻하는 "O억+"로 표시 */
export function formatEokTickBound(manwon: number, rangeMaxManwon: number): string {
  if (manwon <= 0) return '0'
  if (manwon >= rangeMaxManwon) return `${formatEokTick(manwon)}+`
  return formatEokTick(manwon)
}

/**
 * min~max가 슬라이더 전체 범위(0~rangeMax)와 같으면 "전체"로 표시.
 * max만 rangeMax에 도달하면 상한이 없다는 뜻으로 "OO 초과"로 표시.
 */
export function formatRangeLabel(min: number, max: number, rangeMax: number, format: (v: number) => string): string {
  if (min <= 0 && max >= rangeMax) return '전체'
  const maxLabel = max >= rangeMax ? `${format(max)} 초과` : format(max)
  return `${format(min)} ~ ${maxLabel}`
}

/**
 * 예산 범위를 최소/최대 영역으로 나눠 표시하기 위한 값.
 * 0~rangeMax 전체면 isFull=true(전체로 표시), 최소/최대가 각각 한계에 닿으면
 * "최소금액 없음"/"최대금액 없음"으로 표시.
 */
export function formatBudgetBounds(
  min: number,
  max: number,
  rangeMax: number,
  format: (v: number) => string,
): { isFull: boolean; minLabel: string; maxLabel: string } {
  const isFull = min <= 0 && max >= rangeMax
  const minLabel = min <= 0 ? '최소금액 없음' : format(min)
  const maxLabel = max >= rangeMax ? '최대금액 없음' : format(max)
  return { isFull, minLabel, maxLabel }
}

export function formatDate(iso: string): string {
  const d = new Date(iso)
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`
}

/** 원 → "1억 2,345만원" */
export function formatWon(won: number | null): string {
  if (won == null) return '-'
  const manwon = Math.round(won / 10000)
  const eok = Math.floor(manwon / 10000)
  const rest = manwon % 10000
  if (eok > 0 && rest > 0) return `${eok}억 ${rest.toLocaleString()}만원`
  if (eok > 0) return `${eok}억원`
  return `${rest.toLocaleString()}만원`
}

/** yyyyMMddHHmm → "2026.12.01 14:00" */
export function formatBidTime(value: string | null): string {
  if (!value || value.length < 12) return value ?? '-'
  return `${value.slice(0, 4)}.${value.slice(4, 6)}.${value.slice(6, 8)} ${value.slice(8, 10)}:${value.slice(10, 12)}`
}

/** 인기 순위 기간 — yyyyMMdd 든 yyyy-MM-dd 든 "11.27 ~ 12.03" (하루면 "12.03"). 없으면 null */
export function formatDayRange(from: string | null, to: string | null): string | null {
  if (!from || !to) return null
  const md = (d: string) => {
    const s = d.replaceAll('-', '')
    return `${s.slice(4, 6)}.${s.slice(6, 8)}`
  }
  return from === to ? md(to) : `${md(from)} ~ ${md(to)}`
}

/** 글·기사가 나온 지 얼마나 됐는지 — "3분 전" · "2일 전", 일주일이 넘으면 날짜 */
export function timeAgo(iso: string) {
  const sec = Math.max(0, (Date.now() - Date.parse(iso)) / 1000)
  if (sec < 60) return '방금'
  if (sec < 3600) return `${Math.floor(sec / 60)}분 전`
  if (sec < 86400) return `${Math.floor(sec / 3600)}시간 전`
  if (sec < 86400 * 7) return `${Math.floor(sec / 86400)}일 전`
  return new Date(iso).toLocaleDateString('ko-KR')
}
