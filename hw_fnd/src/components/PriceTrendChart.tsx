import { useLayoutEffect, useRef, useState } from 'react'
import { CartesianGrid, Line, LineChart, ReferenceArea, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { MouseHandlerDataParam } from 'recharts'
import { priceDomain } from '../utils/chartDomain'

/** 월 하나 — month 는 yyyy-MM, value 는 만원, count 는 그달 거래 수 */
export interface ChartPoint {
  month: string
  value: number
  count: number
}

/** 사이트 강조색 (Tailwind orange-600 · orange-500) — 선·점·말풍선·구간 모두 주황 */
const ACCENT = '#ea580c'
const LINE = '#f97316'

/**
 * 월별 시세 선 그래프.
 * - 마우스를 올리면 그 점 위에 말풍선: "2026.10 중앙값 8억 365 (5건)"
 * - 끌면(드래그) 그 구간을 칠하고 위에 말풍선: "2025.06~2026.12 (1년 6개월) +1억 3,593 (25.06%)"
 *   손을 떼도 구간은 남고, 그래프 밖으로 나가거나 다시 누르면 지운다
 */
export function PriceTrendChart({ data, valueLabel = '중앙값' }: { data: ChartPoint[]; valueLabel?: string }) {
  const [drag, setDrag] = useState<{ from: number; to: number; dragging: boolean } | null>(null)
  /** 그래프 폭 — 말풍선이 양 끝에서 잘리지 않게 안쪽으로 민다 */
  const [width, setWidth] = useState(0)
  const indexOf = (s: MouseHandlerDataParam) => {
    const i = Number(s.activeTooltipIndex)
    return Number.isInteger(i) && i >= 0 && i < data.length ? i : null
  }
  const lo = drag ? Math.min(drag.from, drag.to) : null
  const hi = drag ? Math.max(drag.from, drag.to) : null
  const ranged = lo != null && hi != null && lo !== hi

  return (
    <div className="h-64 select-none">
      <ResponsiveContainer width="100%" height="100%" onResize={(w) => setWidth(w)}>
        <LineChart
          data={data}
          margin={{ top: 44, right: 12, bottom: 0, left: 0 }}
          style={{ overflow: 'visible', cursor: 'crosshair' }}
          onMouseDown={(s) => {
            const i = indexOf(s)
            setDrag(i == null ? null : { from: i, to: i, dragging: true })
          }}
          onMouseMove={(s) => {
            const i = indexOf(s)
            if (i != null && drag?.dragging && i !== drag.to) setDrag({ ...drag, to: i })
          }}
          onMouseUp={() => setDrag((d) => (d && d.from !== d.to ? { ...d, dragging: false } : null))}
          onMouseLeave={() => setDrag(null)}
        >
          {/* 옅게 — 밝은 회색을 그대로 칠하면 다크 화면에서 흰 점선이 그래프를 덮는다 */}
          <CartesianGrid strokeDasharray="3 4" stroke="#94a3b8" strokeOpacity={0.3} />
          <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#94a3b8' }} tickLine={false} />
          <YAxis
            tick={{ fontSize: 11, fill: '#94a3b8' }}
            axisLine={false}
            tickLine={false}
            tickFormatter={(v) => `${(Number(v) / 10000).toFixed(1)}억`}
            width={56}
            domain={priceDomain(data.map((d) => d.value))}
          />
          {ranged && (
            <ReferenceArea
              x1={data[lo].month}
              x2={data[hi].month}
              fill={LINE}
              fillOpacity={0.12}
              strokeOpacity={0}
              ifOverflow="visible"
              label={(p: { viewBox?: { x?: number; y?: number; width?: number } }) => (
                <Bubble x={(p.viewBox?.x ?? 0) + (p.viewBox?.width ?? 0) / 2} y={p.viewBox?.y ?? 0} width={width} text={rangeText(data[lo], data[hi])} />
              )}
            />
          )}
          {/* 글은 점 위 말풍선(activeDot)으로 그린다 — Tooltip 은 세로선·마우스 추적만 */}
          <Tooltip content={() => null} cursor={{ stroke: '#475569', strokeWidth: 1 }} isAnimationActive={false} />
          <Line
            type="monotone"
            dataKey="value"
            stroke={LINE}
            strokeWidth={2}
            dot={{ r: 3, fill: LINE, stroke: LINE }}
            isAnimationActive={false}
            activeDot={(p: { cx?: number; cy?: number; payload?: ChartPoint }) => (
              <g>
                <circle cx={p.cx} cy={p.cy} r={6} fill={ACCENT} stroke="#fff" strokeWidth={2} />
                {/* 구간을 보일 때는 구간 말풍선만 */}
                {!ranged && p.payload && p.cx != null && p.cy != null && (
                  <Bubble x={p.cx} y={p.cy - 10} width={width} text={`${dotMonth(p.payload.month)} ${valueLabel} ${eok(p.payload.value)} (${p.payload.count}건)`} />
                )}
              </g>
            )}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  )
}

/**
 * 주황 말풍선 — (x, y) 가 꼬리 끝. 글 상자는 x 가운데에 두되 그래프 폭(width) 안으로 밀어 넣는다 (꼬리는 그대로 x)
 */
function Bubble({ x, y, width, text }: { x: number; y: number; width: number; text: string }) {
  const box = useRef<HTMLSpanElement>(null)
  const [boxWidth, setBoxWidth] = useState(0)
  useLayoutEffect(() => {
    if (box.current) setBoxWidth(box.current.offsetWidth)
  }, [text])
  const left = Math.max(0, Math.min(x - boxWidth / 2, (width || x * 2) - boxWidth))
  return (
    <foreignObject x={0} y={y - 36} width={Math.max(width, x + 10)} height={36} style={{ overflow: 'visible', pointerEvents: 'none' }}>
      <div className="relative h-full">
        <span
          ref={box}
          className="absolute bottom-[5px] rounded-md px-2.5 py-1 text-xs font-semibold whitespace-nowrap text-white shadow-sm"
          style={{ background: ACCENT, left, visibility: boxWidth ? 'visible' : 'hidden' }}
        >
          {text}
        </span>
        <span className="absolute bottom-0 h-0 w-0 border-x-[5px] border-t-[5px] border-x-transparent" style={{ borderTopColor: ACCENT, left: x - 5 }} />
      </div>
    </foreignObject>
  )
}

/** "2025.06~2026.12 (1년 6개월) +1억 3,593 (25.06%)" */
function rangeText(a: ChartPoint, b: ChartPoint): string {
  const months = monthsBetween(a.month, b.month)
  const span = [Math.floor(months / 12) && `${Math.floor(months / 12)}년`, months % 12 && `${months % 12}개월`].filter(Boolean).join(' ')
  const diff = b.value - a.value
  const sign = diff > 0 ? '+' : diff < 0 ? '-' : '±'
  const pct = a.value ? ((diff / a.value) * 100).toFixed(2) : '0.00'
  return `${dotMonth(a.month)}~${dotMonth(b.month)} (${span}) ${sign}${eok(Math.abs(diff))} (${pct}%)`
}

function monthsBetween(a: string, b: string): number {
  const [ay, am] = a.split('-').map(Number)
  const [by, bm] = b.split('-').map(Number)
  return (by - ay) * 12 + (bm - am)
}

/** yyyy-MM → yyyy.MM */
function dotMonth(m: string): string {
  return m.replace('-', '.')
}

/** 만원 → "8억 365" · "8억" · "9,500만" (말풍선은 짧게, '만원' 빼고) */
function eok(manwon: number): string {
  const e = Math.floor(manwon / 10000)
  const rest = Math.round(manwon % 10000)
  if (e > 0 && rest > 0) return `${e}억 ${rest.toLocaleString()}`
  if (e > 0) return `${e}억`
  return `${rest.toLocaleString()}만`
}
