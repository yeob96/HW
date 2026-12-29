import { type ReactNode, useState } from 'react'
import { Link } from 'react-router-dom'
import { type AssetItem, type AssetProperty, deleteAsset } from '../../api/platform'
import { formatManwon, formatWon } from '../../utils/format'
import { CONTRACT_LABEL, CONVERSION_PCT, MINE_LABEL, type HomeCompare, basisText } from '../../utils/contractPrice'
import { monthlyLines } from '../../utils/portfolio'
import { useAction } from '../../utils/useAction'
import { ErrorLine } from './PageParts'
import { mutedText, smallButton } from './styles'

/** 오르면 붉게, 내리면 푸르게 — 시세 화면과 같은 색 */
export function Change({ pct, won, className = '' }: { pct: number | null; won?: number | null; className?: string }) {
  if (pct == null && won == null) return null
  const up = (pct ?? won ?? 0) > 0
  const flat = (pct ?? won) === 0
  return (
    <span className={`tabular-nums ${flat ? 'text-neutral-400' : up ? 'text-rose-500' : 'text-blue-500'} ${className}`}>
      {!flat && <span aria-label={up ? '오름' : '내림'}>{up ? '▲' : '▼'} </span>}
      {won != null && formatWon(Math.abs(won))}
      {won != null && pct != null && ' '}
      {pct != null && (won != null ? `(${pct > 0 ? '+' : ''}${pct}%)` : `${Math.abs(pct)}%`)}
    </span>
  )
}

/** 한 달에 나가는 돈의 내역 — 합은 부르는 쪽이 크게 보인다 */
export function MonthlyList({ item }: { item: AssetItem }) {
  return (
    <ul className="space-y-1.5 text-sm">
      {monthlyLines(item).map((l) => (
        <li key={l.key} className="flex justify-between gap-3">
          <span className="text-neutral-500 dark:text-neutral-400">{l.label}</span>
          <span className="font-medium tabular-nums">{l.amount < 0 ? `+${formatWon(-l.amount)}` : formatWon(l.amount)}</span>
        </li>
      ))}
    </ul>
  )
}

/** 최근 실거래와 내 계약 — '내 전세 대비 +8.2%' */
export function CompareLine({ compared: c }: { compared: HomeCompare }) {
  return (
    <div>
      <p className="flex flex-wrap items-baseline gap-x-2">
        <span className="font-semibold tabular-nums">{c.recent.avg == null ? '최근 거래 없음' : formatManwon(c.recent.avg)}</span>
        {c.pct != null && (
          <span className={`text-sm font-semibold tabular-nums ${c.pct > 0 ? 'text-rose-500' : c.pct < 0 ? 'text-blue-500' : 'text-neutral-400'}`}>
            {MINE_LABEL[c.contract]} 대비 {c.pct > 0 ? '+' : ''}
            {c.pct}%
          </span>
        )}
      </p>
      <p className={`font-normal break-keep ${mutedText}`}>
        최근 6개월 {CONTRACT_LABEL[c.contract]} · {basisText(c.scope, c.town)} · {c.recent.count}건
        {c.contract === 'monthly' && ` · 월세는 연 ${CONVERSION_PCT}% 로 보증금에 합침`}
      </p>
    </div>
  )
}

/** 단지 시세·내놓기·고치기·지우기 */
export function AssetActions({ property: p, onEdit, onDeleted }: { property: AssetProperty; onEdit: () => void; onDeleted: () => void }) {
  return (
    <ManageButtons name={p.name} onEdit={onEdit} remove={() => deleteAsset(p.id)} onDeleted={onDeleted}>
      {p.complexId && (
        <Link to={`/apt/${encodeURIComponent(p.complexId)}`} className={smallButton}>
          단지 시세
        </Link>
      )}
      {p.tenure === 'OWN' ? (
        <Link to={`/listings/new?asset=${p.id}`} className={smallButton}>
          이 집 내놓기
        </Link>
      ) : (
        <Link to="/find/home" className={smallButton}>
          다음 집 찾아보기
        </Link>
      )}
    </ManageButtons>
  )
}

/** 왼쪽에 갈 곳(children), 오른쪽에 고치기·지우기 — 지우기는 한 번 더 묻는다 */
export function ManageButtons({ name, onEdit, remove, onDeleted, children }: { name: string; onEdit: () => void; remove: () => Promise<unknown>; onDeleted: () => void; children?: ReactNode }) {
  const { busy, error, run } = useAction()
  const [asking, setAsking] = useState(false)
  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {children}
        <div className="ml-auto flex gap-2">
          <button type="button" className={smallButton} onClick={onEdit}>
            고치기
          </button>
          <button type="button" className={smallButton} aria-expanded={asking} onClick={() => setAsking(!asking)}>
            지우기
          </button>
        </div>
      </div>
      {asking && (
        <div role="alertdialog" aria-label="지우기 확인" className="mt-3 flex flex-wrap items-center justify-end gap-2 rounded-lg bg-red-500/5 px-3 py-2 text-sm">
          <span className="mr-auto break-keep">‘{name}’을(를) 지울까요? 되돌릴 수 없어요.</span>
          <button type="button" className={smallButton} onClick={() => setAsking(false)}>
            그대로 두기
          </button>
          <button
            type="button"
            className="inline-flex h-8 cursor-pointer items-center rounded-lg bg-red-600 px-3 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
            disabled={busy}
            onClick={async () => {
              if (await run(remove)) onDeleted()
            }}
          >
            지우기
          </button>
        </div>
      )}
      <ErrorLine error={error} />
    </div>
  )
}
