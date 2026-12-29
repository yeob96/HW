import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { type ComplexDetail, fetchComplex } from '../api/client'
import { ApiProblem } from '../components/ApiProblem'
import { CommunityPanel } from '../components/CommunityPanel'
import { PanelActions, StickyActions } from '../components/journey/PanelActions'
import { InfoTip } from '../components/InfoTip'
import { LocationPanel } from '../components/LocationPanel'
import { PriceTrendChart } from '../components/PriceTrendChart'
import { formatManwon } from '../utils/format'
import { formatArea } from '../utils/area'
import { areaGroups } from '../utils/contractPrice'
import { useComplexNext } from '../utils/useComplexNext'
import { useLoad } from '../utils/useLoad'
import { useRecordView } from '../utils/useRecordView'

type Tab = 'trade' | 'rent'

/** 거래의 면적이 고른 평형 묶음에 드는지 */
function inGroup(groups: { area: number; members: number[] }[], picked: number | 'all', area: number): boolean {
  return picked === 'all' || (groups.find((g) => g.area === picked)?.members.includes(Math.round(area * 10) / 10) ?? false)
}

/** 단지 상세 — 월별 시세 차트, 매매·전월세 실거래 목록 */
export function ComplexDetailPage() {
  const { id = '' } = useParams()
  const next = useComplexNext(id)
  useRecordView('COMPLEX', id)
  const [area, setArea] = useState<number | 'all'>('all')
  const [tab, setTab] = useState<Tab>('trade')

  // 단지가 바뀌면 다시 받는다 — 받는 중에는 앞 단지를 보이지 않게 비운다
  const loaded = useLoad(id, (signal) => fetchComplex(id, signal))
  const detail: ComplexDetail | null = loaded.loading ? null : (loaded.data ?? null)
  const error = loaded.error

  // 84.9 와 85 처럼 붙은 면적은 한 칸 — 고르면 묶인 면적의 거래를 모두 본다
  const groups = useMemo(() => (detail ? areaGroups(detail.areas, [...detail.trades, ...detail.rents].map((t) => t.area)) : []), [detail])
  const trades = useMemo(
    () => (detail?.trades ?? []).filter((t) => inGroup(groups, area, t.area)),
    [detail, groups, area],
  )
  const rents = useMemo(
    () => (detail?.rents ?? []).filter((t) => inGroup(groups, area, t.area)),
    [detail, groups, area],
  )

  /** 면적을 고르면 그 면적 거래로 월별 중앙값을 다시 계산한다 */
  const chart = useMemo(() => {
    if (!detail) return []
    if (area === 'all') return detail.monthly.map((m) => ({ month: m.month, value: m.medianPrice, count: m.count }))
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
        return { month, value: s.length % 2 ? s[mid] : Math.round((s[mid - 1] + s[mid]) / 2), count: s.length }
      })
  }, [detail, area, trades])

  if (error) {
    return (
      <div className="mx-auto max-w-3xl space-y-3 px-6 py-10">
        <Link to="/apt" className="text-xs text-slate-400 hover:text-slate-600">
          ← 지도로
        </Link>
        <ApiProblem error={error} />
      </div>
    )
  }
  if (!detail) {
    return <p className="px-6 py-20 text-center text-sm text-slate-400">실거래를 불러오는 중…</p>
  }

  const c = detail.complex
  // 6개월 안에 거래가 없으면 서버는 가장 최근 거래가를 준다 — '6개월 중앙값' 이라고 적으면 지난 값이 요즘 시세로 읽힌다
  const sixMonthsAgo = new Date()
  sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 6)
  const stale = new Date(c.stats.lastDealDate) < sixMonthsAgo
  const priceLabel = stale ? `마지막 거래가 (${c.stats.lastDealDate.slice(0, 7).replace('-', '.')})` : '최근 6개월 중앙값'

  return (
    <div className="mx-auto max-w-5xl px-6 py-8">
      <Link to="/apt" className="text-xs text-slate-400 hover:text-slate-600">
        ← 지도로
      </Link>
      <div className="mt-2 flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{c.aptNm}</h1>
          <p className="mt-1 text-sm text-slate-500">
            {c.sggName} {c.umdNm} {c.jibun ?? ''} · {c.buildYear ? `${c.buildYear}년 준공` : '준공연도 미상'}
          </p>
        </div>
      </div>

      <div className="mt-6 grid gap-4 sm:grid-cols-4">
        {[
          [priceLabel, formatManwon(c.stats.price)],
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
        {groups.map(({ area: a }) => (
          <button key={a} onClick={() => setArea(a)} className={chipClass(area === a)}>
            {formatArea(a)}
          </button>
        ))}
      </div>

      <div className="mt-4 grid items-start gap-6 lg:grid-cols-[2fr_1fr]">
        <div className="rounded-xl border border-slate-200 p-4">
          <p className="mb-2 text-sm font-medium text-slate-700">
            월별 매매 중앙값 <span className="text-xs font-normal text-slate-400">· 끌어서 기간 상승폭 보기</span>
          </p>
          <PriceTrendChart data={chart} />
          <div className="mt-1 flex justify-end">
            <InfoTip label="시세 출처" place="right-0 bottom-full mb-1.5">
              {detail.sourceNote}
            </InfoTip>
          </div>
        </div>
        <LocationPanel
          name={c.aptNm}
          address={[c.sggName, c.umdNm, c.jibun].filter(Boolean).join(' ')}
          lat={c.lat}
          lng={c.lng}
          approx={c.approximateLocation}
          hogangQuery={`${c.umdNm} ${c.aptNm}`}
        />
      </div>

      <div className="mt-8 flex gap-4 border-b border-slate-100">
        {(['trade', 'rent'] as Tab[]).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={[
              '-mb-px cursor-pointer border-b-2 px-1 py-2 text-sm font-medium',
              tab === t ? 'border-orange-600 text-orange-700' : 'border-transparent text-slate-400',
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
                <td>{formatArea(t.area)}</td>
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
                  <td>{formatArea(r.area)}</td>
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

      <div className="mt-8">
        <CommunityPanel type="COMPLEX" targetId={c.id} />
      </div>
      <StickyActions>
        <PanelActions favorite={{ type: 'COMPLEX', id: c.id }} next={next} keepLabel="관심에 담고 새 매물 알림 받기" />
      </StickyActions>
    </div>
  )
}

function chipClass(active: boolean) {
  return [
    'cursor-pointer rounded-full border px-3 py-1 text-xs',
    active ? 'border-orange-600 bg-orange-50 text-orange-700' : 'border-slate-200 text-slate-500 hover:border-slate-300',
  ].join(' ')
}
