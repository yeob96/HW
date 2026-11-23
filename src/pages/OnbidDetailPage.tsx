import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { type OnbidItem, fetchOnbidItem } from '../api/client'
import { ApiProblem } from '../components/ApiProblem'
import { formatBidTime, formatWon } from '../utils/format'

/** 공매 물건 상세 — 수집한 항목과, 등기 분석으로 이어지는 버튼 */
export function OnbidDetailPage() {
  const { id = '' } = useParams()
  const [item, setItem] = useState<OnbidItem | null>(null)
  const [error, setError] = useState<unknown>(null)

  useEffect(() => {
    const controller = new AbortController()
    fetchOnbidItem(id, controller.signal)
      .then(setItem)
      .catch((err) => !controller.signal.aborted && setError(err))
    return () => controller.abort()
  }, [id])

  if (error) {
    return (
      <div className="mx-auto max-w-3xl px-6 py-10">
        <ApiProblem error={error} />
      </div>
    )
  }
  if (!item) return <p className="px-6 py-20 text-center text-sm text-slate-400">불러오는 중…</p>

  const targetKey = item.cltrMngNo ?? String(item.onbidCltrno)
  const rows: [string, string][] = [
    ['물건관리번호', item.cltrMngNo ?? '-'],
    ['온비드 물건번호', String(item.onbidCltrno)],
    ['재산 유형', `${item.prptDivNm ?? '-'} · ${item.dspsMthodNm ?? '-'}`],
    ['용도', `${item.usgMclsNm ?? '-'} ${item.usgSclsNm ? `· ${item.usgSclsNm}` : ''}`],
    ['소재지', [item.sdNm, item.sggNm, item.emdNm].filter(Boolean).join(' ')],
    ['PNU', item.ltnoPnu ?? '-'],
    ['감정가', formatWon(item.apslEvlAmt)],
    ['최저입찰가', `${formatWon(item.lowstBidPrc)}${item.lowstRatio != null ? ` (${item.lowstRatio}%)` : ''}`],
    ['유찰', `${item.usbdNft ?? 0}회`],
    ['진행 상태', item.pbctStatNm ?? '-'],
    ['입찰 기간', `${formatBidTime(item.bidBgngDt)} ~ ${formatBidTime(item.bidEndDt)}`],
    ['처음 수집', new Date(item.firstSeenAt).toLocaleString()],
  ]

  return (
    <div className="mx-auto max-w-3xl px-6 py-8">
      <Link to="/auction" className="text-xs text-slate-400 hover:text-slate-600">
        ← 공매 목록
      </Link>
      <h1 className="mt-2 text-xl font-bold text-slate-900">{item.cltrNm}</h1>
      <dl className="mt-6 divide-y divide-slate-100 rounded-xl border border-slate-200">
        {rows.map(([k, v]) => (
          <div key={k} className="flex gap-4 px-4 py-2.5 text-sm">
            <dt className="w-28 shrink-0 text-slate-500">{k}</dt>
            <dd className="text-slate-900">{v}</dd>
          </div>
        ))}
      </dl>

      <div className="mt-6 rounded-xl bg-slate-50 p-4 text-sm">
        <p className="font-medium text-slate-800">입찰 전에 등기부등본을 분석해 보세요</p>
        <p className="mt-1 text-xs text-slate-500">
          인터넷등기소에서 등기부등본 PDF 를 받아 올리면 말소기준권리와 인수 권리를 판정하고, JEV 가 쉬운 말로 풀어줘요.
        </p>
        <Link
          to={`/analysis?target=${encodeURIComponent(targetKey)}`}
          className="mt-3 inline-block rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
        >
          AI 등기분석으로 이동
        </Link>
      </div>
    </div>
  )
}
