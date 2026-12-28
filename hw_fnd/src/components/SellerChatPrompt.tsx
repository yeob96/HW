import { AnimatePresence, motion } from 'framer-motion'
import { useEffect } from 'react'
import { useAuthStore } from '../store/authStore'
import { useUiStore } from '../store/uiStore'
import { useAction } from '../utils/useAction'
import { ErrorLine } from './platform/PageParts'
import { mutedText, plainButton, primaryButton } from './platform/styles'

/** 매물에 처음 관심을 눌렀을 때 한 번 — 판매자가 먼저 채팅을 보내도 되는지 */
export function SellerChatPrompt() {
  const open = useUiStore((s) => s.sellerChatOpen)
  const close = useUiStore((s) => s.closeSellerChat)
  const setSellerChat = useAuthStore((s) => s.setSellerChat)
  const { busy, error, run } = useAction()
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, close])
  const answer = async (ok: boolean) => {
    const done = await run(async () => {
      const saved = await setSellerChat(ok)
      if (!saved.ok) throw new Error(saved.error)
    })
    if (done) close()
  }
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-[110] flex items-end justify-center bg-black/40 sm:items-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={close}>
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="판매자 채팅 받기"
            className="w-full rounded-t-3xl bg-white p-6 pb-8 text-center text-neutral-900 sm:max-w-sm sm:rounded-3xl sm:pb-6 dark:bg-neutral-900 dark:text-neutral-100"
            initial={{ y: 80, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 80, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 420, damping: 36 }}
            onClick={(e) => e.stopPropagation()}
          >
            <p className="text-3xl" aria-hidden>
              💬
            </p>
            <h2 className="mt-2 text-lg font-bold break-keep">관심 누른 매물의 판매자가 먼저 말을 걸어도 될까요?</h2>
            <p className={`mt-2 break-keep ${mutedText}`}>답하기 전에는 이름이 가려져 보이고, 판매자는 한 번만 보낼 수 있어요. 채팅 화면에서 언제든 끌 수 있어요.</p>
            <ErrorLine error={error} />
            <div className="mt-5 flex flex-col gap-2">
              <button type="button" className={`${primaryButton} h-12 w-full`} disabled={busy} onClick={() => answer(true)}>
                네, 채팅 받을게요
              </button>
              <button type="button" className={`${plainButton} h-12 w-full border-0`} disabled={busy} onClick={() => answer(false)}>
                관심만 누를게요
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
