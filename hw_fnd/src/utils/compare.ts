/** 관심 비교 — 나란히 놓은 것들 가운데 무엇이 가장 싼지·가까운지·급한지 */

export interface CompareFacts {
  key: string
  /** 견줄 수 있는 것끼리만 — 매매는 매매끼리, 전세는 전세끼리 */
  group: string
  /** 만원 */
  price: number | null
  /** 전용 ㎡ */
  area: number | null
  /** 다니는 곳까지 (분) */
  minutes: number | null
  /** 마감 yyyy-MM-dd */
  due: string | null
}

export type CompareTag = 'cheap' | 'near' | 'wide' | 'soon'
export const TAG_LABEL: Record<CompareTag, string> = { cheap: '가장 싸요', near: '가장 가까워요', wide: '가장 넓어요', soon: '마감이 가장 가까워요' }

/** 둘 이상을 견줘 하나만 앞설 때 그것에 이름표를 붙인다 — 값이 같은 것이 둘이면 아무것도 아니다 */
export function compareTags(items: readonly CompareFacts[], today: string): Map<string, CompareTag[]> {
  const tags = new Map<string, CompareTag[]>()
  const best = (list: readonly CompareFacts[], tag: CompareTag, value: (i: CompareFacts) => number | null) => {
    const known = list.flatMap((i) => {
      const v = value(i)
      return v == null ? [] : [{ key: i.key, v }]
    })
    if (known.length < 2) return
    const min = Math.min(...known.map((k) => k.v))
    const top = known.filter((k) => k.v === min)
    if (top.length === 1) tags.set(top[0].key, [...(tags.get(top[0].key) ?? []), tag])
  }
  for (const group of new Set(items.map((i) => i.group))) {
    best(items.filter((i) => i.group === group), 'cheap', (i) => i.price)
  }
  best(items, 'near', (i) => i.minutes)
  best(items, 'wide', (i) => (i.area == null ? null : -i.area))
  best(items, 'soon', (i) => (i.due && i.due >= today ? Date.parse(i.due) : null))
  return tags
}
