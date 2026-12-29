import { Link } from 'react-router-dom'
import { type Brokerage, cancelBrokerage, decideBrokerage } from '../../api/platform'
import { priceText } from '../../utils/platformText'
import { useAction } from '../../utils/useAction'
import { Badge, ErrorLine } from './PageParts'
import { cardBox, mutedText, primaryButton, smallButton } from './styles'
import { UserText } from '../UserText'

const STATUS: Record<Brokerage['status'], { label: string; tone: 'plain' | 'accent' | 'good' | 'bad' }> = {
  REQUESTED: { label: '답을 기다려요', tone: 'accent' },
  ACCEPTED: { label: '맡고 있어요', tone: 'good' },
  DECLINED: { label: '거절', tone: 'bad' },
  CANCELLED: { label: '끝남', tone: 'plain' },
}

/** 중개 의뢰 — 받은 것은 받아들이거나 거절하고, 보낸 것은 거둔다 */
export function BrokerageList({ list, reload }: { list: Brokerage[]; reload: () => void }) {
  return (
    <ul className="space-y-2">
      {list.map((b) => (
        <Row key={b.id} b={b} reload={reload} />
      ))}
    </ul>
  )
}

function Row({ b, reload }: { b: Brokerage; reload: () => void }) {
  const { busy, error, run } = useAction()
  const act = async (action: () => Promise<unknown>) => {
    if (await run(action)) reload()
  }
  const s = STATUS[b.status]
  return (
    <li className={cardBox}>
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={s.tone}>{s.label}</Badge>
        <Link to={`/listings/${b.listing.id}`} className="min-w-0 flex-1 truncate text-sm font-semibold hover:underline">
          {b.listing.title}
        </Link>
        <span className="text-sm tabular-nums">{priceText(b.listing)}</span>
      </div>
      <p className={`mt-1 ${mutedText}`}>
        {b.listing.address} · {b.received ? '받은 의뢰' : b.broker.officeName}
      </p>
      {b.message && (
        <div className="mt-2 text-sm">
          <UserText text={b.message} />
        </div>
      )}
      <div className="mt-3 flex gap-2">
        {b.received && b.status === 'REQUESTED' && (
          <>
            <button type="button" className={`${primaryButton} h-8 px-3 text-xs`} disabled={busy} onClick={() => act(() => decideBrokerage(b.id, true))}>
              맡기
            </button>
            <button type="button" className={smallButton} disabled={busy} onClick={() => act(() => decideBrokerage(b.id, false))}>
              거절
            </button>
          </>
        )}
        {(b.status === 'ACCEPTED' || (b.status === 'REQUESTED' && !b.received)) && (
          <button
            type="button"
            className={smallButton}
            disabled={busy}
            onClick={() => {
              if (window.confirm(b.status === 'ACCEPTED' ? '중개를 그만둘까요? 맡은 중개사는 동·호수와 채팅을 더 볼 수 없어요.' : '의뢰를 거둘까요?')) void act(() => cancelBrokerage(b.id))
            }}
          >
            {b.status === 'ACCEPTED' ? '중개 그만두기' : '의뢰 거두기'}
          </button>
        )}
      </div>
      <ErrorLine error={error} />
    </li>
  )
}
