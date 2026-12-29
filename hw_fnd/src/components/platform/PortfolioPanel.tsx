import { type ReactNode, useState } from 'react'
import type { AssetItem, AssetOverview } from '../../api/platform'
import { basisNote, equityText, monthlyLabel, placeLine } from '../../utils/assetText'
import { contractState } from '../../utils/contractDates'
import { formatWon } from '../../utils/format'
import { todayKst } from '../../utils/noticePlaces'
import { signedWon } from '../../utils/platformText'
import { ASSET_SORTS, type AssetSort, monthlyLines, portfolio, sortAssets, upcomingContracts } from '../../utils/portfolio'
import { useHomeCompare } from '../../utils/useHomeCompare'
import { AssetActions, Change, CompareLine, MonthlyList } from './AssetParts'
import { ContractBar, DdayBadge } from './ContractBar'
import { PARTS, cardBox, mutedText } from './styles'

/** 가진 것 모두 — 순자산, 무엇으로 이루어졌는지, 한 달에 드나드는 돈 */
export function PortfolioSummary({ data }: { data: AssetOverview }) {
  const { total, items, presales = [] } = data
  const all = portfolio(items, presales)
  const waiting = presales.some((i) => i.right.interestMode === 'DEFERRED' && i.interestSoFar > 0)
  const parts = [
    { key: 'net', name: '내 몫 (순자산)', amount: total.netWorth, color: PARTS.net },
    { key: 'loan', name: waiting ? '갚을 대출 (쌓인 이자까지)' : '갚을 대출', amount: all.loan, color: PARTS.loan },
    { key: 'held', name: '세입자에게 돌려줄 보증금', amount: all.held, color: PARTS.held },
  ].filter((p) => p.amount !== 0)
  // 빚이 더 많거나 시세를 모르면 막대로 나눌 수 없다 — 숫자만
  const bar = all.value > 0 && total.netWorth > 0
  return (
    <section aria-label="한눈에 보기" className={`${cardBox} sm:p-6`}>
      <div className="grid gap-6 md:grid-cols-[3fr_2fr]">
        <div className="min-w-0">
          <p className={mutedText}>모두 {items.length + presales.length}곳의 순자산</p>
          <p className="mt-1 text-3xl font-bold tabular-nums">{signedWon(total.netWorth)}</p>
          {all.gain != null && (
            <p className="mt-1.5 text-base font-semibold">
              <Change won={all.gain} pct={all.gainPct} />
              <span className={`ml-2 font-normal ${mutedText}`}>{presales.length > 0 ? '산 가격·분양가를 적은 곳 기준' : '산 가격을 적은 집 기준'}</span>
            </p>
          )}
          {bar && (
            <div className="mt-4 flex h-2.5 gap-0.5 overflow-hidden rounded-full" aria-hidden>
              {parts.map((p) => (
                <span key={p.key} className="min-w-1" style={{ background: p.color, flexGrow: p.amount, flexBasis: 0 }} />
              ))}
            </div>
          )}
          <ul className="mt-3 space-y-1.5 text-sm">
            <Row name={`부동산과 맡긴 보증금${total.unknownValues > 0 ? ` (시세를 모르는 ${total.unknownValues}곳 빼고)` : ''}`} value={formatWon(all.value)} />
            {parts.map((p) => (
              <Row key={p.key} name={p.name} value={p.key === 'net' ? signedWon(p.amount) : formatWon(p.amount)} mark={bar ? p.color : undefined} />
            ))}
          </ul>
        </div>
        <div className="min-w-0 border-t border-neutral-100 pt-5 md:border-t-0 md:border-l md:pt-0 md:pl-6 dark:border-neutral-800">
          <p className={mutedText}>{monthlyLabel(all.monthlyNet)} · 모두 더해</p>
          <p className="mt-1 mb-3 text-2xl font-bold tabular-nums">{formatWon(Math.abs(all.monthlyNet))}</p>
          <ul className="space-y-1.5 text-sm">
            {all.monthly.map((l) => (
              <Row key={l.key} name={l.label} value={l.amount < 0 ? `+${formatWon(-l.amount)}` : formatWon(l.amount)} />
            ))}
          </ul>
        </div>
      </div>
    </section>
  )
}

function Row({ name, value, mark }: { name: string; value: string; mark?: string }) {
  return (
    <li className="flex items-center gap-2">
      {mark && <span className="size-2.5 shrink-0 rounded-sm" style={{ background: mark }} aria-hidden />}
      <span className="min-w-0 break-keep text-neutral-500 dark:text-neutral-400">{name}</span>
      <span className="ml-auto shrink-0 font-medium tabular-nums">{value}</span>
    </li>
  )
}

/** 일곱 달 안에 끝나는 계약 — 가까운 순. 누르면 그 집으로 간다 */
export function ContractSchedule({ items, onPick }: { items: AssetItem[]; onPick: (id: string) => void }) {
  const soon = upcomingContracts(items, todayKst())
  if (soon.length === 0) return null
  return (
    <section aria-label="다가오는 만기" className={cardBox}>
      <h2 className="text-sm font-semibold">다가오는 만기</h2>
      <ul className="mt-2 divide-y divide-neutral-100 dark:divide-neutral-800">
        {soon.map(({ item: { property: p }, state }) => (
          <li key={p.id}>
            <button type="button" onClick={() => onPick(p.id)} className="flex w-full cursor-pointer flex-wrap items-center gap-x-3 gap-y-0.5 py-2.5 text-left hover:text-orange-700">
              <DdayBadge state={state} />
              <span className="min-w-0 flex-1 truncate text-sm font-medium">{p.name}</span>
              <span className={`tabular-nums max-sm:w-full ${mutedText}`}>
                {p.contractTo!.replaceAll('-', '.')}
                {p.deposit ? ` · ${p.tenure === 'OWN' ? '돌려줄' : '돌려받을'} 보증금 ${formatWon(p.deposit)}` : ''}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** 가진 부동산 목록 — 한 줄에 시세·오른 폭·계약·한 달 돈, 누르면 자세히 펼친다 */
export function AssetList({
  items,
  open,
  onOpen,
  editing,
  onEdit,
  onDeleted,
  action,
}: {
  items: AssetItem[]
  open: string | null
  onOpen: (id: string | null) => void
  /** 고치는 중인 집과 그 자리에 놓을 양식 */
  editing: { id: string; form: ReactNode } | null
  onEdit: (item: AssetItem) => void
  onDeleted: () => void
  action?: ReactNode
}) {
  const [sort, setSort] = useState<AssetSort>('value')
  const shown = sortAssets(items, sort)
  return (
    <section aria-label="가진 부동산">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <h2 className="text-sm font-semibold">
          가진 부동산 <span className="text-orange-700">{items.length}</span>
        </h2>
        {items.length > 1 && (
          <select
            aria-label="차례"
            value={sort}
            onChange={(e) => setSort(e.target.value as AssetSort)}
            className="h-8 cursor-pointer rounded-lg border border-neutral-200 bg-white px-2 text-xs dark:border-neutral-700 dark:bg-neutral-800"
          >
            {ASSET_SORTS.map(([key, text]) => (
              <option key={key} value={key}>
                {text}
              </option>
            ))}
          </select>
        )}
        <div className="ml-auto">{action}</div>
      </div>
      <ul className="space-y-2">
        {shown.map((i) => (
          <li key={i.property.id} id={`asset-${i.property.id}`} className="scroll-mt-24">
            {editing?.id === i.property.id ? editing.form : <AssetRow item={i} open={open === i.property.id} onToggle={() => onOpen(open === i.property.id ? null : i.property.id)} onEdit={() => onEdit(i)} onDeleted={onDeleted} />}
          </li>
        ))}
      </ul>
    </section>
  )
}

function AssetRow({ item: i, open, onToggle, onEdit, onDeleted }: { item: AssetItem; open: boolean; onToggle: () => void; onEdit: () => void; onDeleted: () => void }) {
  const p = i.property
  const state = contractState(p, todayKst())
  const net = monthlyLines(i).reduce((a, l) => a + l.amount, 0)
  return (
    <div className={`${cardBox} !p-0`}>
      <button type="button" aria-expanded={open} onClick={onToggle} className="grid w-full cursor-pointer grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 rounded-xl p-4 text-left hover:bg-neutral-500/5 md:grid-cols-[2fr_1.3fr_1.2fr_auto]">
        <span className="min-w-0">
          <span className="block truncate font-semibold">{p.name}</span>
          <span className={`block truncate ${mutedText}`}>{placeLine(p)}</span>
        </span>
        <span className="min-w-0 text-right md:text-left">
          <span className="block font-bold tabular-nums">{i.value == null ? '시세 모름' : formatWon(i.value)}</span>
          {i.gainPct != null && <Change pct={i.gainPct} className="block text-xs font-semibold" />}
        </span>
        <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 max-md:col-span-2">
          {state && <DdayBadge state={state} />}
          {net !== 0 && (
            <span className={`tabular-nums ${mutedText}`}>
              한 달 {net < 0 ? '+' : '−'}
              {formatWon(Math.abs(net))}
            </span>
          )}
        </span>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden className={`text-neutral-400 transition-transform max-md:hidden ${open ? 'rotate-180' : ''}`}>
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      {open && <AssetDetail item={i} onEdit={onEdit} onDeleted={onDeleted} />}
    </div>
  )
}

function AssetDetail({ item: i, onEdit, onDeleted }: { item: AssetItem; onEdit: () => void; onDeleted: () => void }) {
  const p = i.property
  const state = contractState(p, todayKst())
  const compared = useHomeCompare(i.value == null ? p : null)
  const facts: [string, ReactNode][] = [
    ['시세 근거', basisNote(i)],
    ['산 가격', p.acquiredPrice ? `${formatWon(p.acquiredPrice)}${p.acquiredOn ? ` · ${p.acquiredOn.replaceAll('-', '.')}` : ''}` : null],
    ['산 뒤로', i.gain != null ? <Change key="g" won={i.gain} pct={i.gainPct} /> : null],
    ['단지 1년 시세', i.growthPct != null ? <Change key="y" pct={i.growthPct} /> : null],
    ['남은 대출', p.loanBalance ? formatWon(p.loanBalance) : null],
    ['돌려줄 보증금', p.deposit ? formatWon(p.deposit) : null],
    ['내 몫', equityText(i)],
    ['최근 거래', compared ? <CompareLine key="c" compared={compared} /> : null],
    ['메모', p.memo && <span key="memo" translate="no">{p.memo}</span>],
  ]
  const lines = monthlyLines(i)
  return (
    <div className="space-y-5 border-t border-neutral-100 p-4 dark:border-neutral-800">
      <div className="grid gap-5 md:grid-cols-[3fr_2fr]">
        <dl className="grid grid-cols-2 content-start gap-x-4 gap-y-3">
          {facts
            .filter(([, v]) => v != null && v !== '')
            .map(([name, value]) => (
              <div key={name} className={`min-w-0 ${name === '메모' || name === '최근 거래' ? 'col-span-2' : ''}`}>
                <dt className={mutedText}>{name}</dt>
                <dd className="mt-0.5 text-sm font-medium break-keep whitespace-pre-line tabular-nums">{value}</dd>
              </div>
            ))}
        </dl>
        <div className="min-w-0 space-y-4">
          {state && (
            <div>
              <p className={`mb-2 ${mutedText}`}>세 준 계약</p>
              <ContractBar property={p} state={state} />
            </div>
          )}
          {lines.length > 0 && (
            <div>
              <p className={`mb-2 ${mutedText}`}>매달 드나드는 돈</p>
              <MonthlyList item={i} />
            </div>
          )}
        </div>
      </div>
      <AssetActions property={p} onEdit={onEdit} onDeleted={onDeleted} />
    </div>
  )
}
