import { useState } from 'react'
import type { InquiryInput, InquiryThread, MessageKind } from '../../api/platform'
import { useAction } from '../../utils/useAction'
import { Chip } from '../ListTemplate'
import { MoneyField, TextAreaField, TextField } from './Fields'
import { ErrorLine } from './PageParts'
import { primaryButton } from './styles'

const KIND_LABEL: Record<MessageKind, string> = { TEXT: '문의', VISIT: '방문 신청', OFFER: '가격 제안' }

/** 한국 시각 지금 — datetime-local 칸의 최솟값 */
function nowKst(): string {
  return new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 16)
}

/** 글·방문 신청·가격 제안 보내기. 파는 쪽은 글과 방문 시간·가격을 되제안할 수 있다 */
export function InquiryComposer({ send, onSent, submitLabel = '보내기' }: { send: (input: InquiryInput) => Promise<InquiryThread>; onSent: (thread: InquiryThread) => void; submitLabel?: string }) {
  const [kind, setKind] = useState<MessageKind>('TEXT')
  const [content, setContent] = useState<string | null>(null)
  const [offerPrice, setOfferPrice] = useState<number | null>(null)
  const [visitAt, setVisitAt] = useState<string | null>(null)
  const { busy, error, run } = useAction()

  return (
    <form
      className="space-y-3"
      onSubmit={async (e) => {
        e.preventDefault()
        let thread: InquiryThread | null = null
        const ok = await run(async () => {
          thread = await send({ kind, content, offerPrice: kind === 'OFFER' ? offerPrice : null, visitAt: kind === 'VISIT' ? visitAt : null })
        })
        if (!ok || !thread) return
        setContent(null)
        setOfferPrice(null)
        setVisitAt(null)
        setKind('TEXT')
        onSent(thread)
      }}
    >
      <div className="flex flex-wrap gap-1.5">
        {(Object.keys(KIND_LABEL) as MessageKind[]).map((k) => (
          <Chip key={k} active={kind === k} onClick={() => setKind(k)}>
            {KIND_LABEL[k]}
          </Chip>
        ))}
      </div>
      {kind === 'OFFER' && <MoneyField label="제안할 가격" value={offerPrice} onChange={setOfferPrice} required hint="상대가 받아들여도 계약은 아니에요. 계약서는 따로 써야 해요." />}
      {kind === 'VISIT' && <TextField label="보러 가고 싶은 때" type="datetime-local" value={visitAt} onChange={setVisitAt} required min={nowKst()} />}
      <TextAreaField label={kind === 'TEXT' ? '내용' : '덧붙일 말 (선택)'} value={content} onChange={setContent} maxLength={1000} rows={3} placeholder="연락처나 주민번호는 적지 마세요." />
      <ErrorLine error={error} />
      <button type="submit" className={`${primaryButton} w-full`} disabled={busy || (kind === 'TEXT' && !content?.trim())}>
        {busy ? '보내는 중…' : submitLabel}
      </button>
    </form>
  )
}
