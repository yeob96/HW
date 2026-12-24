import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { EmptyResult } from './ListTemplate'

/**
 * 갤러리(달력) 보기 — 청약홈 "갤러리보기" 처럼 한 달을 칸으로 펼치고 날마다 일정을 띠로 얹는다.
 *  - 하루짜리 일정(분양 공고·접수일·발표)은 그날 칸에 짧은 띠
 *  - 여러 날 일정(임대 공고 게시~마감)은 시작일부터 끝날까지 이어지는 긴 띠 (주가 바뀌면 다음 줄로 이어짐)
 * 한 주에 띠가 많으면 maxLanes 줄까지만 보이고 나머지는 날마다 "+N" — 칸을 누르면 그날 일정을 아래에 펼친다(onSelect).
 */

export type CalTone = 'gray' | 'blue' | 'green' | 'orange' | 'violet' | 'amber' | 'rose' | 'teal' | 'indigo' | 'cyan' | 'fuchsia' | 'lime' | 'pink' | 'red' | 'yellow'

export interface CalEvent<T> {
  id: string
  /** 같은 공고의 여러 일정(분양 접수일들)을 묶는 키 — 하나에 마우스를 올리면 함께 밝힌다. 없으면 id */
  group?: string
  /** YYYY-MM-DD */
  start: string
  /** YYYY-MM-DD (하루짜리면 start 와 같게) */
  end: string
  label: string
  /** 띠 앞 동그라미 안의 한 글자 (민·공) */
  badge?: string
  tone: CalTone
  href?: string | null
  title?: string
  item: T
}

/** 띠(옅은 바탕·진한 글씨), 마우스를 올린 띠(hot — 한 단계 진한 바탕), 점(진한 바탕) — 다크 모드는 dark-palette.css 가 색 변수를 바꿔 끼운다 */
const TONE: Record<CalTone, { bar: string; hot: string; dot: string }> = {
  gray: { bar: 'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300', hot: 'bg-neutral-300 text-neutral-900 dark:bg-neutral-600 dark:text-white', dot: 'bg-neutral-500 text-white' },
  blue: { bar: 'bg-sky-50 text-sky-800', hot: 'bg-sky-200 text-sky-900', dot: 'bg-sky-600 text-white' },
  green: { bar: 'bg-emerald-50 text-emerald-800', hot: 'bg-emerald-200 text-emerald-900', dot: 'bg-emerald-600 text-white' },
  orange: { bar: 'bg-orange-50 text-orange-800', hot: 'bg-orange-200 text-orange-900', dot: 'bg-orange-500 text-white' },
  violet: { bar: 'bg-violet-50 text-violet-800', hot: 'bg-violet-200 text-violet-900', dot: 'bg-violet-600 text-white' },
  amber: { bar: 'bg-amber-50 text-amber-800', hot: 'bg-amber-200 text-amber-900', dot: 'bg-amber-500 text-white' },
  rose: { bar: 'bg-rose-50 text-rose-800', hot: 'bg-rose-200 text-rose-900', dot: 'bg-rose-600 text-white' },
  teal: { bar: 'bg-teal-50 text-teal-800', hot: 'bg-teal-200 text-teal-900', dot: 'bg-teal-600 text-white' },
  indigo: { bar: 'bg-indigo-50 text-indigo-800', hot: 'bg-indigo-200 text-indigo-900', dot: 'bg-indigo-600 text-white' },
  cyan: { bar: 'bg-cyan-50 text-cyan-800', hot: 'bg-cyan-200 text-cyan-900', dot: 'bg-cyan-600 text-white' },
  fuchsia: { bar: 'bg-fuchsia-50 text-fuchsia-800', hot: 'bg-fuchsia-200 text-fuchsia-900', dot: 'bg-fuchsia-600 text-white' },
  lime: { bar: 'bg-lime-50 text-lime-800', hot: 'bg-lime-200 text-lime-900', dot: 'bg-lime-500 text-white' },
  pink: { bar: 'bg-pink-50 text-pink-800', hot: 'bg-pink-200 text-pink-900', dot: 'bg-pink-500 text-white' },
  red: { bar: 'bg-red-50 text-red-800', hot: 'bg-red-200 text-red-900', dot: 'bg-red-600 text-white' },
  yellow: { bar: 'bg-yellow-50 text-yellow-800', hot: 'bg-yellow-200 text-yellow-900', dot: 'bg-yellow-500 text-white' },
}

const WEEKDAYS = ['월', '화', '수', '목', '금']

export function EventCalendar<T>({
  events,
  today,
  selected,
  onSelect,
  legend,
  maxLanes = 4,
}: {
  events: CalEvent<T>[]
  today: string
  selected: string | null
  onSelect: (day: string | null) => void
  legend?: { tone: CalTone; badge?: string; label: string }[]
  maxLanes?: number
}) {
  const [month, setMonth] = useState(today.slice(0, 7))
  // 마우스를 올린 일정 — 주를 넘어 이어진 같은 공고의 띠를 함께 밝힌다
  const [hot, setHot] = useState<string | null>(null)
  const year = Number(month.slice(0, 4))
  const mon = Number(month.slice(5, 7))

  const weeks = useMemo(() => buildWeeks(month, events, maxLanes), [month, events, maxLanes])

  // 좁은 화면에서는 열두 달이 한 줄에 다 안 들어온다 — 보고 있는 달이 보이게 그 줄만 옆으로 민다 (화면은 움직이지 않게 scrollIntoView 대신)
  const monthsRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const row = monthsRef.current
    const cur = row?.children[mon - 1] as HTMLElement | undefined
    if (row && cur) row.scrollLeft = cur.offsetLeft - row.offsetLeft - (row.clientWidth - cur.offsetWidth) / 2
  }, [mon])

  const go = (y: number, m: number) => {
    const d = new Date(Date.UTC(y, m - 1, 1))
    setMonth(d.toISOString().slice(0, 7))
  }

  return (
    <section aria-label="갤러리(달력) 보기" className="rounded-xl border border-neutral-200 dark:border-neutral-800">
      <div className="flex flex-wrap items-center gap-2 border-b border-neutral-200 px-3 py-2.5 dark:border-neutral-800">
        <button type="button" className={navBtn} aria-label="이전 달" onClick={() => go(year, mon - 1)}>
          ◀
        </button>
        <h3 className="min-w-28 text-center text-base font-bold text-neutral-900 dark:text-neutral-50">
          {year}년 {mon}월
        </h3>
        <button type="button" className={navBtn} aria-label="다음 달" onClick={() => go(year, mon + 1)}>
          ▶
        </button>
        <button
          type="button"
          className="rounded-md border border-neutral-200 px-2.5 py-1 text-xs font-medium text-neutral-700 hover:border-orange-400 dark:border-neutral-700 dark:text-neutral-200"
          onClick={() => {
            setMonth(today.slice(0, 7))
            onSelect(today)
          }}
        >
          오늘
        </button>
        {legend && (
          <ul className="ml-auto flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-neutral-600 dark:text-neutral-300">
            {legend.map((l) => (
              <li key={l.label} className="flex items-center gap-1">
                <ToneDot tone={l.tone}>{l.badge}</ToneDot>
                {l.label}
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* 1~12월 바로 가기 */}
      <div ref={monthsRef} className="flex gap-1 overflow-x-auto border-b border-neutral-200 px-3 py-1.5 [scrollbar-width:none] dark:border-neutral-800">
        {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => go(year, m)}
            aria-current={m === mon ? 'true' : undefined}
            className={`shrink-0 rounded-md px-2 py-0.5 text-xs ${
              m === mon ? 'bg-orange-500 font-semibold text-white' : 'text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100'
            }`}
          >
            {m}월
          </button>
        ))}
      </div>

      <div className="grid grid-cols-5 border-b border-neutral-200 text-center text-xs font-medium dark:border-neutral-800">
        {WEEKDAYS.map((w) => (
          <div key={w} className="py-1.5 text-neutral-500 dark:text-neutral-400">
            {w}
          </div>
        ))}
      </div>

      {weeks.map((w) => (
        <div
          key={w.days[0]}
          className="grid grid-cols-5 gap-y-0.5 border-b border-neutral-100 pb-1 last:border-b-0 dark:border-neutral-800/70"
          style={{ gridTemplateRows: `1.75rem repeat(${maxLanes}, 1.375rem) 1.125rem` }}
        >
          {w.days.map((d, i) => {
            const inMonth = d.startsWith(month)
            const isSel = d === selected
            return (
              <button
                key={`bg-${d}`}
                type="button"
                aria-label={`${Number(d.slice(5, 7))}월 ${Number(d.slice(8))}일 일정 보기`}
                aria-pressed={isSel}
                onClick={() => onSelect(isSel ? null : d)}
                style={{ gridColumn: i + 1, gridRow: '1 / -1' }}
                className={`border-l border-neutral-100 first:border-l-0 dark:border-neutral-800/70 ${
                  isSel ? 'bg-orange-50/80 ring-2 ring-inset ring-orange-400 dark:bg-orange-500/10' : inMonth ? 'hover:bg-neutral-50 dark:hover:bg-neutral-900' : 'bg-neutral-50/70 dark:bg-neutral-900/50'
                }`}
              />
            )
          })}
          {w.days.map((d, i) => {
            const inMonth = d.startsWith(month)
            const isToday = d === today
            return (
              <span
                key={`n-${d}`}
                style={{ gridColumn: i + 1, gridRow: 1 }}
                className={`pointer-events-none px-1.5 pt-1 text-xs text-neutral-700 dark:text-neutral-300 ${inMonth ? '' : 'opacity-40'}`}
              >
                <span className={isToday ? 'inline-flex size-5 items-center justify-center rounded-full bg-orange-500 font-bold text-white' : ''}>
                  {Number(d.slice(8))}
                </span>
              </span>
            )
          })}
          {w.segs.map((s) => {
            const tone = TONE[s.ev.tone]
            const shape = `${s.cutLeft ? 'rounded-l-none' : 'ml-0.5 rounded-l-md'} ${s.cutRight ? 'rounded-r-none' : 'mr-0.5 rounded-r-md'}`
            const key = s.ev.group ?? s.ev.id
            const isHot = hot === key
            const cls = `relative flex min-w-0 items-center gap-1 overflow-hidden px-1 text-[11px] leading-none transition-[background-color,box-shadow] duration-100 ${shape} ${
              isHot ? `${tone.hot} z-10 font-semibold shadow-md ring-2 ring-current ring-inset` : tone.bar
            }`
            const hover = {
              onMouseEnter: () => setHot(key),
              onMouseLeave: () => setHot((h) => (h === key ? null : h)),
              onFocus: () => setHot(key),
              onBlur: () => setHot((h) => (h === key ? null : h)),
            }
            const body = (
              <>
                {s.ev.badge && !s.cutLeft && <ToneDot tone={s.ev.tone}>{s.ev.badge}</ToneDot>}
                <span className="truncate">{s.ev.label}</span>
              </>
            )
            const style = { gridColumn: `${s.from + 1} / ${s.to + 2}`, gridRow: s.lane + 2 }
            const title = s.ev.title ?? s.ev.label
            return s.ev.href ? (
              <a key={s.key} href={s.ev.href} target="_blank" rel="noreferrer" title={title} style={style} className={cls} {...hover}>
                {body}
              </a>
            ) : (
              <button key={s.key} type="button" title={title} style={style} className={cls} onClick={() => onSelect(w.days[s.from])} {...hover}>
                {body}
              </button>
            )
          })}
          {w.more.map((n, i) =>
            n > 0 ? (
              <button
                key={`m-${w.days[i]}`}
                type="button"
                onClick={() => onSelect(w.days[i])}
                style={{ gridColumn: i + 1, gridRow: maxLanes + 2 }}
                className="relative px-1.5 text-left text-[11px] font-medium text-neutral-500 hover:text-orange-600 dark:text-neutral-400"
              >
                +{n}건
              </button>
            ) : null,
          )}
        </div>
      ))}
    </section>
  )
}

/** 달력에서 고른 날의 카드 목록 (children 은 <li> 들) */
export function DayCards({ day, children }: { day: string; children: ReactNode[] }) {
  return (
    <div className="mt-4">
      <p className="mb-2 text-sm font-semibold text-neutral-900 dark:text-neutral-50">
        {Number(day.slice(5, 7))}월 {Number(day.slice(8))}일 일정 <span className="font-normal text-neutral-500">{children.length}건</span>
      </p>
      {children.length > 0 ? <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{children}</ul> : <EmptyResult>이날은 일정이 없어요.</EmptyResult>}
    </div>
  )
}

const navBtn = 'rounded-md px-2 py-1 text-sm text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100'

/** 색 칩 — 고르면 버튼 바탕이 그 유형 색으로 칠해진다 (갤러리 띠 앞 동그라미와 같은 색, 임대 공급 유형 고르기) */
export function ToneChip({
  tone,
  active,
  onClick,
  disabled,
  title,
  children,
}: {
  tone: CalTone
  active: boolean
  onClick: () => void
  /** 지금 공고가 없는 유형 — 흐리게, 누를 수 없게 */
  disabled?: boolean
  title?: string
  children: ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      aria-pressed={active}
      className={`rounded-full border px-3 py-1 text-xs transition-colors ${
        active
          ? `${TONE[tone].dot} cursor-pointer border-transparent font-semibold`
          : disabled
            ? 'cursor-not-allowed border-dashed border-neutral-200 bg-transparent text-neutral-400 dark:border-neutral-700 dark:text-neutral-500'
            : 'cursor-pointer border-neutral-200 bg-white text-neutral-600 hover:border-neutral-400 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 dark:hover:border-neutral-500'
      }`}
    >
      {children}
    </button>
  )
}

/** 색 점 — 글자가 있으면 동그라미 안에 (민·공), 없으면 작은 점. 체크박스 옆 색 표시에도 쓴다 */
export function ToneDot({ tone, children }: { tone: CalTone; children?: string }) {
  if (!children) return <span aria-hidden className={`inline-block size-2.5 shrink-0 rounded-full ${TONE[tone].dot}`} />
  return <span className={`inline-flex size-3.5 shrink-0 items-center justify-center rounded-full text-[9px] font-bold leading-none ${TONE[tone].dot}`}>{children}</span>
}

interface Seg<T> {
  key: string
  ev: CalEvent<T>
  from: number
  to: number
  lane: number
  cutLeft: boolean
  cutRight: boolean
}

/** 달 칸 만들기 (월~금) — 주마다 그 주에 걸친 일정을 잘라 줄(lane)에 겹치지 않게 앉힌다.
 *  주말을 사이에 둔 긴 일정(금 → 월)은 다음 줄에서 이어진다. 주말에만 걸친 일정은 칸이 없어 안 보인다 */
function buildWeeks<T>(month: string, events: CalEvent<T>[], maxLanes: number) {
  const first = new Date(`${month}-01T00:00:00Z`)
  // 1일이 주말이면 첫 줄은 다음 월요일부터 (앞 달 평일만 있는 줄을 만들지 않게)
  const dow = first.getUTCDay()
  const start = new Date(first)
  start.setUTCDate(dow === 0 ? 2 : dow === 6 ? 3 : 2 - dow)
  const nextMonth = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 1))

  // 긴 일정을 먼저 앉혀야 띠가 끊기지 않는다
  const sorted = [...events].sort((a, b) => a.start.localeCompare(b.start) || b.end.localeCompare(a.end) || a.id.localeCompare(b.id))

  const weeks: { days: string[]; segs: Seg<T>[]; more: number[] }[] = []
  for (const cur = new Date(start); cur < nextMonth; cur.setUTCDate(cur.getUTCDate() + 7)) {
    const day = (offset: number) => {
      const d = new Date(cur)
      d.setUTCDate(d.getUTCDate() + offset)
      return d.toISOString().slice(0, 10)
    }
    const days = [0, 1, 2, 3, 4].map(day)
    const ws = days[0]
    const we = days[4]
    // 지난주 금요일 이전 · 다음 주 월요일 이후까지 걸쳐야 "이어지는" 띠 (주말에 시작·끝난 건 이어짐이 아니다)
    const prevSat = day(-2)
    const nextSun = day(6)
    const laneEnds: number[] = []
    const segs: Seg<T>[] = []
    const more = [0, 0, 0, 0, 0]
    for (const ev of sorted) {
      if (ev.end < ws || ev.start > we) continue
      const from = ev.start <= ws ? 0 : days.indexOf(ev.start)
      const to = ev.end >= we ? 4 : days.indexOf(ev.end)
      if (from < 0 || to < 0 || from > to) continue
      let lane = laneEnds.findIndex((end) => end < from)
      if (lane < 0) {
        lane = laneEnds.length
        laneEnds.push(to)
      } else laneEnds[lane] = to
      if (lane >= maxLanes) {
        for (let i = from; i <= to; i++) more[i]++
        continue
      }
      segs.push({ key: `${ev.id}-${ws}`, ev, from, to, lane, cutLeft: ev.start < prevSat, cutRight: ev.end > nextSun })
    }
    weeks.push({ days, segs, more })
  }
  return weeks
}
