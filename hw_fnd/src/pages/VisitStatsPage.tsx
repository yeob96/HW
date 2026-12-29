import { useState } from 'react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { type PageStat, type VisitDay, type VisitStats, fetchVisitStats } from '../api/visits'
import { ApiProblem } from '../components/ApiProblem'
import { AdminTabs } from '../components/admin/AdminTabs'
import { Empty, Loading, LoginGate, Notes, Page, Stat } from '../components/platform/PageParts'
import { cardBox, mutedText } from '../components/platform/styles'
import { useCurrentUser } from '../store/authStore'
import { useLoad } from '../utils/useLoad'
import { changeText, fillDays, stayText } from '../utils/visit'
import { PAGES, sourcesByName } from '../utils/visitPages'

const PERIODS = [
  { days: 1, label: '오늘' },
  { days: 7, label: '7일' },
  { days: 30, label: '30일' },
  { days: 90, label: '90일' },
]
const DEVICE = { PHONE: '휴대폰', TABLET: '태블릿', PC: 'PC' } as Record<string, string>
const count = (n: number) => n.toLocaleString()
const percent = (part: number, whole: number) => (whole > 0 ? `${Math.round((part / whole) * 100)}%` : '–')
const average = (sum: number, n: number) => (n > 0 ? sum / n : 0)

/** 관리자 — 몇 명이 와서 어느 화면을 얼마나 오래 봤는지 */
export function VisitStatsPage() {
  const user = useCurrentUser()
  return (
    <Page title="방문 통계" summary="몇 명이 와서 어느 화면을 얼마나 오래 보는지 살펴봐요.">
      {user?.admin && <AdminTabs />}
      <LoginGate text="관리자로 로그인해 주세요.">{user?.admin ? <Board /> : <Empty>관리자만 볼 수 있어요.</Empty>}</LoginGate>
    </Page>
  )
}

const pill = (on: boolean) =>
  `cursor-pointer rounded-full border px-3.5 py-1.5 text-sm whitespace-nowrap ${on ? 'border-orange-500 bg-orange-500/10 font-semibold text-orange-700' : 'border-neutral-200 text-neutral-600 dark:border-neutral-700 dark:text-neutral-300'}`

function Board() {
  const [days, setDays] = useState(7)
  const { data, error, loading } = useLoad(`visits#${days}`, (signal) => fetchVisitStats(days, signal))
  return (
    <>
      <div role="group" aria-label="기간" className="flex flex-wrap gap-1.5">
        {PERIODS.map((p) => (
          <button key={p.days} type="button" aria-pressed={p.days === days} onClick={() => setDays(p.days)} className={pill(p.days === days)}>
            {p.label}
          </button>
        ))}
      </div>
      {error != null ? (
        <ApiProblem error={error} />
      ) : !data ? (
        <Loading />
      ) : data.firstDay == null ? (
        <Empty>아직 방문 기록이 없어요. 사이트에 올린 뒤 손님이 오면 여기에 쌓여요. 개발 PC(localhost)와 관리자의 방문은 세지 않아요.</Empty>
      ) : (
        <div className={`space-y-4 ${loading ? 'opacity-50' : ''}`}>
          <Figures data={data} />
          {data.from !== data.to && <Daily data={data} />}
          <Pages pages={data.pages} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Shares title="들어온 곳" note="그날 처음 연 화면으로 셈" all={sourcesByName(data.sources)} />
            <Shares title="쓰는 기기" all={data.devices.map((d) => ({ name: DEVICE[d.name] ?? d.name, visitors: d.visitors }))} />
          </div>
          <Notes
            notes={[
              '방문자는 브라우저마다 하루에 한 명으로 세요. 여러 날은 날마다 센 방문자를 더한 값이라, 이틀 온 사람은 2명이에요.',
              '머문 시간은 화면이 앞에 보이고 움직임이 있던 동안만 세요. 1분 넘게 움직이지 않으면 멈추고, 한 화면에 30분까지만 넣어요.',
              '지도에서 단지나 공고를 눌러 옆 창으로 본 시간은 그 지도 화면에 들어가요.',
              '관리자, 개발 PC(localhost), 검색 로봇, 브라우저에서 ‘추적 안 함’을 켠 사람은 빠져요. 실제 방문은 이보다 조금 많을 수 있어요.',
              '회원 정보와 IP 는 저장하지 않고, 1년이 지난 기록은 지워요.',
              ...(data.full ? [`오늘은 하루 한도(${count(data.dailyLimit)}번)에 닿아 그 뒤의 방문은 세지 못했어요.`] : []),
            ]}
          />
        </div>
      )}
    </>
  )
}

function Figures({ data: { total, before, from, to, firstDay } }: { data: VisitStats }) {
  const length = fillDays<VisitDay>([], from, to, firstDay, blank).length
  const stay = average(total.staySeconds, total.views)
  const perVisitor = average(total.views, total.visitors)
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
      <Stat label="방문자" value={`${count(total.visitors)}명`} note={[from !== to && `하루 평균 ${count(Math.round(average(total.visitors, length)))}명`, changeText(total.visitors, before?.visitors)].filter(Boolean).join(' · ')} />
      <Stat label="본 횟수" value={`${count(total.views)}번`} note={[`한 사람이 ${perVisitor.toFixed(1)}번`, changeText(total.views, before?.views)].filter(Boolean).join(' · ')} />
      <Stat label="한 화면에 머문 시간" value={stayText(stay)} note={changeText(stay, before && average(before.staySeconds, before.views))} />
      <Stat label="한 사람이 머문 시간" value={stayText(average(total.staySeconds, total.visitors))} note={changeText(average(total.staySeconds, total.visitors), before && average(before.staySeconds, before.visitors))} />
      <Stat label="한 화면만 보고 나감" value={percent(total.onePage, total.visitors)} note={`${count(total.onePage)}명`} />
      <Stat label="전에도 온 사람" value={percent(total.returning, total.visitors)} note={`${count(total.returning)}명`} />
    </div>
  )
}

const blank = (day: string): VisitDay => ({ day, views: 0, visitors: 0, staySeconds: 0 })

const SERIES = {
  visitors: { label: '방문자', of: (d: VisitDay) => d.visitors, text: (n: number) => `${count(n)}명` },
  views: { label: '본 횟수', of: (d: VisitDay) => d.views, text: (n: number) => `${count(n)}번` },
  stay: { label: '머문 시간', of: (d: VisitDay) => Math.round(average(d.staySeconds, d.views)), text: stayText },
}
type SeriesKey = keyof typeof SERIES
const monthDay = (day: string) => `${Number(day.slice(5, 7))}.${Number(day.slice(8))}`

function Daily({ data }: { data: VisitStats }) {
  const [key, setKey] = useState<SeriesKey>('visitors')
  const s = SERIES[key]
  const rows = fillDays(data.days, data.from, data.to, data.firstDay, blank).map((d) => ({ ...d, value: s.of(d) }))
  return (
    <section className={cardBox}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">날짜별 {s.label}</h2>
        <div role="group" aria-label="볼 것" className="flex rounded-lg border border-neutral-200 p-0.5 dark:border-neutral-700">
          {(Object.keys(SERIES) as SeriesKey[]).map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={k === key}
              onClick={() => setKey(k)}
              className={`cursor-pointer rounded-md px-2.5 py-1 text-xs ${k === key ? 'bg-orange-500/10 font-semibold text-orange-700' : 'text-neutral-500 dark:text-neutral-400'}`}
            >
              {SERIES[k].label}
            </button>
          ))}
        </div>
      </div>
      <div className="mt-3 h-52 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} margin={{ top: 4, right: 4, bottom: 0, left: 0 }} barCategoryGap="20%">
            <CartesianGrid stroke="rgba(148,163,184,0.2)" vertical={false} />
            <XAxis dataKey="day" tickFormatter={monthDay} tick={{ fontSize: 11, fill: '#94a3b8' }} tickLine={false} axisLine={{ stroke: 'rgba(148,163,184,0.35)' }} minTickGap={16} />
            <YAxis allowDecimals={false} width={key === 'stay' ? 58 : 36} tickFormatter={key === 'stay' ? stayText : count} tick={{ fontSize: 11, fill: '#94a3b8' }} tickLine={false} axisLine={false} />
            <Tooltip
              cursor={{ fill: 'rgba(148,163,184,0.15)' }}
              content={({ active, payload }) => {
                const d = active ? (payload?.[0]?.payload as VisitDay | undefined) : undefined
                return d ? (
                  <div className="rounded-lg border border-neutral-200 bg-white px-3 py-2 text-xs shadow-md dark:border-neutral-700 dark:bg-neutral-900">
                    <p className="font-semibold">{monthDay(d.day)}</p>
                    {(Object.keys(SERIES) as SeriesKey[]).map((k) => (
                      <p key={k} className="mt-0.5 flex justify-between gap-4 tabular-nums">
                        <span className="text-neutral-500 dark:text-neutral-400">{SERIES[k].label}</span>
                        {SERIES[k].text(SERIES[k].of(d))}
                      </p>
                    ))}
                  </div>
                ) : null
              }}
            />
            <Bar dataKey="value" fill="#ea580c" radius={[4, 4, 0, 0]} maxBarSize={36} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </section>
  )
}

const stayOf = (p: PageStat) => average(p.staySeconds, p.views)
const SORTS = {
  views: { label: '많이 본', by: (p: PageStat) => p.views },
  stay: { label: '오래 머문', by: stayOf },
  quick: { label: '금방 나간', by: (p: PageStat) => average(p.quick, p.views) },
  entries: { label: '처음 연', by: (p: PageStat) => p.entries },
}
type Sort = keyof typeof SORTS

function Pages({ pages }: { pages: PageStat[] }) {
  const [sort, setSort] = useState<Sort>('views')
  const rows = pages.toSorted((a, b) => SORTS[sort].by(b) - SORTS[sort].by(a) || b.views - a.views)
  const longest = Math.max(1, ...pages.map(stayOf))
  const cell = 'px-2 py-2 text-right tabular-nums whitespace-nowrap'
  /** 휴대폰에서는 화면 이름 아래 줄로 옮기는 칸 */
  const wide = `${cell} hidden sm:table-cell`
  return (
    <section className={cardBox}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">화면별</h2>
        <div role="group" aria-label="차례" className="flex rounded-lg border border-neutral-200 p-0.5 dark:border-neutral-700">
          {(Object.keys(SORTS) as Sort[]).map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={k === sort}
              onClick={() => setSort(k)}
              className={`cursor-pointer rounded-md px-2 py-1 text-xs whitespace-nowrap ${k === sort ? 'bg-orange-500/10 font-semibold text-orange-700' : 'text-neutral-500 dark:text-neutral-400'}`}
            >
              {SORTS[k].label}
            </button>
          ))}
        </div>
      </div>
      <table className="mt-3 w-full text-sm">
        <thead>
          <tr className={`border-b border-neutral-200 dark:border-neutral-700 ${mutedText}`}>
            <th className="py-2 pr-2 text-left font-normal">화면</th>
            <th className={`${cell} font-normal`}>본 횟수</th>
            <th className={`${wide} font-normal`}>방문자</th>
            <th className={`${cell} font-normal`}>평균 머문 시간</th>
            <th className={`${wide} font-normal`}>10초 안에 나감</th>
            <th className={`${wide} pr-0 font-normal`}>처음 연 화면</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((p) => (
            <tr key={p.page} className="border-b border-neutral-100 last:border-0 dark:border-neutral-800">
              <th scope="row" className="py-2 pr-2 text-left font-medium break-keep">
                {PAGES[p.page] ?? '그 밖의 화면'}
                <span className={`block font-normal sm:hidden ${mutedText}`}>
                  {count(p.visitors)}명 · 금방 나감 {percent(p.quick, p.views)}
                </span>
              </th>
              <td className={cell}>{count(p.views)}</td>
              <td className={wide}>{count(p.visitors)}</td>
              <td className={cell}>
                {stayText(stayOf(p))}
                <span aria-hidden className="mt-1 ml-auto block h-1 w-20 rounded-full bg-neutral-500/15 sm:w-28">
                  <span className="block h-full rounded-full bg-[#ea580c]" style={{ width: `${(stayOf(p) / longest) * 100}%` }} />
                </span>
              </td>
              <td className={wide}>{percent(p.quick, p.views)}</td>
              <td className={`${wide} pr-0`}>{count(p.entries)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}

function Shares({ title, note, all }: { title: string; note?: string; all: { name: string; visitors: number }[] }) {
  const sum = all.reduce((n, s) => n + s.visitors, 0)
  return (
    <section className={cardBox}>
      <h2 className="text-sm font-semibold">
        {title} {note && <span className={`font-normal ${mutedText}`}>{note}</span>}
      </h2>
      <ul className="mt-3 space-y-2.5 text-sm">
        {all.slice(0, 10).map((s) => (
          <li key={s.name}>
            <p className="flex justify-between gap-3">
              <span className="min-w-0 truncate">{s.name}</span>
              <span className="shrink-0 tabular-nums">
                {count(s.visitors)}명 <span className={mutedText}>{percent(s.visitors, sum)}</span>
              </span>
            </p>
            <span aria-hidden className="mt-1 block h-1.5 rounded-full bg-neutral-500/15">
              <span className="block h-full rounded-full bg-[#ea580c]" style={{ width: `${(s.visitors / Math.max(1, sum)) * 100}%` }} />
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}
