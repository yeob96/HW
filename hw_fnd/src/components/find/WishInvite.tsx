import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useFind } from '../../store/findStore'

/** 이번 접속에 닫았는지 — 다른 탭에 다녀와도 다시 뜨지 않게 */
let dismissed = false

/** 시세 지도 아래 — 인터뷰를 아직 안 한 사람에게 권한다 */
export function WishInvite() {
  const { ready, wish } = useFind()
  const [closed, setClosed] = useState(dismissed)
  if (!ready || wish || closed) return null
  return (
    <aside
      aria-label="맞춤 추천 시작"
      className="absolute inset-x-3 bottom-14 z-[58] mx-auto max-w-md rounded-2xl border border-white/60 bg-white/92 p-4 shadow-xl backdrop-blur-md transition-[translate,opacity] duration-500 ease-out dark:border-neutral-700/60 dark:bg-neutral-900/92 starting:translate-y-6 starting:opacity-0"
    >
      <button
        type="button"
        aria-label="닫기"
        onClick={() => {
          dismissed = true
          setClosed(true)
        }}
        className="absolute top-2 right-2 flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-neutral-400 hover:bg-neutral-500/10 hover:text-neutral-700 dark:hover:text-neutral-200"
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
          <path d="M6 6l12 12M18 6 6 18" />
        </svg>
      </button>
      <p className="pr-8 text-base font-bold break-keep">1분이면 맞는 집을 골라 드려요</p>
      <p className="mt-1 text-xs break-keep text-neutral-600 dark:text-neutral-300">지역·예산·다니는 곳만 알려 주시면, 맞는 집을 한 장씩 넘겨 볼 수 있어요. 로그인 없이도 돼요.</p>
      <Link to="/find/home" className="btn-accent mt-3 flex h-11 items-center justify-center rounded-xl text-sm font-bold">
        내게 맞는 집 찾기
      </Link>
    </aside>
  )
}
