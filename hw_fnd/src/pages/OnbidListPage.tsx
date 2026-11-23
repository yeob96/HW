import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { type OnbidItem, type OnbidSort, fetchOnbidItems, fetchOnbidRegions } from '../api/client'
import { ApiProblem } from '../components/ApiProblem'
import { useAuthStore, useCurrentUser } from '../store/authStore'
import { AUTH_REQUIRED_MESSAGE, useUiStore } from '../store/uiStore'
import { formatBidTime, formatWon } from '../utils/format'

/** 온비드 용도 중분류 (docs/onbid-codes.md 중 자주 쓰는 것) */
const USAGES = [
  { id: '', label: '전체 용도' },
  { id: '10200', label: '주거용건물' },
  { id: '10300', label: '상업용건물' },
  { id: '10100', label: '토지' },
]

/** 공매 물건 목록 — 온비드에서 수집해 DB 에 쌓인 실제 물건 */
export function OnbidListPage() {
  const user = useCurrentUser()
  const toggleLikeAuction = useAuthStore((s) => s.toggleLikeAuction)
  const openAuthModal = useUiStore((s) => s.openAuthModal)

  const [regions, setRegions] = useState<Record<string, string[]>>({})
  const [sdNm, setSdNm] = useState('')
  const [sggNm, setSggNm] = useState('')
  const [usage, setUsage] = useState('10200')
  const [q, setQ] = useState('')
  const [maxRatio, setMaxRatio] = useState('')
  const [onlyOpen, setOnlyOpen] = useState(true)
  const [sort, setSort] = useState<OnbidSort>('endAsc')
  const [page, setPage] = useState(0)

  const [items, setItems] = useState<OnbidItem[]>([])
  const [total, setTotal] = useState(0)
  const [configured, setConfigured] = useState(true)
  const [error, setError] = useState<unknown>(null)
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    fetchOnbidRegions().then(setRegions).catch(() => setRegions({}))
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError(null)
    const timer = setTimeout(() => {
      fetchOnbidItems(
        {
          sdNm: sdNm || undefined,
          sggNm: sggNm || undefined,
          usgMclsId: usage || undefined,
          q: q.trim() || undefined,
          maxRatio: maxRatio ? Number(maxRatio) : undefined,
          onlyOpen,
          sort,
          page,
          size: 30,
        },
        controller.signal,
      )
        .then((res) => {
          setItems(res.items)
          setTotal(res.total)
          setConfigured(res.collectorConfigured)
        })
        .catch((err) => !controller.signal.aborted && setError(err))
        .finally(() => !controller.signal.aborted && setLoading(false))
    }, 250)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [sdNm, sggNm, usage, q, maxRatio, onlyOpen, sort, page])

  const like = (id: string) => (user ? toggleLikeAuction(id) : openAuthModal(AUTH_REQUIRED_MESSAGE))

  return (
    <div className="mx-auto max-w-5xl px-6 py-8">
      <div className="flex items-end justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900">공매 물건 (온비드)</h1>
          <p className="mt-1 text-sm text-slate-500">
            한국자산관리공사 온비드에서 주기적으로 수집한 물건 · {total.toLocaleString()}건
          </p>
        </div>
        <Link to="/alerts" className="text-sm font-medium text-emerald-700 hover:underline">
          🔔 새 물건 알림 받기
        </Link>
      </div>

      {!configured && (
        <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-700">
          DATA_GO_KR_SERVICE_KEY 가 없어 새 물건을 수집하지 않고 있어요. 지금 보이는 건 이전에 모은 것입니다.
        </p>
      )}

      <div className="mt-4 flex flex-wrap gap-2 text-sm">
        <select className={field} value={sdNm} onChange={(e) => (setSdNm(e.target.value), setSggNm(''), setPage(0))}>
          <option value="">전국</option>
          {Object.keys(regions).map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <select className={field} value={sggNm} disabled={!sdNm} onChange={(e) => (setSggNm(e.target.value), setPage(0))}>
          <option value="">전체 시군구</option>
          {(regions[sdNm] ?? []).map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <select className={field} value={usage} onChange={(e) => (setUsage(e.target.value), setPage(0))}>
          {USAGES.map((u) => (
            <option key={u.id} value={u.id}>
              {u.label}
            </option>
          ))}
        </select>
        <input className={field} placeholder="물건명·주소" value={q} onChange={(e) => (setQ(e.target.value), setPage(0))} />
        <input
          className={`${field} w-36`}
          placeholder="최저가율 ≤ %"
          inputMode="numeric"
          value={maxRatio}
          onChange={(e) => (setMaxRatio(e.target.value), setPage(0))}
        />
        <select className={field} value={sort} onChange={(e) => setSort(e.target.value as OnbidSort)}>
          <option value="endAsc">입찰 마감 임박순</option>
          <option value="ratioAsc">감정가 대비 싼 순</option>
          <option value="priceAsc">최저가 낮은 순</option>
          <option value="priceDesc">최저가 높은 순</option>
          <option value="newest">새로 들어온 순</option>
        </select>
        <label className="flex items-center gap-1 text-slate-600">
          <input type="checkbox" checked={onlyOpen} onChange={(e) => (setOnlyOpen(e.target.checked), setPage(0))} />
          입찰 가능한 것만
        </label>
      </div>

      <div className="mt-4">
        {error != null && <ApiProblem error={error} />}
        {loading && <p className="py-4 text-sm text-slate-400">불러오는 중…</p>}
        <ul className="divide-y divide-slate-100">
          {items.map((i) => {
            const id = String(i.onbidCltrno)
            const liked = user?.likedAuctionIds.includes(id)
            return (
              <li key={id} className="flex items-start gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <Link to={`/auction/${id}`} className="font-medium text-slate-900 hover:underline">
                    {i.cltrNm}
                  </Link>
                  <p className="text-xs text-slate-500">
                    {i.usgMclsNm} {i.usgSclsNm && `· ${i.usgSclsNm}`} · {i.prptDivNm} · {i.pbctStatNm} · 유찰 {i.usbdNft ?? 0}회
                  </p>
                  <p className="text-xs text-slate-400">입찰 {formatBidTime(i.bidBgngDt)} ~ {formatBidTime(i.bidEndDt)}</p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-sm font-semibold text-slate-900">{formatWon(i.lowstBidPrc)}</p>
                  <p className="text-xs text-slate-400">감정 {formatWon(i.apslEvlAmt)}</p>
                  {i.lowstRatio != null && (
                    <p className={i.lowstRatio <= 70 ? 'text-xs font-semibold text-rose-600' : 'text-xs text-slate-500'}>
                      {i.lowstRatio}%
                    </p>
                  )}
                </div>
                <button onClick={() => like(id)} className="cursor-pointer text-lg" aria-label="관심 물건">
                  {liked ? '★' : '☆'}
                </button>
              </li>
            )
          })}
        </ul>
        {!loading && !error && items.length === 0 && (
          <p className="py-10 text-center text-sm text-slate-400">조건에 맞는 물건이 없어요.</p>
        )}
      </div>

      <div className="mt-4 flex items-center justify-center gap-3 text-sm">
        <button className={field} disabled={page === 0} onClick={() => setPage((p) => p - 1)}>
          이전
        </button>
        <span className="text-slate-500">
          {page + 1} / {Math.max(1, Math.ceil(total / 30))}
        </span>
        <button className={field} disabled={(page + 1) * 30 >= total} onClick={() => setPage((p) => p + 1)}>
          다음
        </button>
      </div>
    </div>
  )
}

const field = 'rounded-lg border border-slate-200 px-2 py-1.5 disabled:opacity-40'
