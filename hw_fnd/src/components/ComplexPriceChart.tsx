import { memo, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Area, Bar, CartesianGrid, ComposedChart, Line, ReferenceArea, ReferenceDot, ReferenceLine, ResponsiveContainer, Scatter, Tooltip, XAxis, YAxis } from 'recharts'
import type { MouseHandlerDataParam } from 'recharts'
import { priceDomain } from '../utils/chartDomain'
import { eok } from '../utils/priceSeries'

/** 선 하나 — 평형 하나(또는 전체). points 는 월마다 중앙값(만원)·거래 수 */
export interface PriceSeries {
  key: string
  label: string
  color: string
  points: { month: string; value: number; count: number }[]
}

/** 고른 기간 — 한 달이면 from === to (yyyy-MM) */
export interface MonthRange {
  from: string
  to: string
}

const ACCENT = '#ea580c'
const VOLUME = '#a8a29e'
/** 거래 하나하나 — 옅은 회색 점 */
const DOT = '#9ca3af'

/** 거래 하나 — 그달 자리에 점으로 (같은 달 거래는 세로로 늘어선다) */
export interface TradeDot {
  month: string
  value: number
}

/**
 * 아파트 시세 지도의 단지 창 시세 그래프 — 월별 중앙값 선(비교면 평형마다 선) + 거래 하나하나 회색 점 + 아래 거래량 막대.
 * 점 가운데 가장 비싼 거래에는 주황 '최고' 표시.
 * - 한 달을 누르면 그 달, 끌면 그 구간을 고른다 (onSelect) — 오른쪽 거래 목록이 그 기간만 보인다
 * - 끌어 고른 구간 위에는 기간과 오름·내림 말풍선 (상세 화면의 PriceTrendChart 와 같은 모양)
 * - 고른 달을 다시 누르면 풀린다
 * 점이 수백 개라 그리는 데 오래 걸린다 — 값이 그대로면 다시 그리지 않는다 (memo). 안 그러면 지도를 움직일 때마다 끊긴다
 */
export const ComplexPriceChart = memo(function ComplexPriceChart({
  series,
  selection,
  onSelect,
  valueLabel = '중앙값',
  dots = [],
}: {
  series: PriceSeries[]
  /** 거래 하나하나 (해제 거래 빼고, 보는 평형·기간만) */
  dots?: TradeDot[]
  selection: MonthRange | null
  onSelect: (range: MonthRange | null) => void
  valueLabel?: string
}) {
  // 모든 선의 달을 모아 한 줄로 — 거래가 없는 달은 그 선만 비운다 (선은 이어 그린다)
  const data = useMemo(() => {
    const months = [...new Set(series.flatMap((s) => s.points.map((p) => p.month)))].sort()
    return months.map((month) => {
      const row: Record<string, string | number | null> = { month, count: 0 }
      for (const s of series) {
        const p = s.points.find((x) => x.month === month)
        row[s.key] = p ? p.value : null
        row.count = (row.count as number) + (p?.count ?? 0)
      }
      return row
    })
  }, [series])
  const maxCount = Math.max(1, ...data.map((d) => d.count as number))
  /** 그래프 안 최고가 거래 — 같은 값이면 나중 달 */
  const top = useMemo(() => dots.reduce<TradeDot | null>((m, d) => (!m || d.value > m.value || (d.value === m.value && d.month > m.month) ? d : m), null), [dots])

  const [drag, setDrag] = useState<{ from: number; to: number } | null>(null)
  const [width, setWidth] = useState(0)
  const indexOf = (s: MouseHandlerDataParam) => {
    const i = Number(s.activeTooltipIndex)
    return Number.isInteger(i) && i >= 0 && i < data.length ? i : null
  }
  const finish = () => {
    if (!drag) return
    const a = data[Math.min(drag.from, drag.to)]?.month as string | undefined
    const b = data[Math.max(drag.from, drag.to)]?.month as string | undefined
    setDrag(null)
    if (!a || !b) return
    // 고른 한 달을 다시 누르면 푼다
    if (a === b && selection && selection.from === a && selection.to === a) onSelect(null)
    else onSelect({ from: a, to: b })
  }

  // 끄는 중이면 끄는 구간, 아니면 고른 구간을 칠한다
  const shown = drag
    ? { from: data[Math.min(drag.from, drag.to)]?.month as string, to: data[Math.max(drag.from, drag.to)]?.month as string }
    : selection
  const ranged = shown != null && shown.from !== shown.to

  if (data.length === 0) {
    return <p className="flex h-56 items-center justify-center text-xs text-neutral-400">이 조건의 거래가 없어요</p>
  }

  return (
    // 누르면 차트(svg)에 키보드 포커스 테두리가 생겨 거슬린다 — 테두리만 지운다
    <div className="h-56 select-none [&_*:focus]:outline-none">
      <ResponsiveContainer width="100%" height="100%" onResize={(w) => setWidth(w)}>
        <ComposedChart
          data={data}
          margin={{ top: 40, right: 8, bottom: 0, left: 0 }}
          style={{ overflow: 'visible', cursor: 'crosshair' }}
          onMouseDown={(s) => {
            const i = indexOf(s)
            if (i != null) setDrag({ from: i, to: i })
          }}
          onMouseMove={(s) => {
            const i = indexOf(s)
            if (i != null && drag && i !== drag.to) setDrag({ ...drag, to: i })
          }}
          onMouseUp={finish}
          onMouseLeave={finish}
        >
          {/* 달 축은 같은 달을 하나로 (회색 점의 달이 축에 또 붙지 않게) */}
          {/* 금액 눈금마다 가로 점선 — 축 id 를 맞춰야 그려진다 */}
          <CartesianGrid yAxisId="price" strokeDasharray="3 4" stroke="#94a3b8" strokeOpacity={0.4} vertical={false} />
          <XAxis dataKey="month" allowDuplicatedCategory={false} tick={{ fontSize: 10, fill: '#94a3b8' }} tickLine={false} tickFormatter={(m: string) => m.replace('-', '.').slice(2)} minTickGap={16} />
          <YAxis
            yAxisId="price"
            tick={{ fontSize: 10, fill: '#94a3b8' }}
            axisLine={false}
            tickLine={false}
            tickFormatter={(v) => `${(Number(v) / 10000).toFixed(1)}억`}
            width={44}
            domain={priceDomain([...series.flatMap((s) => s.points.map((p) => p.value)), ...dots.map((d) => d.value)])}
          />
          {/* 거래량 — 막대가 아래 4분의 1쯤만 차지하게 축을 넉넉히 */}
          <YAxis yAxisId="volume" hide domain={[0, maxCount * 4]} />
          <Bar yAxisId="volume" dataKey="count" fill={VOLUME} fillOpacity={0.45} maxBarSize={10} isAnimationActive={false} />
          {shown && ranged && (
            <ReferenceArea
              yAxisId="price"
              x1={shown.from}
              x2={shown.to}
              fill={ACCENT}
              fillOpacity={0.1}
              strokeOpacity={0}
              ifOverflow="visible"
              label={(p: { viewBox?: { x?: number; y?: number; width?: number } }) => (
                <Bubble x={(p.viewBox?.x ?? 0) + (p.viewBox?.width ?? 0) / 2} y={p.viewBox?.y ?? 0} width={width} text={rangeText(data, series, shown)} />
              )}
            />
          )}
          {shown && !ranged && <ReferenceLine yAxisId="price" x={shown.from} stroke={ACCENT} strokeWidth={2} strokeOpacity={0.6} />}
          <Tooltip content={(p) => <HoverCard {...(p as unknown as HoverProps)} series={series} valueLabel={valueLabel} />} cursor={{ stroke: '#475569', strokeWidth: 1 }} isAnimationActive={false} />
          {/* 거래 하나하나 — 선 아래에 옅게. 말풍선(Tooltip)에는 넣지 않는다 */}
          {dots.length > 0 && (
            <Scatter yAxisId="price" data={dots} dataKey="value" fill={DOT} fillOpacity={0.55} shape={(p: { cx?: number; cy?: number }) => <circle cx={p.cx} cy={p.cy} r={2.2} fill={DOT} fillOpacity={0.6} />} isAnimationActive={false} tooltipType="none" legendType="none" />
          )}
          {series.map((s) => (
            <Line
              key={s.key}
              yAxisId="price"
              type="monotone"
              dataKey={s.key}
              name={s.label}
              stroke={s.color}
              strokeWidth={2}
              dot={{ r: 2.5, fill: s.color, stroke: s.color }}
              activeDot={{ r: 5, fill: s.color, stroke: '#fff', strokeWidth: 2 }}
              connectNulls
              isAnimationActive={false}
            />
          ))}
          {/* 최고가 — 주황 점 위로 짧은 세로선과 '최고 9.6억' */}
          {top && (
            <ReferenceDot
              yAxisId="price"
              x={top.month}
              y={top.value}
              r={3.5}
              fill={ACCENT}
              stroke="#fff"
              strokeWidth={1}
              ifOverflow="visible"
              // 점의 상자(viewBox) 가운데가 점 자리
              label={(p: { viewBox?: { x?: number; y?: number; width?: number; height?: number } }) => (
                <TopMark x={(p.viewBox?.x ?? 0) + (p.viewBox?.width ?? 0) / 2} y={(p.viewBox?.y ?? 0) + (p.viewBox?.height ?? 0) / 2} text={`최고 ${eok(top.value)}`} />
              )}
            />
          )}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  )
})

interface HoverProps {
  active?: boolean
  label?: string
  payload?: { dataKey?: string; value?: number | null; payload?: Record<string, number | null> }[]
}

/** 마우스를 올린 달 — 선마다 중앙값과 그달 거래 수 */
function HoverCard({ active, label, payload, series, valueLabel }: HoverProps & { series: PriceSeries[]; valueLabel: string }) {
  if (!active || !label || !payload?.length) return null
  // 달 줄(거래 수가 든 것)을 고른다 — 회색 점(거래 하나)이 섞여 들어와도
  const row = payload.find((p) => p.payload && 'count' in p.payload)?.payload ?? {}
  return (
    <div className="rounded-lg border border-neutral-200 bg-white/95 px-2.5 py-1.5 text-xs shadow-md dark:border-neutral-700 dark:bg-neutral-900/95">
      <p className="font-semibold text-neutral-800 dark:text-neutral-100">
        {label.replace('-', '.')} <span className="font-normal text-neutral-500">· {row.count ?? 0}건</span>
      </p>
      {series.map((s) => {
        const v = row[s.key]
        return (
          <p key={s.key} className="mt-0.5 flex items-center gap-1.5 text-neutral-700 dark:text-neutral-200">
            <span className="inline-block h-2 w-2 rounded-full" style={{ background: s.color }} />
            {series.length > 1 && <span className="text-neutral-500">{s.label}</span>}
            <span className="font-semibold">{v == null ? '거래 없음' : `${valueLabel} ${eok(v)}`}</span>
          </p>
        )
      })}
    </div>
  )
}

/** 최고가 표시 — 점 위로 짧은 세로선, 그 위에 주황 글씨 */
function TopMark({ x, y, text }: { x: number; y: number; text: string }) {
  return (
    <g pointerEvents="none">
      <line x1={x} x2={x} y1={y - 4} y2={y - 14} stroke={ACCENT} strokeWidth={1.5} />
      <text x={x} y={y - 18} textAnchor="middle" fontSize={10} fontWeight={700} fill={ACCENT}>
        {text}
      </text>
    </g>
  )
}

/** 주황 말풍선 — (x, y) 가 꼬리 끝. 그래프 폭 안으로 밀어 넣는다 */
function Bubble({ x, y, width, text }: { x: number; y: number; width: number; text: string }) {
  const box = useRef<HTMLSpanElement>(null)
  const [boxWidth, setBoxWidth] = useState(0)
  useLayoutEffect(() => {
    if (box.current) setBoxWidth(box.current.offsetWidth)
  }, [text])
  const left = Math.max(0, Math.min(x - boxWidth / 2, (width || x * 2) - boxWidth))
  return (
    <foreignObject x={0} y={y - 34} width={Math.max(width, x + 10)} height={34} style={{ overflow: 'visible', pointerEvents: 'none' }}>
      <div className="relative h-full">
        <span
          ref={box}
          className="absolute bottom-[5px] rounded-md px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap text-white shadow-sm"
          style={{ background: ACCENT, left, visibility: boxWidth ? 'visible' : 'hidden' }}
        >
          {text}
        </span>
        <span className="absolute bottom-0 h-0 w-0 border-x-[5px] border-t-[5px] border-x-transparent" style={{ borderTopColor: ACCENT, left: x - 5 }} />
      </div>
    </foreignObject>
  )
}

/**
 * "2025.06~2026.12 (1년 6개월) +1억 3,593 (25.06%)" — 비교면 평형마다 오름·내림 %만 이어 붙인다.
 * 양 끝 달에 거래가 없으면 그 안쪽에서 처음·마지막으로 거래가 있는 달로 잰다
 */
function rangeText(data: Record<string, string | number | null>[], series: PriceSeries[], r: MonthRange): string {
  const inRange = data.filter((d) => (d.month as string) >= r.from && (d.month as string) <= r.to)
  const months = monthsBetween(r.from, r.to)
  const span = [Math.floor(months / 12) && `${Math.floor(months / 12)}년`, months % 12 && `${months % 12}개월`].filter(Boolean).join(' ')
  const head = `${r.from.replace('-', '.')}~${r.to.replace('-', '.')} (${span || '1개월'})`
  const changes = series.map((s) => {
    const values = inRange.map((d) => d[s.key]).filter((v): v is number => typeof v === 'number')
    if (values.length < 2) return null
    const [a, b] = [values[0], values[values.length - 1]]
    const diff = b - a
    const sign = diff > 0 ? '+' : diff < 0 ? '-' : '±'
    const pct = a ? ((diff / a) * 100).toFixed(2) : '0.00'
    return series.length > 1 ? `${s.label} ${sign}${Math.abs(Number(pct))}%` : `${sign}${eok(Math.abs(diff))} (${pct}%)`
  })
  const body = changes.filter(Boolean).join(' · ')
  return body ? `${head} ${body}` : head
}

function monthsBetween(a: string, b: string): number {
  const [ay, am] = a.split('-').map(Number)
  const [by, bm] = b.split('-').map(Number)
  return (by - ay) * 12 + (bm - am)
}

/** 매매·전세 함께 보기 — 달마다 두 중앙값과 그달 최저~최고(띠), 전세가율(전세 ÷ 매매 %) */
export interface DealPairRow {
  month: string
  trade: number | null
  tradeBand: [number, number] | null
  jeonse: number | null
  jeonseBand: [number, number] | null
  ratio: number | null
}

export const TRADE_COLOR = '#f97316'
export const JEONSE_COLOR = '#eab308'
const PAIR_Y_WIDTH = 44
const PAIR_RIGHT = 40

/**
 * 매매/전세 그래프 — 위는 매매(주황)·전세(노랑) 월별 중앙값 굵은 선과 그달 최저~최고 옅은 띠, 선 끝에 이름.
 * 아래는 전세가율(전세 중앙값 ÷ 매매 중앙값) 회색 선과 그 기간 평균 점선. 두 그래프는 같은 달 축을 쓴다
 */
export const DealPairChart = memo(function DealPairChart({ rows }: { rows: DealPairRow[] }) {
  const ratios = rows.map((r) => r.ratio).filter((v): v is number => v != null)
  const avg = ratios.length ? Math.round((ratios.reduce((s, v) => s + v, 0) / ratios.length) * 10) / 10 : null
  const lastOf = (key: 'trade' | 'jeonse') => [...rows].reverse().find((r) => r[key] != null)
  const lastTrade = lastOf('trade')
  const lastJeonse = lastOf('jeonse')
  if (rows.length === 0) {
    return <p className="flex h-56 items-center justify-center text-xs text-neutral-400">이 조건의 거래가 없어요</p>
  }
  const xTick = { fontSize: 10, fill: '#94a3b8' }
  const tickFormatter = (m: string) => m.replace('-', '.').slice(2)
  return (
    <div className="select-none [&_*:focus]:outline-none">
      <div className="h-48">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={rows} margin={{ top: 12, right: PAIR_RIGHT, bottom: 0, left: 0 }} style={{ overflow: 'visible' }}>
            <CartesianGrid yAxisId="price" strokeDasharray="3 4" stroke="#94a3b8" strokeOpacity={0.4} vertical={false} />
            <XAxis dataKey="month" hide />
            <YAxis yAxisId="price" tick={xTick} axisLine={false} tickLine={false} tickFormatter={(v) => `${Math.round(Number(v) / 10000)}억`} width={PAIR_Y_WIDTH} domain={[0, 'auto']} />
            <Tooltip content={(p) => <PairCard {...(p as unknown as HoverProps)} />} cursor={{ stroke: '#475569', strokeWidth: 1 }} isAnimationActive={false} />
            <Area yAxisId="price" dataKey="tradeBand" stroke="none" fill={TRADE_COLOR} fillOpacity={0.14} connectNulls isAnimationActive={false} tooltipType="none" activeDot={false} />
            <Area yAxisId="price" dataKey="jeonseBand" stroke="none" fill={JEONSE_COLOR} fillOpacity={0.14} connectNulls isAnimationActive={false} tooltipType="none" activeDot={false} />
            <Line yAxisId="price" type="monotone" dataKey="trade" name="매매" stroke={TRADE_COLOR} strokeWidth={3} dot={false} activeDot={{ r: 4, fill: TRADE_COLOR, stroke: '#fff', strokeWidth: 2 }} connectNulls isAnimationActive={false} />
            <Line yAxisId="price" type="monotone" dataKey="jeonse" name="전세" stroke={JEONSE_COLOR} strokeWidth={3} dot={false} activeDot={{ r: 4, fill: JEONSE_COLOR, stroke: '#fff', strokeWidth: 2 }} connectNulls isAnimationActive={false} />
            {lastTrade && <ReferenceDot yAxisId="price" x={lastTrade.month} y={lastTrade.trade!} r={0} ifOverflow="visible" label={(p: LabelBox) => <EndLabel {...p} text="매매" color={TRADE_COLOR} />} />}
            {lastJeonse && <ReferenceDot yAxisId="price" x={lastJeonse.month} y={lastJeonse.jeonse!} r={0} ifOverflow="visible" label={(p: LabelBox) => <EndLabel {...p} text="전세" color={JEONSE_COLOR} />} />}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      {/* 전세가율 — 옅은 바탕 칸, 왼쪽 이름·오른쪽 평균 */}
      <div className="relative mt-1 h-20 rounded-md bg-neutral-500/5">
        <span className="absolute top-1/2 left-0 -translate-y-1/2 text-[10px] text-neutral-500 dark:text-neutral-400" style={{ width: PAIR_Y_WIDTH }}>
          전세가율
        </span>
        {avg != null && (
          <span className="absolute top-1/2 right-0 -translate-y-1/2 text-right text-[10px] leading-3 text-neutral-500 dark:text-neutral-400" style={{ width: PAIR_RIGHT - 2 }}>
            평균
            <br />
            {avg}%
          </span>
        )}
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={rows} margin={{ top: 6, right: PAIR_RIGHT, bottom: 0, left: PAIR_Y_WIDTH }}>
            <XAxis dataKey="month" tick={xTick} tickLine={false} axisLine={false} tickFormatter={tickFormatter} minTickGap={16} />
            <YAxis yAxisId="ratio" hide domain={['dataMin - 5', 'dataMax + 5']} />
            {avg != null && <ReferenceLine yAxisId="ratio" y={avg} stroke="#94a3b8" strokeDasharray="2 3" />}
            <Tooltip content={(p) => <RatioCard {...(p as unknown as HoverProps)} />} cursor={{ stroke: '#475569', strokeWidth: 1 }} isAnimationActive={false} />
            <Line yAxisId="ratio" type="monotone" dataKey="ratio" stroke="#6b7280" strokeWidth={1.5} dot={false} connectNulls isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      {ratios.length === 0 && <p className="mt-1 text-[10px] text-neutral-400">같은 달에 매매·전세가 함께 있어야 전세가율을 그려요</p>}
    </div>
  )
})

interface LabelBox {
  viewBox?: { x?: number; y?: number; width?: number; height?: number }
}

/** 선 끝 이름 — 마지막 점 오른쪽 */
function EndLabel({ viewBox, text, color }: LabelBox & { text: string; color: string }) {
  const x = (viewBox?.x ?? 0) + (viewBox?.width ?? 0) / 2
  const y = (viewBox?.y ?? 0) + (viewBox?.height ?? 0) / 2
  return (
    <text x={x + 6} y={y + 4} fontSize={11} fontWeight={700} fill={color}>
      {text}
    </text>
  )
}

/** 매매/전세 그래프 말풍선 — 그달 두 중앙값과 전세가율 */
function PairCard({ active, label, payload }: HoverProps) {
  if (!active || !label || !payload?.length) return null
  const row = (payload.find((p) => p.payload && 'month' in p.payload)?.payload ?? {}) as unknown as DealPairRow
  return (
    <div className="rounded-lg border border-neutral-200 bg-white/95 px-2.5 py-1.5 text-xs shadow-md dark:border-neutral-700 dark:bg-neutral-900/95">
      <p className="font-semibold text-neutral-800 dark:text-neutral-100">{label.replace('-', '.')}</p>
      <PairLine color={TRADE_COLOR} name="매매" value={row.trade} />
      <PairLine color={JEONSE_COLOR} name="전세" value={row.jeonse} />
      {row.ratio != null && <p className="mt-0.5 text-neutral-500">전세가율 {row.ratio}%</p>}
    </div>
  )
}

function PairLine({ color, name, value }: { color: string; name: string; value: number | null }) {
  return (
    <p className="mt-0.5 flex items-center gap-1.5 text-neutral-700 dark:text-neutral-200">
      <span className="inline-block h-2 w-2 rounded-full" style={{ background: color }} />
      <span className="text-neutral-500">{name}</span>
      <span className="font-semibold">{value == null ? '거래 없음' : `중앙값 ${eok(value)}`}</span>
    </p>
  )
}

/** 전세가율 그래프 말풍선 */
function RatioCard({ active, label, payload }: HoverProps) {
  if (!active || !label || !payload?.length) return null
  const row = (payload[0]?.payload ?? {}) as unknown as DealPairRow
  return (
    <div className="rounded-lg border border-neutral-200 bg-white/95 px-2.5 py-1 text-xs shadow-md dark:border-neutral-700 dark:bg-neutral-900/95">
      {label.replace('-', '.')} · 전세가율 <span className="font-semibold">{row.ratio == null ? '—' : `${row.ratio}%`}</span>
    </div>
  )
}
