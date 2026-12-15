/** 면적 표시 — ㎡ 옆에 평을 붙인다 ("84.9㎡ (26평)"). 1평 = 3.3058㎡ */

const SQM_PER_PYEONG = 3.3058

/** ㎡ → 평 숫자 글자. 10평 넘으면 정수, 작으면 소수 한 자리 ("26" · "5.4") */
export function pyeongOf(sqm: number): string {
  const p = sqm / SQM_PER_PYEONG
  return p >= 10 ? Math.round(p).toLocaleString('ko-KR') : p.toLocaleString('ko-KR', { maximumFractionDigits: 1 })
}

/** ㎡ → "84.9㎡ (26평)". digits 는 ㎡ 소수 자리 (기본 1) */
export function formatArea(sqm: number, digits = 1): string {
  return `${sqm.toLocaleString('ko-KR', { maximumFractionDigits: digits })}㎡ (${pyeongOf(sqm)}평)`
}

/** ㎡ 범위 → "59~85㎡ (18~26평)" — 끝이 없으면 한쪽만 ("85㎡ (26평) 넘게"는 부르는 쪽에서) */
export function formatAreaRange(min: number, max: number, digits = 1): string {
  const f = (v: number) => v.toLocaleString('ko-KR', { maximumFractionDigits: digits })
  if (f(min) === f(max)) return formatArea(min, digits)
  return `${f(min)}~${f(max)}㎡ (${pyeongOf(min)}~${pyeongOf(max)}평)`
}

/**
 * 공공 API 의 면적 글자("21.83~36.7", "59.81", "084.9900") → "21.83~36.7㎡ (7~11평)".
 * 숫자를 못 읽으면 받은 글자에 ㎡ 만 붙인다
 */
export function formatAreaText(text: string): string {
  const nums = (text.match(/\d+(?:\.\d+)?/g) ?? []).map(Number).filter((n) => n > 0)
  if (nums.length === 0) return `${text}㎡`
  return formatAreaRange(Math.min(...nums), Math.max(...nums), 2)
}
