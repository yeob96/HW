import { useEffect, useState } from 'react'
import { Bar, BarChart, CartesianGrid, Cell, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { ApiError, fetchBidRateStats, type BidRateGroup, type BidRateGroupBy, type BidRateStats } from '../api/client'

interface BidRateStatsChartProps {
  /** 시도를 주면 그 시도의 시군구별로 묶는다 */
  sdNm?: string
  /** 처음 보여줄 묶음 (기본 지역별) */
  defaultGroupBy?: BidRateGroupBy
  /** 처음 보여줄 기간(개월, 기본 6) */
  defaultMonths?: number
  /** 막대 수 (기본 12) */
  limit?: number
}

/** 어떤 조건의 응답인지 같이 둔다 — 조건이 바뀌면 이전 응답 대신 로딩을 보여준다 */
type Loaded = { key: string; status: 'error'; message: string } | { key: string; status: 'done'; data: BidRateStats }
type State = { status: 'loading' } | Loaded

const MONTH_OPTIONS = [3, 6, 12, 24]
const ACCENT = '#ea580c'
const ACCENT_SOFT = '#fdba74'

/**
 * 지역·용도별 낙찰가율 막대 차트 (노션 12/19). 감정가 대비 평균 낙찰가율을 막대로, 전체 평균을 점선으로 그린다.
 * 차트는 PriceTrendChart 처럼 recharts 를 쓴다.
 */
export function BidRateStatsChart({ sdNm, defaultGroupBy = 'region', defaultMonths = 6, limit = 12 }: BidRateStatsChartProps) {
  const [groupBy, setGroupBy] = useState<BidRateGroupBy>(defaultGroupBy)
  const [months, setMonths] = useState(defaultMonths)
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const key = `${groupBy}|${sdNm ?? ''}|${months}|${limit}`

  useEffect(() => {
    const controller = new AbortController()
    fetchBidRateStats({ groupBy, sdNm, months, limit }, controller.signal)
      .then((data) => setLoaded({ key, status: 'done', data }))
      .catch((e: unknown) => {
        if (controller.signal.aborted) return
        setLoaded({ key, status: 'error', message: e instanceof ApiError ? e.message : '낙찰가율 통계를 불러오지 못했습니다.' })
      })
    return () => controller.abort()
  }, [key, groupBy, sdNm, months, limit])

  const state: State = loaded && loaded.key === key ? loaded : { status: 'loading' }

  const data = state.status === 'done' ? state.data : null
  const groups = (data?.groups ?? []).filter((g) => g.avgRatePct != null)
  const height = Math.max(160, groups.length * 30 + 40)

  return (
    <section className="rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-800/40">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
            {groupBy === 'region' ? (sdNm ? `${sdNm} 시군구별` : '지역별') : '용도별'} 낙찰가율
          </h3>
          <p className="mt-0.5 text-xs text-neutral-400 dark:text-neutral-500">
            {data ? data.basis : '감정가 대비 낙찰가율 · 개찰일 기준'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex rounded-lg border border-neutral-200 p-0.5 dark:border-neutral-700" role="group" aria-label="묶는 기준">
            <ToggleButton active={groupBy === 'region'} onClick={() => setGroupBy('region')}>
              지역별
            </ToggleButton>
            <ToggleButton active={groupBy === 'usage'} onClick={() => setGroupBy('usage')}>
              용도별
            </ToggleButton>
          </div>
          <select
            value={months}
            onChange={(e) => setMonths(Number(e.target.value))}
            aria-label="기간"
            className="cursor-pointer rounded-lg border border-neutral-200 bg-white px-2 py-1 text-xs text-neutral-700 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200"
          >
            {MONTH_OPTIONS.map((m) => (
              <option key={m} value={m}>
                최근 {m}개월
              </option>
            ))}
          </select>
        </div>
      </div>

      {data && data.overall.soldCount > 0 && (
        <p className="mt-3 text-xs text-neutral-500 dark:text-neutral-400">
          전체 낙찰 <span className="font-semibold text-neutral-800 dark:text-neutral-100">{data.overall.soldCount.toLocaleString()}건</span>
          {data.overall.avgRatePct != null && (
            <>
              {' '}· 평균 <span className="font-semibold text-orange-600 dark:text-orange-400">{data.overall.avgRatePct.toFixed(1)}%</span>
            </>
          )}
          {data.overall.medianRatePct != null && <> · 중앙값 {data.overall.medianRatePct.toFixed(1)}%</>}
          {data.overall.sellRatePct != null && <> · 낙찰률 {data.overall.sellRatePct.toFixed(1)}%</>}
          {data.overall.avgFailedCount != null && <> · 평균 유찰 {data.overall.avgFailedCount.toFixed(1)}회</>}
        </p>
      )}

      {state.status === 'loading' && (
        <div className="mt-4 h-40 animate-pulse rounded-lg bg-neutral-100 dark:bg-neutral-700/60" aria-busy="true" />
      )}

      {state.status === 'error' && <p className="mt-4 text-sm text-neutral-500 dark:text-neutral-400">{state.message}</p>}

      {state.status === 'done' && groups.length === 0 && (
        <p className="mt-4 rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-6 text-center text-sm text-neutral-500 dark:border-neutral-700 dark:bg-neutral-800/60 dark:text-neutral-400">
          최근 {months}개월 동안 낙찰된 결과가 없습니다.
        </p>
      )}

      {state.status === 'done' && groups.length > 0 && (
        <div className="mt-3 w-full" style={{ height }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={groups} layout="vertical" margin={{ top: 4, right: 40, bottom: 0, left: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.25)" horizontal={false} />
              <XAxis
                type="number"
                domain={[0, (max: number) => Math.max(100, Math.ceil(max / 10) * 10)]}
                tick={{ fontSize: 11, fill: '#94a3b8' }}
                axisLine={false}
                tickLine={false}
                tickFormatter={(v) => `${v}%`}
              />
              <YAxis
                type="category"
                dataKey="key"
                width={96}
                tick={{ fontSize: 12, fill: '#94a3b8' }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip cursor={{ fill: 'rgba(148,163,184,0.12)' }} content={({ active, payload }) => (
                <GroupTooltip active={active} group={payload?.[0]?.payload as BidRateGroup | undefined} />
              )} />
              {data?.overall.avgRatePct != null && (
                <ReferenceLine x={data.overall.avgRatePct} stroke="#94a3b8" strokeDasharray="4 4" />
              )}
              <Bar
                dataKey="avgRatePct"
                radius={[0, 4, 4, 0]}
                barSize={16}
                label={{ position: 'right', fontSize: 11, fill: '#94a3b8', formatter: (v: unknown) => `${Number(v).toFixed(1)}%` }}
              >
                {groups.map((g) => (
                  // 표본이 5건 미만이면 옅게 — 평균이 흔들리기 쉽다
                  <Cell key={g.key} fill={g.soldCount < 5 ? ACCENT_SOFT : ACCENT} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}

      {state.status === 'done' && groups.length > 0 && (
        <p className="mt-2 text-xs text-neutral-400 dark:text-neutral-500">
          점선은 전체 평균, 옅은 막대는 낙찰 5건 미만입니다.
        </p>
      )}
    </section>
  )
}

function GroupTooltip({ active, group }: { active?: boolean; group?: BidRateGroup }) {
  if (!active || !group) return null
  return (
    <div className="rounded-lg border border-neutral-200 bg-white px-3 py-2 text-xs shadow-sm dark:border-neutral-700 dark:bg-neutral-800">
      <p className="font-semibold text-neutral-900 dark:text-neutral-100">{group.key}</p>
      <dl className="mt-1 grid grid-cols-[auto_auto] gap-x-3 gap-y-0.5 text-neutral-600 dark:text-neutral-300">
        <dt>평균 낙찰가율</dt>
        <dd className="text-right font-semibold text-orange-600 dark:text-orange-400">{fmtPct(group.avgRatePct)}</dd>
        <dt>중앙값</dt>
        <dd className="text-right">{fmtPct(group.medianRatePct)}</dd>
        <dt>낙찰</dt>
        <dd className="text-right">
          {group.soldCount.toLocaleString()} / {group.resultCount.toLocaleString()}건
        </dd>
        <dt>낙찰률</dt>
        <dd className="text-right">{fmtPct(group.sellRatePct)}</dd>
        <dt>평균 유찰</dt>
        <dd className="text-right">{group.avgFailedCount == null ? '-' : `${group.avgFailedCount.toFixed(1)}회`}</dd>
      </dl>
    </div>
  )
}

function ToggleButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={[
        'cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium',
        active
          ? 'bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900'
          : 'text-neutral-500 hover:text-neutral-800 dark:text-neutral-400 dark:hover:text-neutral-200',
      ].join(' ')}
    >
      {children}
    </button>
  )
}

function fmtPct(value: number | null): string {
  return value == null ? '-' : `${value.toFixed(1)}%`
}
