/** 이만큼 움직임이 없으면(ms) 자리를 비운 것으로 보고 그 뒤는 세지 않는다 */
export const IDLE_MS = 60_000

/** 머문 시간 — 화면이 보이고, 마지막으로 움직인 지 1분이 안 된 동안만 센다 */
export class StayClock {
  private total = 0
  private last: number
  private shown: boolean

  constructor(now: number, shown: boolean) {
    this.last = now
    this.shown = shown
  }

  /** 마우스·터치·스크롤·글자 */
  active(now: number) {
    this.total = this.ms(now)
    this.last = now
  }

  /** 다른 탭으로 갔거나 돌아왔다 */
  show(now: number, shown: boolean) {
    this.active(now)
    this.shown = shown
  }

  seconds(now: number) {
    return Math.round(this.ms(now) / 1000)
  }

  private ms(now: number) {
    return this.total + (this.shown ? Math.min(Math.max(now - this.last, 0), IDLE_MS) : 0)
  }
}

export interface Visitor {
  /** 이 날짜(한국 시간)에만 쓰는 번호 */
  day: string
  id: string
  /** 이 브라우저로 전에도 온 적이 있다 */
  returning: boolean
}

/**
 * 오늘의 방문자 — 저장해 둔 것이 오늘 것이면 그대로, 아니면 번호를 새로 만든다. 어제 번호는 버리므로 날짜를 넘어 이을 수 없다
 * @returns entry 오늘 처음 여는 화면인지
 */
export function visitorOn(day: string, saved: Visitor | null, newId: () => string): { visitor: Visitor; entry: boolean } {
  if (saved?.day === day && saved.id) return { visitor: saved, entry: false }
  return { visitor: { day, id: newId(), returning: saved?.day != null }, entry: true }
}

/** 들어온 곳의 도메인 — 주소에 utm_source 가 있으면 그것을 먼저. 우리 사이트 안이거나 모르면 null */
export function sourceOf(referrer: string, search: string, ownHost: string): string | null {
  const tagged = new URLSearchParams(search).get('utm_source')?.trim().toLowerCase()
  if (tagged && /^[a-z0-9.-]{1,60}$/.test(tagged)) return tagged
  try {
    const host = new URL(referrer).hostname.toLowerCase().replace(/^(www|m)\./, '')
    return host && host.length <= 60 && host !== ownHost.toLowerCase().replace(/^(www|m)\./, '') ? host : null
  } catch {
    return null
  }
}

/** 머문 시간을 말로 — "45초", "3분 20초", "1시간 5분" */
export function stayText(seconds: number): string {
  const s = Math.round(seconds)
  if (s < 60) return `${s}초`
  if (s < 3600) return s % 60 ? `${Math.floor(s / 60)}분 ${s % 60}초` : `${s / 60}분`
  const m = Math.round(s / 60)
  return m % 60 ? `${Math.floor(m / 60)}시간 ${m % 60}분` : `${m / 60}시간`
}

/** 앞 기간과 견준 변화 — "▲ 12%". 앞이 0 이거나 없으면 null */
export function changeText(now: number, before: number | null | undefined): string | null {
  if (!before) return null
  const pct = Math.round(((now - before) / before) * 100)
  return pct === 0 ? '앞 기간과 같음' : `앞 기간보다 ${pct > 0 ? '▲' : '▼'} ${Math.abs(pct)}%`
}

/** 빈 날도 0 으로 채운다 — 세기 시작한 날보다 앞은 뺀다 */
export function fillDays<T extends { day: string }>(days: T[], from: string, to: string, first: string | null, zero: (day: string) => T): T[] {
  const byDay = new Map(days.map((d) => [d.day, d]))
  const out: T[] = []
  const start = first && first > from ? first : from
  for (let t = Date.parse(`${start}T00:00:00Z`); t <= Date.parse(`${to}T00:00:00Z`); t += 86_400_000) {
    const day = new Date(t).toISOString().slice(0, 10)
    out.push(byDay.get(day) ?? zero(day))
  }
  return out
}
