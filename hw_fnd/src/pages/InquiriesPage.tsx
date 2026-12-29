import { AnimatePresence, motion } from 'framer-motion'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { type InquiryMessage, type InquiryRoom, type InquiryThread, decideInquiry, fetchInquiries, fetchInquiry, sendInquiry } from '../api/platform'
import { ApiProblem } from '../components/ApiProblem'
import { MoreMenu } from '../components/MoreMenu'
import { ChatComposer } from '../components/platform/ChatComposer'
import { ListingPhoto } from '../components/platform/ListingCardItem'
import { Badge, Empty, ErrorLine, Loading, LoginGate, Switch } from '../components/platform/PageParts'
import { mutedText, plainButton, primaryButton } from '../components/platform/styles'
import { useAuthStore, useCurrentUser } from '../store/authStore'
import { useMode } from '../store/mode'
import { type Subject, openSafety } from '../store/safetyStore'
import { useUnreadStore } from '../store/unreadStore'
import { chatLines, chatTime, chatWhen, partnerOf } from '../utils/chat'
import { STAGE_NAME } from '../utils/customers'
import { messageText, priceText } from '../utils/platformText'
import { useAction } from '../utils/useAction'
import { usePolling } from '../utils/usePolling'
import { Memo } from './CustomersPage'
import { UserText } from '../components/UserText'

/** 채팅 — 왼쪽에 방 목록, 오른쪽에 주고받은 글. 좁은 화면에서는 하나씩 화면 가득 */
export function InquiriesPage() {
  const { id } = useParams()
  return (
    <div className="flex h-[calc(100dvh-var(--header-h,57px))] flex-col bg-white text-neutral-900 dark:bg-neutral-900 dark:text-neutral-100">
      <LoginGateCenter>
        <Rooms id={id ?? null} />
      </LoginGateCenter>
    </div>
  )
}

function LoginGateCenter({ children }: { children: React.ReactNode }) {
  const user = useCurrentUser()
  if (user) return children
  return (
    <div className="mx-auto w-full max-w-md px-4 py-16">
      <LoginGate text="궁금한 것은 올린 사람에게 바로 물어보세요" points={['전화번호를 알리지 않고 채팅으로 물어봐요', '보러 갈 날을 잡고 가격을 제안해요', '답이 오면 알림으로 알려 드려요']} browse={{ label: '매물 둘러보기', to: '/listings' }}>{null}</LoginGate>
    </div>
  )
}

type Side = InquiryRoom['side']

function Rooms({ id }: { id: string | null }) {
  const user = useCurrentUser()
  const mode = useMode()
  const [side, setSide] = useState<Side | null>(null)
  const { data, error, reload } = usePolling(user ? user.memberId : null, fetchInquiries, 10_000)
  if (error != null && !data) return <div className="p-6"><ApiProblem error={error} /></div>
  if (!data) return <Loading />
  // 사는 쪽·파는 쪽 채팅이 다 있으면 나눠 보인다 — 처음에는 지금 화면(구매자·판매자)의 것부터
  const sides = new Set(data.map((r) => r.side))
  const mixed = sides.size === 2
  const shownSide: Side = side ?? mode
  const rooms = mixed ? data.filter((r) => r.side === shownSide) : data
  return (
    <div className="mx-auto flex min-h-0 w-full max-w-6xl flex-1 lg:border-x lg:border-neutral-100 dark:lg:border-neutral-800">
      <section aria-label="채팅 목록" className={`flex min-h-0 w-full flex-col lg:w-88 lg:shrink-0 lg:border-r lg:border-neutral-100 dark:lg:border-neutral-800 ${id ? 'hidden lg:flex' : ''}`}>
        <header className="flex items-center gap-2 px-4 pt-4 pb-3">
          <h1 className="text-xl font-bold">채팅</h1>
          {mixed && (
            <div role="radiogroup" aria-label="어느 쪽 채팅" className="ml-auto flex rounded-full bg-neutral-100 p-0.5 text-xs font-semibold dark:bg-neutral-800">
              {(['BUYER', 'SELLER'] as const).map((s) => (
                <button key={s} type="button" role="radio" aria-checked={s === shownSide} onClick={() => setSide(s)} className={`cursor-pointer rounded-full px-3 py-1.5 ${s === shownSide ? 'bg-white shadow-sm dark:bg-neutral-600' : 'text-neutral-500 dark:text-neutral-400'}`}>
                  {s === 'BUYER' ? '구하는 집' : '내 매물'}
                </button>
              ))}
            </div>
          )}
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-4">
          {rooms.length === 0 ? (
            <div className="p-2">
              <Empty
                action={
                  <Link to={mode === 'SELLER' ? '/customers' : '/find'} className={primaryButton}>
                    {mode === 'SELLER' ? '관심 보인 손님 보기' : '집 보러 가기'}
                  </Link>
                }
              >
                {mode === 'SELLER' ? '아직 채팅이 없어요. 관심을 누른 손님에게 먼저 말을 걸어 보세요.' : '아직 채팅이 없어요. 마음에 드는 매물에서 ‘채팅하기’를 눌러 보세요.'}
              </Empty>
            </div>
          ) : (
            <ul>
              {rooms.map((r) => (
                <RoomRow key={r.id} r={r} active={r.id === id} />
              ))}
            </ul>
          )}
        </div>
        {mode === 'BUYER' && <SellerChatSwitch />}
      </section>
      {id ? (
        <Thread key={id} id={id} onChanged={reload} />
      ) : (
        <p className={`hidden flex-1 items-center justify-center lg:flex ${mutedText}`}>왼쪽에서 채팅을 골라 주세요.</p>
      )}
    </div>
  )
}

function RoomRow({ r, active }: { r: InquiryRoom; active: boolean }) {
  return (
    <li>
      <Link to={`/inquiries/${r.id}`} aria-current={active ? 'page' : undefined} className={`flex items-center gap-3 rounded-xl px-2 py-3 ${active ? 'bg-orange-500/10' : 'hover:bg-neutral-50 dark:hover:bg-neutral-800'}`}>
        <ListingPhoto url={r.listing.imageUrl} className="h-13 w-13 shrink-0 rounded-xl" />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5">
            <span className="truncate font-semibold">{partnerOf(r)}</span>
            {r.side === 'SELLER' && <Badge>{STAGE_NAME[r.stage]}</Badge>}
            <span className={`ml-auto shrink-0 ${mutedText}`}>{chatWhen(r.lastMessageAt)}</span>
          </span>
          <span className={`block truncate ${mutedText}`}>{r.listing.title}</span>
          <span className="flex items-center gap-2">
            <span className={`min-w-0 flex-1 truncate text-sm ${r.unread > 0 ? 'font-semibold' : 'text-neutral-500 dark:text-neutral-400'}`} translate={r.last?.kind === 'TEXT' ? 'no' : undefined}>
              {r.last ? messageText(r.last) : ''}
            </span>
            {r.unread > 0 && <span className="shrink-0 rounded-full bg-[#dc2626] px-1.5 text-[11px] leading-4.5 font-bold text-white tabular-nums">{r.unread}</span>}
          </span>
        </span>
      </Link>
    </li>
  )
}

/** 판매자가 먼저 말을 걸어도 되는지 — 관심을 누른 매물에만 */
function SellerChatSwitch() {
  const ok = useAuthStore((s) => s.me?.sellerChatOk)
  const setSellerChat = useAuthStore((s) => s.setSellerChat)
  const { busy, error, run } = useAction()
  if (ok === undefined) return null
  return (
    <div className="border-t border-neutral-100 px-4 py-3 dark:border-neutral-800">
      <Switch
        on={ok === true}
        disabled={busy}
        label="관심 누른 매물의 판매자 채팅 받기"
        note="답하기 전에는 이름이 가려져요"
        onClick={() =>
          run(async () => {
            const saved = await setSellerChat(ok !== true)
            if (!saved.ok) throw new Error(saved.error)
          })
        }
      />
      <ErrorLine error={error} />
    </div>
  )
}

function Thread({ id, onChanged }: { id: string; onChanged: () => void }) {
  const load = useCallback((signal: AbortSignal) => fetchInquiry(id, signal), [id])
  const { data: thread, error, put } = usePolling(id, load, 4_000)
  const { busy, error: failed, run } = useAction()
  const count = thread?.messages.length ?? 0
  const navigate = useNavigate()
  const list = useRef<HTMLDivElement>(null)
  const atEnd = useRef(true)

  useLayoutEffect(() => {
    if (atEnd.current && list.current) list.current.scrollTop = list.current.scrollHeight
  }, [count])
  // 새 글을 읽었으니 목록과 머리줄의 숫자도 다시
  useEffect(() => {
    if (count === 0) return
    onChanged()
    void useUnreadStore.getState().refresh()
    // onChanged 는 화면마다 새로 만들어진다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [count])

  if (error != null && !thread) return <div className="flex-1 p-6"><ApiProblem error={error} /></div>
  if (!thread) return <div className="flex-1"><Loading /></div>
  const { room, messages } = thread
  const update = (t: InquiryThread) => {
    atEnd.current = true
    put(t)
    onChanged()
  }
  const who: Subject = { type: 'CHAT', id: room.id, against: room.side === 'BUYER' ? 'SELLER' : 'BUYER', name: partnerOf(room), label: room.listing.title }
  /** 차단하면 이 방은 목록에서 사라진다 */
  const leave = () => {
    onChanged()
    navigate('/inquiries', { replace: true })
  }
  const decide = (m: InquiryMessage, accept: boolean) => run(async () => update(await decideInquiry(m.id, accept)))
  return (
    <section className="flex min-h-0 min-w-0 flex-1 flex-col" aria-label={`${partnerOf(room)} 채팅`}>
      <header className="flex items-center gap-2 border-b border-neutral-100 px-2 py-2 sm:px-4 dark:border-neutral-800">
        <Link to="/inquiries" aria-label="채팅 목록으로" className="rounded-full p-2 hover:bg-neutral-100 lg:hidden dark:hover:bg-neutral-800">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="m15 5-7 7 7 7" />
          </svg>
        </Link>
        <Link to={`/listings/${room.listing.id}`} className="flex min-w-0 flex-1 items-center gap-3 rounded-lg hover:opacity-80">
          <ListingPhoto url={room.listing.imageUrl} className="h-10 w-10 shrink-0 rounded-lg" />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-bold">{partnerOf(room)}</span>
            <span className={`block truncate ${mutedText}`}>
              {priceText(room.listing)} · {room.listing.title}
            </span>
          </span>
        </Link>
        <MoreMenu
          label="채팅 메뉴"
          items={[
            { label: '이 사람 차단하기', note: '이 사람의 매물·메시지가 모두 안 보여요', run: () => openSafety('block', who, leave) },
            { label: '신고하기', danger: true, run: () => openSafety('report', who, leave) },
          ]}
        />
      </header>
      {room.side === 'SELLER' && (
        <div className="px-3 pb-2 sm:px-4">
          <Memo roomId={room.id} start={room.memo} />
        </div>
      )}
      <div
        ref={list}
        className="min-h-0 flex-1 overflow-y-auto px-3 py-3 sm:px-4"
        onScroll={(e) => {
          const el = e.currentTarget
          atEnd.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80
        }}
      >
        <ol>
          <AnimatePresence initial={false}>
            {chatLines(messages).map(({ message: m, day, first, last }) => (
              <motion.li key={m.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }}>
                {day && <p className={`my-4 text-center ${mutedText}`}>{day}</p>}
                <Bubble m={m} mine={m.side === room.side} first={first} last={last} busy={busy} onDecide={(accept) => decide(m, accept)} />
              </motion.li>
            ))}
          </AnimatePresence>
        </ol>
        <ErrorLine error={failed} />
      </div>
      <footer className="border-t border-neutral-100 px-3 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-4 dark:border-neutral-800">
        {room.waiting ? (
          <p className="rounded-xl bg-neutral-100 px-4 py-3 text-center text-sm break-keep text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300">손님이 답하면 이어서 보낼 수 있어요.</p>
        ) : (
          <ChatComposer send={(input) => sendInquiry(id, input)} onSent={update} />
        )}
      </footer>
    </section>
  )
}

const DECISION = { PENDING: '답을 기다려요', ACCEPTED: '받아들였어요', DECLINED: '거절했어요' }

function Bubble({ m, mine, first, last, busy, onDecide }: { m: InquiryMessage; mine: boolean; first: boolean; last: boolean; busy: boolean; onDecide: (accept: boolean) => void }) {
  const special = m.kind !== 'TEXT'
  return (
    <div className={`flex flex-col ${mine ? 'items-end' : 'items-start'} ${first ? 'mt-3' : 'mt-1'}`}>
      {!mine && first && <p className={`mb-1 ml-1 ${mutedText}`}>{m.senderName}</p>}
      <div className={`flex max-w-[82%] items-end gap-1.5 ${mine ? 'flex-row-reverse' : ''}`}>
        {special ? (
          <div className="min-w-52 rounded-2xl border border-orange-300 bg-white p-3 text-sm dark:border-orange-500/50 dark:bg-neutral-900">
            <p className={mutedText}>{m.kind === 'VISIT' ? '📅 방문 신청' : '💰 가격 제안'}</p>
            <p className="mt-0.5 text-base font-bold tabular-nums">{messageText(m).replace(/^(방문 신청|가격 제안) /, '')}</p>
            {m.content && (
              <div className="mt-1">
                <UserText text={m.content} />
              </div>
            )}
            {m.decision === 'PENDING' && !mine ? (
              <div className="mt-3 flex gap-2">
                <button type="button" className={`${primaryButton} h-9 flex-1 px-3`} disabled={busy} onClick={() => onDecide(true)}>
                  받아들이기
                </button>
                <button type="button" className={`${plainButton} h-9 px-3`} disabled={busy} onClick={() => onDecide(false)}>
                  거절
                </button>
              </div>
            ) : (
              m.decision && (
                <p className="mt-2">
                  <Badge tone={m.decision === 'ACCEPTED' ? 'good' : m.decision === 'DECLINED' ? 'bad' : 'plain'}>{DECISION[m.decision]}</Badge>
                </p>
              )
            )}
            {m.kind === 'OFFER' && m.decision === 'ACCEPTED' && <p className={`mt-2 break-keep ${mutedText}`}>아직 계약된 것은 아니에요. 계약서를 쓰기 전에는 돈을 보내지 마세요.</p>}
          </div>
        ) : (
          <div className={`min-w-0 rounded-2xl px-3.5 py-2 text-sm leading-relaxed ${mine ? 'bg-[#ea580c] text-white' : 'bg-neutral-100 dark:bg-neutral-800'}`}>
            <UserText text={m.content ?? ''} light={mine} />
          </div>
        )}
        {last && <span className="shrink-0 pb-0.5 text-[11px] whitespace-nowrap text-neutral-400">{chatTime(m.createdAt)}</span>}
      </div>
    </div>
  )
}
