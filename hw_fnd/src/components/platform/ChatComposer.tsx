import { AnimatePresence, motion } from 'framer-motion'
import { useRef, useState } from 'react'
import type { InquiryInput, InquiryThread, MessageKind } from '../../api/platform'
import { useAction } from '../../utils/useAction'
import { MoneyField, TextField } from './Fields'
import { ErrorLine } from './PageParts'
import { mutedText, primaryButton, smallButton } from './styles'

const EXTRA: Record<Exclude<MessageKind, 'TEXT'>, { icon: string; label: string }> = {
  VISIT: { icon: '📅', label: '방문 신청' },
  OFFER: { icon: '💰', label: '가격 제안' },
}

/** 한국 시각 지금 — datetime-local 칸의 최솟값 */
function nowKst(): string {
  return new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 16)
}

/**
 * 채팅 쓰는 칸 — 글은 바로, 방문 신청·가격 제안은 + 를 눌러서.
 * quick 은 첫 인사로 눌러 보내는 짧은 말 (처음 묻는 칸에서만).
 */
export function ChatComposer({ send, onSent, quick }: { send: (input: InquiryInput) => Promise<InquiryThread>; onSent: (thread: InquiryThread) => void; quick?: readonly string[] }) {
  const [text, setText] = useState('')
  const [menu, setMenu] = useState(false)
  const [extra, setExtra] = useState<Exclude<MessageKind, 'TEXT'> | null>(null)
  const [offerPrice, setOfferPrice] = useState<number | null>(null)
  const [visitAt, setVisitAt] = useState<string | null>(null)
  const { busy, error, run } = useAction()
  const box = useRef<HTMLTextAreaElement>(null)

  const submit = async (input: InquiryInput) => {
    let thread: InquiryThread | null = null
    const ok = await run(async () => {
      thread = await send(input)
    })
    if (!ok || !thread) return
    setText('')
    setExtra(null)
    setOfferPrice(null)
    setVisitAt(null)
    if (box.current) box.current.style.height = ''
    onSent(thread)
  }
  const sendText = () => {
    const content = text.trim()
    if (content) void submit({ kind: 'TEXT', content, offerPrice: null, visitAt: null })
  }
  const ready = extra === 'VISIT' ? visitAt != null : offerPrice != null && offerPrice > 0

  return (
    <div className="space-y-2">
      {quick && !extra && (
        <div className="flex flex-wrap gap-1.5">
          {quick.map((q) => (
            <button key={q} type="button" disabled={busy} className={`${smallButton} rounded-full`} onClick={() => submit({ kind: 'TEXT', content: q, offerPrice: null, visitAt: null })}>
              {q}
            </button>
          ))}
        </div>
      )}
      <AnimatePresence initial={false}>
        {extra && (
          <motion.form
            key={extra}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
            transition={{ duration: 0.18 }}
            className="space-y-3 rounded-xl bg-neutral-50 p-3 dark:bg-neutral-800"
            onSubmit={(e) => {
              e.preventDefault()
              void submit({ kind: extra, content: text.trim() || null, offerPrice: extra === 'OFFER' ? offerPrice : null, visitAt: extra === 'VISIT' ? visitAt : null })
            }}
          >
            {extra === 'OFFER' ? (
              <MoneyField label="제안할 가격" value={offerPrice} onChange={setOfferPrice} required hint="상대가 받아들여도 계약은 아니에요. 계약서는 따로 써야 해요." />
            ) : (
              <TextField label="보러 갈 때" type="datetime-local" value={visitAt} onChange={setVisitAt} required min={nowKst()} />
            )}
            <div className="flex justify-end gap-2">
              <button type="button" className={smallButton} onClick={() => setExtra(null)}>
                취소
              </button>
              <button type="submit" className={`${primaryButton} h-8 px-4 text-xs`} disabled={busy || !ready}>
                {EXTRA[extra].label} 보내기
              </button>
            </div>
          </motion.form>
        )}
      </AnimatePresence>
      <ErrorLine error={error} />
      <div className="flex items-end gap-1.5">
        <button
          type="button"
          aria-label="방문 신청·가격 제안"
          aria-expanded={menu}
          onClick={() => setMenu((v) => !v)}
          className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full text-neutral-500 hover:bg-neutral-100 dark:text-neutral-400 dark:hover:bg-neutral-800"
        >
          <motion.svg animate={{ rotate: menu ? 45 : 0 }} width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
            <path d="M12 5v14M5 12h14" />
          </motion.svg>
        </button>
        <textarea
          ref={box}
          aria-label="보낼 말"
          rows={1}
          maxLength={1000}
          value={text}
          placeholder={extra ? '덧붙일 말 (선택)' : '메시지 보내기'}
          onChange={(e) => {
            setText(e.target.value)
            e.target.style.height = 'auto'
            e.target.style.height = `${Math.min(e.target.scrollHeight, 140)}px`
          }}
          onKeyDown={(e) => {
            // 한글을 조합하는 중의 Enter 는 글자를 끝내는 것이다. 손가락으로 치는 곳에서는 줄을 바꾼다
            if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing || extra || matchMedia('(pointer: coarse)').matches) return
            e.preventDefault()
            sendText()
          }}
          className="max-h-36 min-h-10 min-w-0 flex-1 resize-none rounded-2xl bg-neutral-100 px-4 py-2.5 text-sm leading-5 outline-none placeholder:text-neutral-400 focus:ring-2 focus:ring-orange-500/40 dark:bg-neutral-800"
        />
        {!extra && (
          <button type="button" aria-label="보내기" disabled={busy || !text.trim()} onClick={sendText} className="btn-accent flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full disabled:cursor-default">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M12 19V5M6 11l6-6 6 6" />
            </svg>
          </button>
        )}
      </div>
      <AnimatePresence initial={false}>
        {menu && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.18 }} className="overflow-hidden">
            <div className="flex gap-2 pt-1">
              {(Object.keys(EXTRA) as (keyof typeof EXTRA)[]).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => {
                    setExtra(k)
                    setMenu(false)
                  }}
                  className="flex cursor-pointer items-center gap-2 rounded-xl bg-neutral-100 px-4 py-2.5 text-sm font-medium hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700"
                >
                  <span aria-hidden>{EXTRA[k].icon}</span>
                  {EXTRA[k].label}
                </button>
              ))}
            </div>
            <p className={`pt-2 ${mutedText}`}>연락처나 주민번호는 적지 마세요.</p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
