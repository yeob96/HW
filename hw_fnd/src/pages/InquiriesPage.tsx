import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { type InquiryMessage, type InquiryThread, decideInquiry, fetchInquiries, fetchInquiry, sendInquiry } from '../api/platform'
import { ApiProblem } from '../components/ApiProblem'
import { InquiryComposer } from '../components/platform/InquiryComposer'
import { ListingPhoto } from '../components/platform/ListingCardItem'
import { Badge, Empty, ErrorLine, Loading, LoginGate, Page } from '../components/platform/PageParts'
import { cardBox, mutedText, primaryButton, smallButton } from '../components/platform/styles'
import { useCurrentUser } from '../store/authStore'
import { messageText, momentText, priceText } from '../utils/platformText'
import { useAction } from '../utils/useAction'
import { useLoad } from '../utils/useLoad'

const DECISION_LABEL = { PENDING: '답을 기다려요', ACCEPTED: '받아들였어요', DECLINED: '거절했어요' }

/** 매물 문의 — 왼쪽에 문의방 목록, 오른쪽에 주고받은 글 */
export function InquiriesPage() {
  return (
    <Page title="매물 문의" summary="구매자와 집주인·중개사가 주고받은 문의, 방문 신청, 가격 제안이에요.">
      <LoginGate text="로그인하면 주고받은 문의를 볼 수 있어요.">
        <Rooms />
      </LoginGate>
    </Page>
  )
}

function Rooms() {
  const { id } = useParams()
  const user = useCurrentUser()
  const [version, setVersion] = useState(0)
  // 방을 열면 읽음이 되므로 목록을 다시 받는다
  const { data, error } = useLoad(user ? `${user.memberId}:${id ?? ''}:${version}` : null, fetchInquiries, id ? 400 : 0)
  if (error != null) return <ApiProblem error={error} />
  if (!data) return <Loading />
  if (data.length === 0) {
    return (
      <Empty
        action={
          <Link to="/listings" className={primaryButton}>
            매물 보러 가기
          </Link>
        }
      >
        아직 주고받은 문의가 없어요.
      </Empty>
    )
  }
  return (
    <div className="grid gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
      <ul className={`space-y-2 ${id ? 'hidden lg:block' : ''}`}>
        {data.map((r) => (
          <li key={r.id}>
            <Link
              to={`/inquiries/${r.id}`}
              aria-current={r.id === id ? 'page' : undefined}
              className={`flex gap-3 rounded-xl border p-3 ${r.id === id ? 'border-orange-400 bg-orange-50 dark:border-orange-500/60 dark:bg-orange-500/10' : 'border-neutral-200 hover:border-neutral-400 dark:border-neutral-800 dark:hover:border-neutral-600'}`}
            >
              <ListingPhoto url={r.listing.imageUrl} className="h-14 w-14 shrink-0 rounded-lg" />
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5">
                  <Badge tone={r.side === 'SELLER' ? 'accent' : 'plain'}>{r.side === 'SELLER' ? '받은 문의' : '내 문의'}</Badge>
                  <span className={`ml-auto shrink-0 ${mutedText}`}>{momentText(r.lastMessageAt)}</span>
                </span>
                <span className="mt-1 block truncate text-sm font-medium">{r.listing.title}</span>
                <span className="flex items-center gap-2">
                  <span className={`min-w-0 flex-1 truncate ${mutedText}`}>{r.last ? messageText(r.last) : ''}</span>
                  {r.unread > 0 && <span className="shrink-0 rounded-full bg-orange-600 px-1.5 text-[11px] font-semibold text-white">{r.unread}</span>}
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {id ? <Thread key={id} id={id} onChanged={() => setVersion((v) => v + 1)} /> : <p className={`hidden py-16 text-center lg:block ${mutedText}`}>왼쪽에서 문의를 골라 주세요.</p>}
    </div>
  )
}

function Thread({ id, onChanged }: { id: string; onChanged: () => void }) {
  const [fresh, setFresh] = useState<InquiryThread | null>(null)
  const { data, error } = useLoad(id, (signal) => fetchInquiry(id, signal))
  const { busy, error: failed, run } = useAction()
  const thread = fresh ?? data
  if (error != null) return <ApiProblem error={error} />
  if (!thread) return <Loading />
  const { room, messages } = thread
  const update = (t: InquiryThread) => {
    setFresh(t)
    onChanged()
  }
  const decide = (m: InquiryMessage, accept: boolean) => run(async () => update(await decideInquiry(m.id, accept)))
  return (
    <section className="min-w-0 space-y-3" aria-label="주고받은 글">
      <Link to="/inquiries" className={`${smallButton} lg:hidden`}>
        문의 목록
      </Link>
      <Link to={`/listings/${room.listing.id}`} className={`${cardBox} block hover:border-neutral-400 dark:hover:border-neutral-600`}>
        <span className="text-sm font-semibold">{room.listing.title}</span>
        <span className={`block ${mutedText}`}>
          {priceText(room.listing)} · {room.side === 'SELLER' ? `${room.buyerName} 님의 문의` : (room.listing.broker?.officeName ?? '집주인 직접')}
        </span>
      </Link>
      <ol className="space-y-2">
        {messages.map((m) => {
          const mine = m.side === room.side
          return (
            <li key={m.id} className={`flex ${mine ? 'justify-end' : ''}`}>
              <div className={`max-w-[85%] rounded-xl px-3 py-2 text-sm ${mine ? 'bg-orange-500/10' : 'bg-neutral-100 dark:bg-neutral-800'}`}>
                <p className={mutedText}>
                  {m.senderName} · {momentText(m.createdAt)}
                </p>
                {m.kind !== 'TEXT' && <p className="mt-1 font-semibold">{messageText(m)}</p>}
                {m.content && <p className="mt-1 whitespace-pre-line">{m.content}</p>}
                {m.decision &&
                  (m.decision === 'PENDING' && !mine ? (
                    <div className="mt-2 flex gap-2">
                      <button type="button" className={smallButton} disabled={busy} onClick={() => decide(m, true)}>
                        받아들이기
                      </button>
                      <button type="button" className={smallButton} disabled={busy} onClick={() => decide(m, false)}>
                        거절
                      </button>
                    </div>
                  ) : (
                    <p className="mt-1">
                      <Badge tone={m.decision === 'ACCEPTED' ? 'good' : m.decision === 'DECLINED' ? 'bad' : 'plain'}>{DECISION_LABEL[m.decision]}</Badge>
                    </p>
                  ))}
              </div>
            </li>
          )
        })}
      </ol>
      <ErrorLine error={failed} />
      <div className={cardBox}>
        <InquiryComposer send={(input) => sendInquiry(id, input)} onSent={update} />
        <p className={`mt-3 break-keep ${mutedText}`}>가격을 받아들여도 계약이 된 것은 아니에요. 계약서를 쓰기 전에는 돈을 보내지 마세요.</p>
      </div>
    </section>
  )
}
