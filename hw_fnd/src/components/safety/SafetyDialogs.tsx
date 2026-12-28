import { AnimatePresence } from 'framer-motion'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { REPORT_MAX_DETAIL, REPORT_MAX_IMAGES, type ReportReason, attachReportImages, blockPerson, fetchReportReasons, sendReport } from '../../api/safety'
import { type Subject, useSafetyStore } from '../../store/safetyStore'
import { shrinkImage } from '../../utils/shrinkImage'
import { useAction } from '../../utils/useAction'
import { useLoad } from '../../utils/useLoad'
import { ErrorLine, Loading } from '../platform/PageParts'
import { mutedText, plainButton, primaryButton } from '../platform/styles'
import { Sheet } from './Sheet'

/** 신고 창과 차단 창 — 어느 화면에서든 store/safetyStore 의 openSafety 로 연다 */
export function SafetyDialogs() {
  const dialog = useSafetyStore((s) => s.dialog)
  const close = useSafetyStore((s) => s.close)
  const changed = useSafetyStore((s) => s.changed)
  const blocked = () => {
    changed()
    dialog?.onBlocked?.()
  }
  return (
    <AnimatePresence>
      {dialog?.kind === 'report' && <ReportSheet key={`r${dialog.who.id}`} who={dialog.who} onClose={close} onBlocked={blocked} />}
      {dialog?.kind === 'block' && <BlockSheet key={`b${dialog.who.id}`} who={dialog.who} onClose={close} onBlocked={blocked} />}
    </AnimatePresence>
  )
}

const WHERE = '회원정보의 ‘차단·신고’'

function BlockSheet({ who, onClose, onBlocked }: { who: Subject; onClose: () => void; onBlocked: () => void }) {
  const { busy, error, run } = useAction()
  return (
    <Sheet label="차단하기" onClose={onClose}>
      <div className="p-6 pb-8 sm:pb-6">
        <h2 className="text-lg font-bold break-keep">{who.name}님을 차단할까요?</h2>
        <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm break-keep text-neutral-600 dark:text-neutral-300">
          <li>이 사람의 매물·메시지·글이 나에게 보이지 않아요.</li>
          <li>서로 채팅을 보낼 수 없어요. 상대에게 차단했다고 알리지는 않아요.</li>
          <li>{WHERE}에서 언제든 풀 수 있어요.</li>
        </ul>
        {who.type === 'LISTING' && <p className={`mt-3 break-keep ${mutedText}`}>이 매물 하나만 그만 보고 싶다면 차단 대신 ‘추천에서 안 보기’를 써 주세요.</p>}
        <ErrorLine error={error} />
        <div className="mt-5 flex gap-2">
          <button type="button" className={`${plainButton} h-12 flex-1`} onClick={onClose}>
            취소
          </button>
          <button
            type="button"
            className={`${primaryButton} h-12 flex-1`}
            disabled={busy}
            onClick={async () => {
              if (!(await run(() => blockPerson(who.type, who.id)))) return
              onClose()
              onBlocked()
            }}
          >
            차단하기
          </button>
        </div>
      </div>
    </Sheet>
  )
}

/** 돈을 보냈거나 위험할 수 있는 일 — 여기 신고만으로는 늦다 */
const URGENT = ['FRAUD', 'THREAT', 'COERCION', 'SEXUAL']

function ReportSheet({ who, onClose, onBlocked }: { who: Subject; onClose: () => void; onBlocked: () => void }) {
  const { data: reasons, error: failed } = useLoad(who.against, (signal) => fetchReportReasons(who.against, signal))
  const [chosen, setChosen] = useState<string[]>([])
  const [detail, setDetail] = useState('')
  const [block, setBlock] = useState(false)
  const [photos, setPhotos] = useState<{ key: string; file: File; url: string }[]>([])
  const [done, setDone] = useState<{ blocked: boolean; photosFailed: boolean } | null>(null)
  const { busy, error, run, setError } = useAction()
  const picker = useRef<HTMLInputElement>(null)

  const latest = useRef(photos)
  useEffect(() => {
    latest.current = photos
  }, [photos])
  useEffect(() => () => latest.current.forEach((p) => URL.revokeObjectURL(p.url)), [])

  const toggle = (code: string) => setChosen((c) => (c.includes(code) ? c.filter((x) => x !== code) : [...c, code]))
  const picked = reasons?.filter((r) => chosen.includes(r.code)) ?? []
  const manner = picked.length > 0 && picked.every((r) => r.group === 'MANNER')
  const needsText = chosen.includes('ETC') && !detail.trim()

  const add = (list: FileList | null) => {
    const files = [...(list ?? [])].filter((f) => f.type.startsWith('image/'))
    const room = REPORT_MAX_IMAGES - photos.length
    setError(files.length > room ? `사진은 ${REPORT_MAX_IMAGES}장까지 붙일 수 있어요.` : null)
    setPhotos((all) => [...all, ...files.slice(0, room).map((file) => ({ key: crypto.randomUUID?.() ?? `${file.name}${Math.random()}`, file, url: URL.createObjectURL(file) }))])
  }
  const send = () =>
    run(async () => {
      const { id } = await sendReport({ targetType: who.type, targetId: who.id, reasons: chosen, detail: detail.trim() || null, block })
      // 신고는 이미 들어갔다 — 사진만 실패하면 그렇게 알린다
      let photosFailed = false
      if (photos.length > 0) {
        try {
          await attachReportImages(id, await Promise.all(photos.map((p) => shrinkImage(p.file))))
        } catch {
          photosFailed = true
        }
      }
      setDone({ blocked: block, photosFailed })
    })
  const finish = () => {
    onClose()
    if (done?.blocked) onBlocked()
  }

  if (done) {
    return (
      <Sheet label="신고했어요" onClose={finish}>
        <div className="p-6 pb-8 text-center sm:pb-6">
          <h2 className="text-lg font-bold">신고를 받았어요</h2>
          <p className="mt-2 text-sm break-keep text-neutral-600 dark:text-neutral-300">
            {manner ? 'AI 가 먼저 살펴보고, 애매하면 사람이 다시 봐요.' : '관리자가 증거를 직접 살펴봐요.'} 결과는 알림으로 알려 드리고, {WHERE}에서도 볼 수 있어요.
          </p>
          {done.blocked && <p className="mt-2 text-sm font-medium break-keep">{who.name}님의 매물·메시지는 이제 보이지 않아요.</p>}
          {done.photosFailed && <p className="mt-2 text-sm break-keep text-red-600 dark:text-red-400">다만 사진은 올리지 못했어요. 글로 적은 내용은 들어갔어요.</p>}
          <button type="button" className={`${primaryButton} mt-5 h-12 w-full`} onClick={finish}>
            확인
          </button>
        </div>
      </Sheet>
    )
  }
  return (
    <Sheet label="신고하기" onClose={onClose} wide>
      <header className="border-b border-neutral-100 px-5 pt-5 pb-3 sm:px-6 dark:border-neutral-800">
        <h2 className="text-lg font-bold">신고하기</h2>
        <p className={`mt-0.5 truncate ${mutedText}`}>
          {who.name} · {who.label}
        </p>
      </header>
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-5 py-4 sm:px-6">
        {failed != null ? (
          <p className="text-sm">신고 사유를 불러오지 못했어요. 잠시 뒤 다시 열어 주세요.</p>
        ) : !reasons ? (
          <Loading />
        ) : (
          <>
            <Group title="비매너 행위" note="여러 개 고를 수 있어요" of={reasons.filter((r) => r.group === 'MANNER')} chosen={chosen} onToggle={toggle} />
            <Group title="불법 행위" of={reasons.filter((r) => r.group === 'ILLEGAL')} chosen={chosen} onToggle={toggle} />
            <Group title="그 밖에" of={reasons.filter((r) => r.group === 'ETC')} chosen={chosen} onToggle={toggle} />
          </>
        )}
        {picked.length > 0 && (
          <div className="space-y-1.5 rounded-xl bg-neutral-500/8 px-3.5 py-3 text-[13px] break-keep">
            <p>{manner ? '비매너만 고르면 AI 가 먼저 보고, 확실할 때만 제재해요. 애매하면 사람이 봐요.' : '관리자가 증거를 직접 보고 법적으로 책임이 있는지 따져 처리해요. 날짜·금액·주고받은 말을 적어 주시면 도움이 돼요.'}</p>
            {picked.some((r) => r.law) && <p className={mutedText}>관련 법: {[...new Set(picked.map((r) => r.law).filter(Boolean))].join(' · ')}</p>}
            {picked.some((r) => URGENT.includes(r.code)) && <p className="font-semibold text-red-600 dark:text-red-400">돈을 보냈거나 위협을 느낀다면 기다리지 말고 경찰(112)에 바로 신고해 주세요.</p>}
          </div>
        )}
        <div>
          <label className="block text-sm font-semibold" htmlFor="report-detail">
            어떤 일이 있었나요? {chosen.includes('ETC') ? <span className="text-orange-600 dark:text-orange-400">(꼭 적어 주세요)</span> : <span className="font-normal text-neutral-500 dark:text-neutral-400">(선택)</span>}
          </label>
          <textarea
            id="report-detail"
            value={detail}
            maxLength={REPORT_MAX_DETAIL}
            rows={3}
            onChange={(e) => setDetail(e.target.value)}
            className="mt-1.5 w-full resize-none rounded-xl border border-neutral-200 bg-transparent px-3 py-2.5 text-sm leading-relaxed outline-none focus:border-orange-400 dark:border-neutral-700"
          />
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            {photos.map((p) => (
              <span key={p.key} className="relative h-14 w-14 overflow-hidden rounded-lg border border-neutral-200 dark:border-neutral-700">
                <img src={p.url} alt="" className="h-full w-full object-cover" />
                <button
                  type="button"
                  aria-label="이 사진 빼기"
                  className="absolute top-0.5 right-0.5 flex h-5 w-5 cursor-pointer items-center justify-center rounded-full bg-black/60 text-xs text-white"
                  onClick={() => {
                    URL.revokeObjectURL(p.url)
                    setPhotos((all) => all.filter((x) => x !== p))
                  }}
                >
                  ×
                </button>
              </span>
            ))}
            {photos.length < REPORT_MAX_IMAGES && (
              <button type="button" className={`${plainButton} h-9 px-3 text-xs`} onClick={() => picker.current?.click()}>
                캡처·사진 붙이기
              </button>
            )}
            <span className={mutedText}>관리자만 봐요{photos.length > 0 && ` · ${photos.length}/${REPORT_MAX_IMAGES}`}</span>
            <input
              ref={picker}
              type="file"
              hidden
              multiple
              accept="image/jpeg,image/png,image/gif,image/webp"
              onChange={(e) => {
                add(e.target.files)
                e.target.value = ''
              }}
            />
          </div>
        </div>
      </div>
      <footer className="border-t border-neutral-100 px-5 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:px-6 dark:border-neutral-800">
        <label className="flex cursor-pointer items-start gap-2.5 text-sm">
          <input type="checkbox" className="mt-0.5 h-4 w-4 accent-orange-600" checked={block} onChange={(e) => setBlock(e.target.checked)} />
          <span>
            <span className="font-medium">이 사람의 매물·메시지 안 보기</span>
            <span className={`block ${mutedText}`}>신고와 함께 차단해요. 언제든 풀 수 있어요.</span>
          </span>
        </label>
        <ErrorLine error={error} />
        <div className="mt-3 flex gap-2">
          <button type="button" className={`${plainButton} h-12 flex-1`} onClick={onClose}>
            취소
          </button>
          <button type="button" className={`${primaryButton} h-12 flex-[2]`} disabled={busy || chosen.length === 0 || needsText} onClick={send}>
            {busy ? '보내는 중…' : chosen.length > 1 ? `${chosen.length}가지로 신고하기` : '신고하기'}
          </button>
        </div>
        <p className={`mt-2 text-center break-keep ${mutedText}`}>
          사실이 아닌 줄 알면서 거듭 신고하면 이용이 제한될 수 있어요.{' '}
          <Link to="/legal/policy" target="_blank" className="underline underline-offset-2">
            운영정책
          </Link>
        </p>
      </footer>
    </Sheet>
  )
}

function Group({ title, note, of, chosen, onToggle }: { title: string; note?: ReactNode; of: ReportReason[]; chosen: string[]; onToggle: (code: string) => void }) {
  if (of.length === 0) return null
  return (
    <fieldset>
      <legend className="text-sm font-semibold">
        {title} {note && <span className="ml-1 text-xs font-normal text-neutral-500 dark:text-neutral-400">{note}</span>}
      </legend>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {of.map((r) => (
          <ReasonChip key={r.code} on={chosen.includes(r.code)} onClick={() => onToggle(r.code)}>
            {r.label}
          </ReasonChip>
        ))}
      </div>
    </fieldset>
  )
}

/** 여러 개 고르는 사유 — 고르면 ✓ */
export function ReasonChip({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={on}
      onClick={onClick}
      className={`cursor-pointer rounded-full border px-3 py-1.5 text-left text-[13px] break-keep transition-colors ${
        on ? 'border-orange-500 bg-orange-500/10 font-semibold text-orange-700' : 'border-neutral-200 text-neutral-700 hover:border-neutral-400 dark:border-neutral-700 dark:text-neutral-200 dark:hover:border-neutral-500'
      }`}
    >
      {on && <span aria-hidden>✓ </span>}
      {children}
    </button>
  )
}
