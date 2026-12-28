import { motion } from 'framer-motion'
import { useNavigate } from 'react-router-dom'
import { switchMode, useMode } from '../store/mode'
import { useAuthStore } from '../store/authStore'
import { HOME_OF, type Mode } from '../utils/menus'

const LABEL: Record<Mode, string> = { BUYER: '구매자', SELLER: '판매자' }

/** 구매자·판매자 화면 바꾸기 — 판매자로 등록하고 매물을 올린 사람에게만 보인다 */
export function ModeSwitch() {
  const canSwitch = useAuthStore((s) => s.me?.seller?.canSwitch ?? false)
  const mode = useMode()
  const navigate = useNavigate()
  if (!canSwitch) return null
  return (
    <div role="radiogroup" aria-label="화면 바꾸기" className="flex shrink-0 rounded-full bg-neutral-100 p-0.5 dark:bg-neutral-800">
      {(Object.keys(LABEL) as Mode[]).map((m) => (
        <button
          key={m}
          type="button"
          role="radio"
          aria-checked={m === mode}
          onClick={() => {
            if (m === mode) return
            void switchMode(m)
            navigate(HOME_OF[m])
          }}
          className={`relative cursor-pointer rounded-full px-2.5 py-1 text-[13px] font-semibold whitespace-nowrap transition-colors sm:px-3 ${m === mode ? 'text-white' : 'text-neutral-500 hover:text-neutral-800 dark:text-neutral-400 dark:hover:text-neutral-100'}`}
        >
          {m === mode && <motion.span layoutId="mode-thumb" transition={{ type: 'spring', stiffness: 500, damping: 38 }} className="absolute inset-0 rounded-full bg-[#ea580c]" />}
          <span className="relative">{LABEL[m]}</span>
        </button>
      ))}
    </div>
  )
}
