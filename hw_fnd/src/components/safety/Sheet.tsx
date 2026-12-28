import { motion } from 'framer-motion'
import { type ReactNode, useEffect } from 'react'

/** 화면 위에 뜨는 창 — 휴대폰에서는 아래에서 올라오고, 넓은 화면에서는 가운데. onClose 가 없으면 바깥을 눌러도 닫히지 않는다 */
export function Sheet({ label, onClose, wide = false, children }: { label: string; onClose?: () => void; wide?: boolean; children: ReactNode }) {
  useEffect(() => {
    if (!onClose) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      // 뒤에 있는 지도 창까지 닫히지 않게
      e.stopPropagation()
      onClose()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onClose])
  return (
    <motion.div className="fixed inset-0 z-[110] flex items-end justify-center bg-black/40 sm:items-center sm:p-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-label={label}
        className={`flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-3xl bg-white text-neutral-900 sm:max-h-[88dvh] sm:rounded-3xl dark:bg-neutral-900 dark:text-neutral-100 ${wide ? 'sm:max-w-xl' : 'sm:max-w-sm'}`}
        initial={{ y: 80, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: 80, opacity: 0 }}
        transition={{ type: 'spring', stiffness: 420, damping: 36 }}
        onClick={(e) => e.stopPropagation()}
      >
        {children}
      </motion.div>
    </motion.div>
  )
}
