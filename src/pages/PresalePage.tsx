import { useEffect, useState } from 'react'
import { type Presale, type PresaleModel, fetchPresaleModels, fetchPresales } from '../api/client'
import { ApiProblem } from '../components/ApiProblem'
import { formatManwon } from '../utils/format'

const AREAS = ['서울', '경기', '인천', '부산', '대구', '광주', '대전', '울산', '세종', '강원', '충북', '충남', '전북', '전남', '경북', '경남', '제주']

/** 청약홈 아파트 분양정보 (최근 6개월 모집공고) */
export function PresalePage() {
  const [area, setArea] = useState('서울')
  const [items, setItems] = useState<Presale[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const [openNo, setOpenNo] = useState<string | null>(null)
  const [models, setModels] = useState<Record<string, PresaleModel[] | 'loading' | 'error'>>({})

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError(null)
    fetchPresales(area, controller.signal)
      .then((page) => setItems(page.items))
      .catch((err) => {
        if (!controller.signal.aborted) {
          setItems([])
          setError(err)
        }
      })
      .finally(() => !controller.signal.aborted && setLoading(false))
    return () => controller.abort()
  }, [area])

  const toggle = (no: string | null) => {
    if (!no) return
    setOpenNo((prev) => (prev === no ? null : no))
    if (!models[no]) {
      setModels((m) => ({ ...m, [no]: 'loading' }))
      fetchPresaleModels(no)
        .then((list) => setModels((m) => ({ ...m, [no]: list })))
        .catch(() => setModels((m) => ({ ...m, [no]: 'error' })))
    }
  }

  const today = new Date().toISOString().slice(0, 10)

  return (
    <div className="mx-auto max-w-4xl px-6 py-8">
      <h1 className="text-xl font-bold text-slate-900">아파트 분양</h1>
      <p className="mt-1 text-sm text-slate-500">청약홈(한국부동산원) 모집공고 기준 · 최근 6개월</p>

      <div className="mt-4 flex flex-wrap gap-1.5">
        {AREAS.map((a) => (
          <button
            key={a}
            onClick={() => setArea(a)}
            className={[
              'cursor-pointer rounded-full border px-3 py-1 text-xs',
              area === a ? 'border-emerald-600 bg-emerald-50 text-emerald-700' : 'border-slate-200 text-slate-500',
            ].join(' ')}
          >
            {a}
          </button>
        ))}
      </div>

      <div className="mt-6 space-y-3">
        {error != null && <ApiProblem error={error} />}
        {loading && <p className="text-sm text-slate-400">불러오는 중…</p>}
        {!loading && !error && items.length === 0 && <p className="text-sm text-slate-400">모집공고가 없어요.</p>}
        {items.map((p) => {
          const open = openNo === p.houseManageNo
          const receiving = p.receiptStart && p.receiptEnd && p.receiptStart <= today && today <= p.receiptEnd
          const m = p.houseManageNo ? models[p.houseManageNo] : undefined
          return (
            <div key={`${p.houseManageNo}-${p.pblancNo}`} className="rounded-xl border border-slate-200 p-4">
              <button onClick={() => toggle(p.houseManageNo)} className="block w-full cursor-pointer text-left">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-semibold text-slate-900">
                      {p.houseName}
                      {receiving && (
                        <span className="ml-2 rounded bg-rose-100 px-1.5 py-0.5 text-xs text-rose-600">청약 접수중</span>
                      )}
                    </p>
                    <p className="text-xs text-slate-500">{p.address}</p>
                  </div>
                  <span className="shrink-0 text-xs text-slate-400">{p.houseType}</span>
                </div>
                <p className="mt-2 text-xs text-slate-600">
                  공고 {p.announceDate ?? '-'} · 접수 {p.receiptStart ?? '-'} ~ {p.receiptEnd ?? '-'} · 발표{' '}
                  {p.winnerDate ?? '-'} · 입주 {p.moveInMonth ?? '-'} · {p.totalHouseholds?.toLocaleString() ?? '-'}세대
                  {p.builder && ` · ${p.builder}`}
                </p>
              </button>
              {open && (
                <div className="mt-3 border-t border-slate-100 pt-3 text-sm">
                  {m === 'loading' && <p className="text-xs text-slate-400">주택형 불러오는 중…</p>}
                  {m === 'error' && <p className="text-xs text-red-500">주택형 정보를 불러오지 못했어요.</p>}
                  {Array.isArray(m) && (
                    <table className="w-full text-xs">
                      <thead className="text-left text-slate-400">
                        <tr>
                          <th className="py-1">주택형</th>
                          <th>공급면적</th>
                          <th>일반/특별</th>
                          <th className="text-right">최고 분양가</th>
                        </tr>
                      </thead>
                      <tbody>
                        {m.map((row, i) => (
                          <tr key={i} className="border-t border-slate-50">
                            <td className="py-1">{row.houseType}</td>
                            <td>{row.supplyArea}㎡</td>
                            <td>
                              {row.households ?? '-'} / {row.specialHouseholds ?? '-'}
                            </td>
                            <td className="text-right">{row.topAmount != null ? formatManwon(row.topAmount) : '-'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                  {p.pblancUrl && (
                    <a
                      href={p.pblancUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-2 inline-block text-xs text-emerald-700 hover:underline"
                    >
                      청약홈 공고 보기 ↗
                    </a>
                  )}
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
