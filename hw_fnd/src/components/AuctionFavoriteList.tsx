import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { fetchOnbidItem, type OnbidItem } from '../api/client'

/** 한 번에 불러올 관심 물건 수 — 물건마다 상세를 한 번씩 부르므로 너무 많으면 앞의 것만 */
const LIMIT = 50

type Row = { id: string; item: OnbidItem | null; failed: boolean }

function won(v: number | null) {
  if (v == null) return '-'
  if (v >= 100_000_000) {
    const eok = Math.floor(v / 100_000_000)
    const man = Math.round((v % 100_000_000) / 10_000)
    return man ? `${eok}억 ${man.toLocaleString()}만` : `${eok}억`
  }
  return `${Math.round(v / 10_000).toLocaleString()}만`
}

const DAY_MS = 24 * 60 * 60 * 1000

/** 입찰 마감 yyyyMMddHHmm → 마감 시각(ms). 모르면 null */
function endTime(bidEndDt: string | null) {
  if (!bidEndDt || bidEndDt.length < 8) return null
  const y = Number(bidEndDt.slice(0, 4))
  const m = Number(bidEndDt.slice(4, 6))
  const d = Number(bidEndDt.slice(6, 8))
  return new Date(y, m - 1, d, Number(bidEndDt.slice(8, 10) || 23), Number(bidEndDt.slice(10, 12) || 59)).getTime()
}

/** "12/3 마감" · "마감됨" · 24시간 안이면 "마감 5시간 전" */
function endLabel(bidEndDt: string | null) {
  const end = endTime(bidEndDt)
  if (end == null || !bidEndDt) return ''
  const left = end - Date.now()
  if (left < 0) return '마감됨'
  if (left <= DAY_MS) {
    const hours = Math.floor(left / (60 * 60 * 1000))
    return hours > 0 ? `마감 ${hours}시간 전` : `마감 ${Math.max(1, Math.floor(left / 60_000))}분 전`
  }
  return `${Number(bidEndDt.slice(4, 6))}/${Number(bidEndDt.slice(6, 8))} 마감`
}

/** 24시간 안에 마감하는지 — 목록에서 주황으로 짚어 준다 */
function closingSoon(bidEndDt: string | null) {
  const end = endTime(bidEndDt)
  if (end == null) return false
  const left = end - Date.now()
  return left >= 0 && left <= DAY_MS
}

/** 마이페이지 — 공매 목록에서 하트를 누른 물건 */
export function AuctionFavoriteList({ ids, onRemove }: { ids: string[]; onRemove: (id: string) => void }) {
  const [rows, setRows] = useState<Row[] | null>(null)
  const shown = ids.slice(0, LIMIT)
  const key = shown.join(',')

  useEffect(() => {
    const controller = new AbortController()
    setRows(null)
    Promise.all(
      key
        .split(',')
        .filter(Boolean)
        .map((id) =>
          fetchOnbidItem(id, controller.signal)
            .then((item): Row => ({ id, item, failed: false }))
            .catch((): Row => ({ id, item: null, failed: true })),
        ),
    ).then((r) => !controller.signal.aborted && setRows(r))
    return () => controller.abort()
  }, [key])

  if (ids.length === 0) {
    return (
      <p className="mt-6 text-sm text-slate-400">
        관심 공매 물건이 없어요.{' '}
        <Link to="/auction" className="text-orange-600 underline underline-offset-2">
          공매 목록
        </Link>
        에서 하트를 눌러 담아 보세요.
      </p>
    )
  }

  if (!rows) {
    return (
      <ul className="mt-4 space-y-2" aria-busy="true" aria-label="관심 물건 불러오는 중">
        {shown.slice(0, 4).map((id) => (
          <li key={id} className="h-16 animate-pulse rounded-lg bg-slate-100" />
        ))}
      </ul>
    )
  }

  return (
    <>
      <ul className="mt-4 divide-y divide-slate-100 rounded-lg border border-slate-200">
        {rows.map(({ id, item, failed }) => {
          const soon = item != null && closingSoon(item.bidEndDt)
          return (
            <li
              key={id}
              className={[
                'flex items-center gap-3 px-4 py-3',
                soon ? 'border-l-2 border-l-orange-500 bg-orange-50/60 dark:border-l-orange-400 dark:bg-orange-500/10' : '',
              ].join(' ')}
            >
              {item ? (
                <Link to={`/auction/${id}`} className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-slate-900">{item.cltrNm ?? `물건 ${id}`}</p>
                  <p className="mt-0.5 flex flex-wrap gap-x-2 text-xs text-slate-500">
                    <span>{item.usgMclsNm ?? item.prptDivNm}</span>
                    <span>
                      최저 <b className="text-slate-800">{won(item.lowstBidPrc)}</b>
                      {item.lowstRatio != null && ` (감정가 ${Math.round(item.lowstRatio)}%)`}
                    </span>
                    {(item.usbdNft ?? 0) > 0 && <span>유찰 {item.usbdNft}회</span>}
                    {item.cautions.some((c) => c.level === 'WARNING') && (
                      <span className="font-bold text-red-600">경고 {item.cautions.filter((c) => c.level === 'WARNING').length}</span>
                    )}
                    {item.cautions.some((c) => c.level !== 'WARNING') && (
                      <span className="text-orange-600">주의 {item.cautions.filter((c) => c.level !== 'WARNING').length}</span>
                    )}
                    <span className={soon ? 'font-semibold text-orange-600 dark:text-orange-400' : undefined}>
                      {endLabel(item.bidEndDt)}
                    </span>
                  </p>
                </Link>
              ) : (
                <p className="min-w-0 flex-1 text-sm text-slate-400">
                  {failed ? `물건 ${id} — 지금은 찾을 수 없어요 (목록에서 내려갔을 수 있어요)` : id}
                </p>
              )}
              <button
                type="button"
                onClick={() => onRemove(id)}
                className="shrink-0 cursor-pointer rounded-md border border-slate-200 px-2 py-1 text-xs text-slate-500 hover:border-slate-400"
              >
                관심 해제
              </button>
            </li>
          )
        })}
      </ul>
      {ids.length > LIMIT && (
        <p className="mt-2 text-xs text-slate-400">최근 담은 {LIMIT}개만 보여요 (전체 {ids.length}개).</p>
      )}
    </>
  )
}
