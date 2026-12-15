import { useEffect, useState } from 'react'
import { ApiError, fetchMarketCompare, type MarketCompare } from '../api/client'
import { formatWon } from '../utils/format'
import { formatArea, formatAreaRange } from '../utils/area'

interface MarketComparePanelProps {
  onbidCltrno: string | number
  /** 비교 거래를 몇 건까지 보여줄지 (기본 5) */
  maxComparables?: number
}

/** 어떤 물건의 응답인지 같이 둔다 — 물건이 바뀌면 이전 응답 대신 로딩을 보여준다 */
type Loaded = { key: string; status: 'error'; message: string } | { key: string; status: 'done'; data: MarketCompare }
type State = { status: 'loading' } | Loaded

/** 시세 비교를 못 할 때 사유 위에 붙일 짧은 제목 */
const REASON_TITLE: Record<string, string> = {
  NOT_APPLICABLE: '시세 비교 대상이 아닙니다',
  NO_AREA: '면적 정보가 없습니다',
  NO_REGION: '지역을 알 수 없습니다',
  INSUFFICIENT: '비슷한 거래가 부족합니다',
  NOT_CONFIGURED: '실거래가 API 키가 없습니다',
  NOT_REGISTERED: '실거래가 API 활용신청이 필요합니다',
  QUOTA_EXCEEDED: '오늘 실거래가 조회 한도를 다 썼습니다',
  UPSTREAM_ERROR: '실거래가를 불러오지 못했습니다',
}

/**
 * 공매 물건 상세의 시세 비교 (노션 12/18) — 유사 면적 실거래가 중앙값 대비 최저입찰가(%)를 크게 보여준다.
 * 아파트·오피스텔·연립·다세대만 비교하고, 비교할 수 없으면 백엔드가 준 사유를 그대로 보여준다.
 */
export function MarketComparePanel({ onbidCltrno, maxComparables = 5 }: MarketComparePanelProps) {
  const key = String(onbidCltrno)
  const [loaded, setLoaded] = useState<Loaded | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    fetchMarketCompare(key, controller.signal)
      .then((data) => setLoaded({ key, status: 'done', data }))
      .catch((e: unknown) => {
        if (controller.signal.aborted) return
        setLoaded({ key, status: 'error', message: e instanceof ApiError ? e.message : '시세 비교를 불러오지 못했습니다.' })
      })
    return () => controller.abort()
  }, [key])

  const state: State = loaded && loaded.key === key ? loaded : { status: 'loading' }

  return (
    <section className="rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-800/40">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">시세 비교</h3>
        {state.status === 'done' && state.data.source && (
          <span className="text-xs text-neutral-400 dark:text-neutral-500">{state.data.source}</span>
        )}
      </div>

      {state.status === 'loading' && (
        <div className="mt-3 space-y-2" aria-busy="true">
          <div className="h-8 w-40 animate-pulse rounded-md bg-neutral-100 dark:bg-neutral-700/60" />
          <div className="h-4 w-64 animate-pulse rounded bg-neutral-100 dark:bg-neutral-700/60" />
          <p className="text-xs text-neutral-400 dark:text-neutral-500">
            실거래가를 불러오는 중입니다. 처음 보는 지역은 몇 초 걸릴 수 있어요.
          </p>
        </div>
      )}

      {state.status === 'error' && (
        <p className="mt-3 text-sm text-neutral-500 dark:text-neutral-400">{state.message}</p>
      )}

      {state.status === 'done' && !state.data.available && <Unavailable data={state.data} />}

      {state.status === 'done' && state.data.available && (
        <Available data={state.data} maxComparables={maxComparables} />
      )}
    </section>
  )
}

function Unavailable({ data }: { data: MarketCompare }) {
  return (
    <div className="mt-3 rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-3 dark:border-neutral-700 dark:bg-neutral-800/60">
      <p className="text-sm font-medium text-neutral-700 dark:text-neutral-200">
        {(data.reasonCode && REASON_TITLE[data.reasonCode]) ?? '시세를 비교할 수 없습니다'}
      </p>
      {data.reason && <p className="mt-1 text-xs leading-5 text-neutral-500 dark:text-neutral-400">{data.reason}</p>}
    </div>
  )
}

function Available({ data, maxComparables }: { data: MarketCompare; maxComparables: number }) {
  const pct = data.lowestToMarketPct
  const diff = pct == null ? null : Math.round((100 - pct) * 10) / 10
  const marketToAppraisal =
    data.medianPrice && data.appraisalPrice ? Math.round((data.medianPrice / data.appraisalPrice) * 1000) / 10 : null
  // 막대: 시세를 100% 로 두고 최저가·감정가 위치를 그린다 (150% 에서 자른다)
  const scale = 150
  const bar = (value: number | null) => `${Math.min(value ?? 0, scale) / scale * 100}%`

  return (
    <div className="mt-3">
      <div className="flex flex-wrap items-end gap-x-3 gap-y-1">
        <div>
          <p className="text-xs text-neutral-500 dark:text-neutral-400">시세 대비 최저입찰가</p>
          <p className="text-3xl font-bold tracking-tight text-orange-600 dark:text-orange-400">
            {pct == null ? '-' : `${pct.toFixed(1)}%`}
          </p>
        </div>
        {diff != null && (
          <span
            className={[
              'mb-1 rounded-full px-2 py-0.5 text-xs font-semibold',
              diff > 0
                ? 'bg-orange-50 text-orange-700 dark:bg-orange-500/15 dark:text-orange-300'
                : 'bg-neutral-100 text-neutral-600 dark:bg-neutral-700 dark:text-neutral-300',
            ].join(' ')}
          >
            {diff > 0 ? `시세보다 ${diff.toFixed(1)}% 낮음` : diff < 0 ? `시세보다 ${(-diff).toFixed(1)}% 높음` : '시세와 같음'}
          </span>
        )}
      </div>

      {/* 시세(100%) 기준 막대 */}
      <div className="mt-4 space-y-2 text-xs">
        <BarRow label="최저입찰가" width={bar(pct)} value={pct} tone="accent" />
        <BarRow label="감정가" width={bar(data.appraisalToMarketPct)} value={data.appraisalToMarketPct} tone="neutral" />
        <BarRow label="시세" width={bar(100)} value={100} tone="base" />
      </div>

      <dl className="mt-4 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-neutral-200 bg-neutral-200 text-sm dark:border-neutral-700 dark:bg-neutral-700">
        <Cell label="시세 (거래가 중앙값)" value={formatWon(data.medianPrice)} />
        <Cell
          label="㎡당 시세"
          value={data.medianPricePerM2 == null ? '-' : `${Math.round(data.medianPricePerM2 / 10000).toLocaleString()}만원`}
        />
        <Cell label="최저입찰가" value={formatWon(data.lowestBidPrice)} />
        <Cell
          label="감정가 대비 시세"
          value={marketToAppraisal == null ? '-' : `${marketToAppraisal.toFixed(1)}%`}
          hint={formatWon(data.appraisalPrice)}
        />
      </dl>

      <p className="mt-3 text-xs leading-5 text-neutral-500 dark:text-neutral-400">
        {data.scopeLabel ?? '같은 지역'} {data.propertyTypeLabel ?? ''} · 전용 {data.areaMin != null && data.areaMax != null ? formatAreaRange(data.areaMin, data.areaMax) : `${fmtArea(data.areaMin)}~${fmtArea(data.areaMax)}㎡`}
        · {fmtDate(data.periodFrom)}~{fmtDate(data.periodTo)} ({data.periodMonths}개월) ·{' '}
        <span className="font-semibold text-neutral-700 dark:text-neutral-200">표본 {data.sampleCount}건</span>
      </p>

      {data.comparables.length > 0 && (
        <div className="mt-3 overflow-x-auto rounded-lg border border-neutral-200 dark:border-neutral-700">
          <table className="w-full min-w-[420px] text-left text-xs">
            <thead className="bg-neutral-50 text-neutral-500 dark:bg-neutral-800/60 dark:text-neutral-400">
              <tr>
                <th className="px-3 py-2 font-medium">계약일</th>
                <th className="px-3 py-2 font-medium">단지·건물</th>
                <th className="px-3 py-2 text-right font-medium">전용</th>
                <th className="px-3 py-2 text-right font-medium">층</th>
                <th className="px-3 py-2 text-right font-medium">거래가</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 dark:divide-neutral-700/70">
              {data.comparables.slice(0, maxComparables).map((t, i) => (
                <tr key={`${t.dealDate}-${i}`} className="text-neutral-700 dark:text-neutral-200">
                  <td className="whitespace-nowrap px-3 py-2 tabular-nums">{fmtDate(t.dealDate)}</td>
                  <td className="px-3 py-2">
                    {t.name ?? '-'}
                    {t.umdNm && <span className="ml-1 text-neutral-400 dark:text-neutral-500">{t.umdNm}</span>}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">{t.area != null ? formatArea(t.area) : '-'}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{t.floor ?? '-'}</td>
                  <td className="whitespace-nowrap px-3 py-2 text-right font-medium tabular-nums">{formatWon(t.price)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {data.notes.length > 0 && (
        <ul className="mt-3 space-y-0.5 text-xs leading-5 text-neutral-400 dark:text-neutral-500">
          {data.notes.map((note) => (
            <li key={note}>· {note}</li>
          ))}
        </ul>
      )}
    </div>
  )
}

function BarRow({
  label,
  width,
  value,
  tone,
}: {
  label: string
  width: string
  value: number | null
  tone: 'accent' | 'neutral' | 'base'
}) {
  const fill = {
    accent: 'bg-orange-500 dark:bg-orange-400',
    neutral: 'bg-neutral-400 dark:bg-neutral-500',
    base: 'bg-neutral-800 dark:bg-neutral-200',
  }[tone]
  return (
    <div className="flex items-center gap-2">
      <span className="w-16 shrink-0 text-neutral-500 dark:text-neutral-400">{label}</span>
      <div className="h-2 flex-1 overflow-hidden rounded-full bg-neutral-100 dark:bg-neutral-700/60">
        <div className={`h-full rounded-full ${fill}`} style={{ width }} />
      </div>
      <span className="w-12 shrink-0 text-right tabular-nums text-neutral-600 dark:text-neutral-300">
        {value == null ? '-' : `${value.toFixed(value === 100 ? 0 : 1)}%`}
      </span>
    </div>
  )
}

function Cell({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="bg-white px-3 py-2 dark:bg-neutral-800">
      <dt className="text-xs text-neutral-500 dark:text-neutral-400">{label}</dt>
      <dd className="mt-0.5 font-semibold text-neutral-900 dark:text-neutral-100">
        {value}
        {hint && <span className="ml-1 text-xs font-normal text-neutral-400 dark:text-neutral-500">감정가 {hint}</span>}
      </dd>
    </div>
  )
}

function fmtArea(value: number | null): string {
  return value == null ? '-' : (Math.round(value * 10) / 10).toString()
}

/** yyyy-MM-dd → yyyy.MM.dd */
function fmtDate(value: string | null): string {
  return value ? value.replaceAll('-', '.') : '-'
}
