import type { CalEvent } from '../components/EventCalendar'

/** 그날(day) 걸쳐 있는 일정의 대상들 — 겹치는 대상은 한 번만 */
export function itemsOn<T>(events: CalEvent<T>[], day: string): T[] {
  const seen = new Set<T>()
  for (const e of events) if (e.start <= day && day <= e.end) seen.add(e.item)
  return [...seen]
}
