import { AnimatePresence, motion } from 'framer-motion'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { type Customer, fetchCustomers, greetCustomer, saveCustomerMemo } from '../api/platform'
import { ApiProblem } from '../components/ApiProblem'
import { ListingPhoto } from '../components/platform/ListingCardItem'
import { Badge, Empty, ErrorLine, Loading, LoginGate, Page } from '../components/platform/PageParts'
import { mutedText, plainButton, primaryButton, smallButton } from '../components/platform/styles'
import { fieldClass } from '../components/RegionMultiPicker'
import { useCurrentUser } from '../store/authStore'
import { STAGES, STAGE_NAME, customersIn, greeting } from '../utils/customers'
import { messageText, momentText, priceText } from '../utils/platformText'
import { useAction } from '../utils/useAction'
import { useLoad } from '../utils/useLoad'

/** 고객관리 — 내 매물에 관심을 보인 손님을 단계별로. 관심만 누른 손님에게는 먼저 말을 건다 */
export function CustomersPage() {
  return (
    <Page title="고객관리" summary="내 매물에 관심을 누르거나 말을 건 손님이에요. 관심만 누른 손님에게 먼저 채팅을 보낼 수 있어요.">
      <LoginGate text="로그인하면 내 매물에 관심을 보인 손님을 볼 수 있어요.">
        <Customers />
      </LoginGate>
    </Page>
  )
}

function Customers() {
  const user = useCurrentUser()
  const [stage, setStage] = useState<string | null>(null)
  const [listingId, setListingId] = useState<string | null>(null)
  const { data, error } = useLoad(user ? user.memberId : null, fetchCustomers)
  if (error != null) return <ApiProblem error={error} />
  if (!data) return <Loading />
  if (data.length === 0) {
    return (
      <Empty
        action={
          <Link to="/sell" className={plainButton}>
            내 매물 보기
          </Link>
        }
      >
        아직 손님이 없어요. 사진과 설명을 채우면 추천에서 관심을 더 받아요.
      </Empty>
    )
  }
  const listings = [...new Map(data.map((c) => [c.listing.id, c.listing])).values()]
  const shown = customersIn(data, stage, listingId)
  return (
    <>
      <div className="grid grid-cols-5 gap-1.5 sm:gap-3" role="group" aria-label="단계">
        {STAGES.map((s) => {
          const n = customersIn(data, s.key, listingId).length
          const on = s.key === stage
          return (
            <button
              key={s.key}
              type="button"
              aria-pressed={on}
              onClick={() => setStage(on ? null : s.key)}
              className={`cursor-pointer rounded-xl border px-1 py-2.5 text-center transition-colors sm:py-3 ${on ? 'border-orange-500 bg-orange-500/10 text-orange-700' : 'border-neutral-200 hover:border-neutral-400 dark:border-neutral-800 dark:hover:border-neutral-600'}`}
            >
              <span className="block text-lg font-bold tabular-nums">{n}</span>
              <span className="block text-xs whitespace-nowrap">{s.label}</span>
            </button>
          )
        })}
      </div>
      {listings.length > 1 && (
        <select aria-label="매물" className={`${fieldClass} w-full sm:w-80`} value={listingId ?? ''} onChange={(e) => setListingId(e.target.value || null)}>
          <option value="">모든 매물</option>
          {listings.map((l) => (
            <option key={l.id} value={l.id}>
              {l.title}
            </option>
          ))}
        </select>
      )}
      {shown.length === 0 && <p className={`py-10 text-center ${mutedText}`}>이 단계에는 손님이 없어요.</p>}
      <ul className="space-y-2">
        <AnimatePresence initial={false} mode="popLayout">
          {shown.map((c) => (
            <motion.li key={c.likeId ?? c.room!.id} layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
              <CustomerItem c={c} />
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
    </>
  )
}

function CustomerItem({ c }: { c: Customer }) {
  const navigate = useNavigate()
  const [text, setText] = useState<string | null>(null)
  const { busy, error, run } = useAction()
  const send = async () => {
    let id: string | null = null
    if (await run(async () => void (id = (await greetCustomer(c.likeId!, text!)).room.id))) navigate(`/inquiries/${id}`)
  }
  return (
    <article className="rounded-xl border border-neutral-200 bg-white p-3 sm:p-4 dark:border-neutral-800 dark:bg-neutral-800/40">
      <div className="flex items-center gap-3">
        <ListingPhoto url={c.listing.imageUrl} className="h-14 w-14 shrink-0 rounded-lg" />
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5">
            <span className="truncate font-bold">{c.name}</span>
            <Badge tone={c.stage === 'OFFER' || c.stage === 'VISIT' ? 'accent' : c.stage === 'TALK' ? 'good' : 'plain'}>{STAGE_NAME[c.stage]}</Badge>
            {(c.room?.unread ?? 0) > 0 && <span className="shrink-0 rounded-full bg-[#dc2626] px-1.5 text-[11px] font-semibold text-white">{c.room!.unread}</span>}
          </p>
          {/* 가격은 잘리면 안 된다 — 좁으면 두 줄 */}
          <p className={`break-keep ${mutedText}`}>
            {c.listing.title} · {priceText(c.listing)}
          </p>
          {/* 휴대폰에서는 한 줄에 다 안 들어간다 — 두 줄까지 */}
          <p className="line-clamp-2 text-sm break-keep">{c.room?.last ? messageText(c.room.last) : `${momentText(c.at)}에 관심을 눌렀어요`}</p>
        </div>
        {c.room ? (
          <Link to={`/inquiries/${c.room.id}`} className={smallButton}>
            채팅
          </Link>
        ) : (
          text == null && (
            <button type="button" className={`${primaryButton} h-8 px-3 text-xs`} onClick={() => setText(greeting(c.listing.title))}>
              말 걸기
            </button>
          )
        )}
      </div>
      {text != null && (
        <form
          className="mt-3 space-y-2"
          onSubmit={(e) => {
            e.preventDefault()
            void send()
          }}
        >
          <textarea aria-label="보낼 말" autoFocus className={`${fieldClass} h-auto w-full py-2 leading-relaxed`} rows={3} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} />
          <p className={mutedText}>손님이 답하기 전에는 한 번만 보낼 수 있어요. 이름은 답을 하면 보여요.</p>
          <ErrorLine error={error} />
          <div className="flex justify-end gap-2">
            <button type="button" className={smallButton} onClick={() => setText(null)}>
              취소
            </button>
            <button type="submit" className={`${primaryButton} h-8 px-4 text-xs`} disabled={busy || !text.trim()}>
              {busy ? '보내는 중…' : '보내기'}
            </button>
          </div>
        </form>
      )}
      {c.room && <Memo roomId={c.room.id} start={c.room.memo} />}
    </article>
  )
}

/** 손님 메모 — 칸을 벗어나면 저장한다 */
export function Memo({ roomId, start }: { roomId: string; start: string | null }) {
  const [saved, setSaved] = useState(start ?? '')
  const [text, setText] = useState(saved)
  const { busy, error, run } = useAction()
  const save = async () => {
    const next = text.trim()
    if (next !== saved && (await run(() => saveCustomerMemo(roomId, next || null)))) setSaved(next)
  }
  return (
    <div className="mt-2">
      <input
        aria-label="손님 메모"
        className="w-full rounded-lg bg-neutral-50 px-3 py-1.5 text-sm outline-none placeholder:text-neutral-400 focus:ring-2 focus:ring-orange-500/40 dark:bg-neutral-800"
        placeholder="메모 (나만 보여요)"
        maxLength={500}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && e.currentTarget.blur()}
      />
      {busy && <p className={mutedText}>저장하는 중…</p>}
      <ErrorLine error={error} />
    </div>
  )
}
