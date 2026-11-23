import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { type ComplexDetail, fetchComplex } from '../api/client'
import { ApiProblem } from '../components/ApiProblem'
import { ComplexMap } from '../components/ComplexMap'
import { useAuthStore, useCurrentUser } from '../store/authStore'
import { AUTH_REQUIRED_MESSAGE, useUiStore } from '../store/uiStore'
import { formatManwon } from '../utils/format'

type Tab = 'trade' | 'rent'

/** 단지 상세 — 월별 시세 차트, 매매·전월세 실거래 목록 */
export function ComplexDetailPage() {
  const { id = '' } = useParams()
  const user = useCurrentUser()
  const toggleLikeComplex = useAuthStore((s) => s.toggleLikeComplex)
  const openAuthModal = useUiStore((s) => s.openAuthModal)
  const [detail, setDetail] = useState<ComplexDetail | null>(null)
  const [error, setError] = useState<unknown>(null)
  const [area, setArea] = useState<number | 'all'>('all')
  const [tab, setTab] = useState<Tab>('trade')

  useEffect(() => {
    const controller = new AbortController()
    setDetail(null)
    setError(null)
    fetchComplex(id, controller.signal)
      .then(setDetail)
      .catch((err) => !controller.signal.aborted && setError(err))
    return () => controller.abort()
  }, [id])

  const trades = useMemo(
    () => (detail?.trades ?? []).filter((t) => area === 'all' || Math.round(t.area * 10) / 10 === area),
    [detail, area],
  )
  const rents = useMemo(
    () => (detail?.rents ?? []).filter((t) => area === 'all' || Math.round(t.area * 10) / 10 === area),
    [detail, area],
  )

  /** 면적을 고르면 그 면적 거래로 월별 중앙값을 다시 계산한다 */
  const chart = useMemo(() => {
    if (!detail) return []
    if (area === 'all') return detail.monthly.map((m) => ({ month: m.month, value: m.medianPrice }))
    const byMonth = new Map<string, number[]>()
    for (const t of trades) {
      if (t.cancelled) continue
      const m = t.dealDate.slice(0, 7)
      byMonth.set(m, [...(byMonth.get(m) ?? []), t.price])
    }
    return [...byMonth.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([month, prices]) => {
        const s = [...prices].sort((a, b) => a - b)
        const mid = Math.floor(s.length / 2)
        return { month, value: s.length % 2 ? s[mid] : Math.round((s[mid - 1] + s[mid]) / 2) }
      })
  }, [detail, area, trades])

  if (error) {
    return (
      <div className="mx-auto max-w-3xl px-6 py-10">
        <ApiProblem error={error} />
      </div>
    )
  }
  if (!detail) {
    return <p className="px-6 py-20 text-center text-sm text-slate-400">실거래를 불러오는 중…</p>
  }

  const c = detail.complex
  const liked = user?.likedComplexIds.includes(c.id) ?? false

  return (
    <div className="mx-auto max-w-5xl px-6 py-8">
      <Link to="/" className="text-xs text-slate-400 hover:text-slate-600">
        ← 지도로
      </Link>
      <div className="mt-2 flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{c.aptNm}</h1>
          <p className="mt-1 text-sm text-slate-500">
            {c.sggName} {c.umdNm} {c.jibun ?? ''} · {c.buildYear ? `${c.buildYear}년 준공` : '준공연도 미상'}
          </p>
        </div>
        <button
          onClick={() => (user ? toggleLikeComplex(c.id) : openAuthModal(AUTH_REQUIRED_MESSAGE))}
          className="cursor-pointer rounded-lg border border-slate-200 px-3 py-1.5 text-sm hover:border-slate-300"
        >
          {liked ? '★ 관심 단지' : '☆ 관심 단지'}
        </button>
      </div>

      <div className="mt-6 grid gap-4 sm:grid-cols-4">
        {[
          ['최근 6개월 중앙값', formatManwon(c.stats.price)],
          ['㎡당 가격', `${Math.round(c.stats.pricePerM2).toLocaleString()}만원`],
          ['최근 1년 거래', `${c.stats.tradeCount12m}건`],
          ['1년 ㎡당가 변화', c.stats.growthPct == null ? '비교 거래 없음' : `${c.stats.growthPct > 0 ? '+' : ''}${c.stats.growthPct}%`],
        ].map(([label, value]) => (
          <div key={label} className="rounded-xl border border-slate-200 p-4">
            <p className="text-xs text-slate-500">{label}</p>
            <p className="mt-1 text-lg font-semibold text-slate-900">{value}</p>
          </div>
        ))}
      </div>

      <div className="mt-6 flex flex-wrap gap-2">
        <button
          onClick={() => setArea('all')}
          className={chipClass(area === 'all')}
        >
          전체 면적
        </button>
        {detail.areas.map((a) => (
          <button key={a} onClick={() => setArea(a)} className={chipClass(area === a)}>
            {a}㎡
          </button>
        ))}
      </div>

      <div className="mt-4 grid gap-6 lg:grid-cols-[2fr_1fr]">
        <div className="rounded-xl border border-slate-200 p-4">
          <p className="mb-2 text-sm font-medium text-slate-700">월별 매매 중앙값</p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chart} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#94a3b8' }} tickLine={false} />
                <YAxis
                  tick={{ fontSize: 11, fill: '#94a3b8' }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => `${(Number(v) / 10000).toFixed(1)}억`}
                  width={56}
                  domain={['auto', 'auto']}
                />
                <Tooltip
                  formatter={(v) => formatManwon(Number(v))}
                  contentStyle={{ fontSize: 12, borderRadius: 8, borderColor: '#e2e8f0' }}
                />
                <Line type="monotone" dataKey="value" stroke="#059669" strokeWidth={2} dot={{ r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className="h-72 overflow-hidden rounded-xl border border-slate-200 lg:h-auto">
          {c.lat != null && c.lng != null && (
            <ComplexMap complexes={[c]} center={{ lat: c.lat, lng: c.lng }} selectedId={c.id} />
          )}
        </div>
      </div>

      <div className="mt-8 flex gap-4 border-b border-slate-100">
        {(['trade', 'rent'] as Tab[]).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={[
              '-mb-px cursor-pointer border-b-2 px-1 py-2 text-sm font-medium',
              tab === t ? 'border-emerald-600 text-emerald-700' : 'border-transparent text-slate-400',
            ].join(' ')}
          >
            {t === 'trade' ? `매매 ${trades.length}` : `전월세 ${detail.rentStatus.available ? rents.length : ''}`}
          </button>
        ))}
      </div>

      {tab === 'trade' && (
        <table className="mt-2 w-full text-sm">
          <thead className="text-left text-xs text-slate-400">
            <tr>
              <th className="py-2">계약일</th>
              <th>전용</th>
              <th>층</th>
              <th className="text-right">거래가</th>
            </tr>
          </thead>
          <tbody>
            {trades.map((t, i) => (
              <tr key={i} className={['border-t border-slate-50', t.cancelled ? 'text-slate-300 line-through' : ''].join(' ')}>
                <td className="py-2">{t.dealDate}</td>
                <td>{t.area}㎡</td>
                <td>{t.floor ?? '-'}</td>
                <td className="text-right font-medium">
                  {formatManwon(t.price)}
                  {t.cancelled && <span className="ml-1 text-xs no-underline">(해제)</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {tab === 'rent' &&
        (detail.rentStatus.available ? (
          <table className="mt-2 w-full text-sm">
            <thead className="text-left text-xs text-slate-400">
              <tr>
                <th className="py-2">계약일</th>
                <th>전용</th>
                <th>층</th>
                <th className="text-right">보증금 / 월세</th>
              </tr>
            </thead>
            <tbody>
              {rents.map((r, i) => (
                <tr key={i} className="border-t border-slate-50">
                  <td className="py-2">{r.dealDate}</td>
                  <td>{r.area}㎡</td>
                  <td>{r.floor ?? '-'}</td>
                  <td className="text-right font-medium">
                    {formatManwon(r.deposit)}
                    {r.monthlyRent > 0 ? ` / ${r.monthlyRent.toLocaleString()}만원` : ' (전세)'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <div className="mt-4">
            <ApiProblem error={Object.assign(new Error(detail.rentStatus.message ?? ''), { code: 'NOT_REGISTERED' })} />
          </div>
        ))}

      <p className="mt-6 text-xs text-slate-400">{detail.sourceNote}</p>
    </div>
  )
}

function chipClass(active: boolean) {
  return [
    'cursor-pointer rounded-full border px-3 py-1 text-xs',
    active ? 'border-emerald-600 bg-emerald-50 text-emerald-700' : 'border-slate-200 text-slate-500 hover:border-slate-300',
  ].join(' ')
}
