/** 다음에 볼 것을 미리 받아 두는 곳 — 추천을 넘겼을 때 바로 보이게. 한 번 쓰면 버린다 */
const held = new Map<string, Promise<unknown>>()
/** 넘기지 않고 떠나면 남으므로 오래된 것부터 버린다 */
const MAX = 6

export function fetchAhead(key: string, load: () => Promise<unknown>) {
  if (held.has(key)) return
  const p = load()
  p.catch(() => held.delete(key)) // 못 받았으면 열 때 다시
  held.set(key, p)
  if (held.size > MAX) held.delete([...held.keys()][0])
}

/** 미리 받아 둔 것이 있으면 그것으로, 없으면 지금 받는다 */
export function takeAhead<T>(key: string, load: () => Promise<T>): Promise<T> {
  const p = held.get(key) as Promise<T> | undefined
  held.delete(key)
  return p ?? load()
}
