import type { ReactNode } from 'react'
import type { AssetItem } from '../../api/platform'
import { basisNote, equityText, monthlyLabel, placeLine } from '../../utils/assetText'
import { contractState, dday } from '../../utils/contractDates'
import { formatWon } from '../../utils/format'
import { todayKst } from '../../utils/noticePlaces'
import { TENURE_LABEL, signedWon } from '../../utils/platformText'
import { monthlyLines } from '../../utils/portfolio'
import { useHomeCompare } from '../../utils/useHomeCompare'
import { AssetActions, Change, CompareLine, MonthlyList } from './AssetParts'
import { ContractBar } from './ContractBar'
import { Badge } from './PageParts'
import { cardBox, mutedText, smallButton } from './styles'

/**
 * 지금 사는 집 — 자가면 시세와 산 뒤 오른 폭, 전세·월세면 만기까지 남은 날이 가장 크게.
 * 매달 나가는 돈은 어느 쪽이든 오른쪽(휴대폰은 아래)에
 */
export function HomeCard({ item: i, onEdit, onDeleted }: { item: AssetItem; onEdit: () => void; onDeleted: () => void }) {
  const p = i.property
  const own = p.tenure === 'OWN'
  const lines = monthlyLines(i)
  const net = lines.reduce((a, l) => a + l.amount, 0)
  return (
    <section aria-label="지금 사는 집" className={`${cardBox} sm:p-6`}>
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-lg font-bold">{p.name}</h2>
        <Badge tone="accent">지금 사는 집</Badge>
        <Badge>{TENURE_LABEL[p.tenure]}</Badge>
      </div>
      <p className={`mt-1 break-keep ${mutedText}`}>{placeLine(p)}</p>

      <div className="mt-5 grid gap-6 md:grid-cols-[3fr_2fr]">
        <div className="min-w-0">{own ? <Owned item={i} onEdit={onEdit} /> : <Rented item={i} onEdit={onEdit} />}</div>
        <div className="min-w-0 border-t border-neutral-100 pt-5 md:border-t-0 md:border-l md:pt-0 md:pl-6 dark:border-neutral-800">
          <p className={mutedText}>{monthlyLabel(net)}</p>
          {lines.length > 0 ? (
            <>
              <p className="mt-1 mb-3 text-2xl font-bold tabular-nums">{formatWon(Math.abs(net))}</p>
              <MonthlyList item={i} />
            </>
          ) : (
            <Ask onClick={onEdit} button="적기">
              {own ? '대출과 관리비를 적으면 한 달에 나가는 돈을 모아 드려요.' : '월세·대출·관리비를 적으면 한 달에 나가는 돈을 모아 드려요.'}
            </Ask>
          )}
        </div>
      </div>
      <div className="mt-6 border-t border-neutral-100 pt-4 dark:border-neutral-800">
        <AssetActions property={p} onEdit={onEdit} onDeleted={onDeleted} />
      </div>
    </section>
  )
}

function Owned({ item: i, onEdit }: { item: AssetItem; onEdit: () => void }) {
  const p = i.property
  // 평가액이 없는 빌라·오피스텔은 주변의 최근 거래로 견준다
  const compared = useHomeCompare(i.value == null ? p : null)
  return (
    <>
      <p className={mutedText}>지금 시세 · {basisNote(i)}</p>
      <p className="mt-1 text-3xl font-bold tabular-nums">{i.value == null ? '아직 몰라요' : formatWon(i.value)}</p>
      {i.gain != null && (
        <p className="mt-1.5 text-base font-semibold">
          <Change won={i.gain} pct={i.gainPct} />
          <span className={`ml-2 font-normal ${mutedText}`}>
            {formatWon(p.acquiredPrice!)}에 샀어요{p.acquiredOn ? ` · ${p.acquiredOn.replaceAll('-', '.')}` : ''}
          </span>
        </p>
      )}
      {compared && (
        <div className="mt-3">
          <CompareLine compared={compared} />
        </div>
      )}
      {i.value != null && i.gain == null && (
        <Ask onClick={onEdit} button="산 가격 적기">
          산 가격을 적으면 지금까지 얼마나 올랐는지 보여 드려요.
        </Ask>
      )}
      <Facts
        rows={[
          ['대출을 뺀 내 몫', equityText(i)],
          ['남은 대출', p.loanBalance ? formatWon(p.loanBalance) : null],
          ['단지 1년 시세', i.growthPct == null ? null : <Change key="g" pct={i.growthPct} />],
        ]}
      />
    </>
  )
}

function Rented({ item: i, onEdit }: { item: AssetItem; onEdit: () => void }) {
  const p = i.property
  const state = contractState(p, todayKst())
  const compared = useHomeCompare(p)
  return (
    <>
      {p.tenure !== 'FREE' &&
        (state ? (
          <>
            <p className={mutedText}>계약 만기까지</p>
            <p className="mt-1 mb-3 text-3xl font-bold tabular-nums">{dday(state.left)}</p>
            <ContractBar property={p} state={state} />
          </>
        ) : (
          <>
            <p className={mutedText}>계약 만기까지</p>
            <p className="mt-1 text-3xl font-bold">아직 몰라요</p>
            <Ask onClick={onEdit} button="만기일 적기">
              만기일을 적으면 6개월·3개월·1개월 전에 알려 드리고, 갱신을 요구할 수 있는 때를 보여 드려요.
            </Ask>
          </>
        ))}
      <Facts
        rows={[
          ['보증금', p.deposit ? formatWon(p.deposit) : null],
          ['남은 대출', p.loanBalance ? formatWon(p.loanBalance) : null],
          ['대출을 뺀 돌려받을 돈', p.loanBalance && i.equity != null ? signedWon(i.equity) : null],
          ['요즘 시세', compared ? <CompareLine key="c" compared={compared} /> : null],
        ]}
      />
    </>
  )
}

function Facts({ rows }: { rows: [string, ReactNode][] }) {
  const shown = rows.filter(([, v]) => v != null)
  if (shown.length === 0) return null
  return (
    <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
      {shown.map(([name, value]) => (
        <div key={name} className={`min-w-0 ${name === '요즘 시세' ? 'col-span-full' : ''}`}>
          <dt className={mutedText}>{name}</dt>
          <dd className="mt-0.5 font-semibold break-keep tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  )
}

/** 비어 있는 칸 — 적으면 무엇이 보이는지와 바로 적는 단추 */
function Ask({ children, button, onClick }: { children: ReactNode; button: string; onClick: () => void }) {
  return (
    <div className="mt-2">
      <p className="text-sm break-keep text-neutral-500 dark:text-neutral-400">{children}</p>
      <button type="button" className={`${smallButton} mt-2`} onClick={onClick}>
        {button}
      </button>
    </div>
  )
}
