import { type CSSProperties, useState } from 'react'
import { Link } from 'react-router-dom'
import { useFind } from '../../store/findStore'
import type { FindKind } from '../../utils/menus'

const INVITE: Record<FindKind, { title: string; body: string; go: string }> = {
  home: { title: '1분이면 맞는 집을 골라 드려요', body: '지역·예산·다니는 곳만 알려 주시면, 맞는 집을 한 장씩 넘겨 볼 수 있어요. 로그인 없이도 돼요.', go: '내게 맞는 집 찾기' },
  presale: { title: '나에게 맞는 청약 공고만 볼까요?', body: '지역과 예산만 알려 주시면, 맞는 공고를 한 장씩 넘겨 볼 수 있어요. 로그인 없이도 돼요.', go: '맞는 공고 찾기' },
  rental: { title: '나에게 맞는 임대 공고만 볼까요?', body: '지역과 예산만 알려 주시면, 맞는 공고를 한 장씩 넘겨 볼 수 있어요. 로그인 없이도 돼요.', go: '맞는 공고 찾기' },
  auction: { title: '예산에 맞는 물건만 볼까요?', body: '지역과 예산만 알려 주시면, 지금 입찰하는 물건을 한 장씩 넘겨 볼 수 있어요. 로그인 없이도 돼요.', go: '맞는 물건 찾기' },
}

/** 이번 접속에 닫았는지 — 다른 탭에 다녀와도 다시 뜨지 않게 */
let dismissed = false

/**
 * 조건을 아직 안 정한 사람에게 첫 단계를 권한다 — 넓은 화면은 검색 카드 바로 아래(목록이 뜰 자리), 휴대폰은 아래쪽.
 * 지역을 고르면 그 자리에 목록이 뜨므로 사라진다
 */
export function WishInvite({ kind, top }: { kind: FindKind; /** 왼쪽 목록 창의 위 끝 (px) */ top: number }) {
  const { ready, wish } = useFind()
  const [closed, setClosed] = useState(dismissed)
  if (!ready || wish || closed) return null
  const text = INVITE[kind]
  return (
    <aside
      aria-label="맞춤 추천 시작"
      style={{ '--top': `${top}px` } as CSSProperties}
      className="absolute inset-x-3 bottom-14 z-[58] rounded-2xl border border-white/60 bg-white/92 p-4 shadow-xl backdrop-blur-md transition-[translate,opacity] duration-500 ease-out sm:top-(--top) sm:right-auto sm:bottom-auto sm:left-4 sm:w-(--list-w) dark:border-neutral-700/60 dark:bg-neutral-900/92 starting:translate-y-6 starting:opacity-0"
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
      <p className="pr-8 text-base font-bold break-keep">{text.title}</p>
      <p className="mt-1 text-xs leading-relaxed break-keep text-neutral-600 dark:text-neutral-300">{text.body}</p>
      <Link to={`/find/${kind}`} className="btn-accent mt-3 flex h-11 items-center justify-center rounded-xl text-sm font-bold">
        {text.go}
      </Link>
      {kind === 'home' && (
        <Link to="/jev" className="mt-1 -mb-1.5 flex h-9 items-center justify-center text-xs font-medium text-neutral-500 underline-offset-2 hover:text-neutral-900 hover:underline dark:text-neutral-400 dark:hover:text-neutral-100">
          중요한 것에 점수를 매겨 순위로 보기
        </Link>
      )}
    </aside>
  )
}
