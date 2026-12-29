import { type ReactNode, useState } from 'react'
import { Link } from 'react-router-dom'
import type { FavoriteType } from '../../api/client'
import { useAuthStore } from '../../store/authStore'
import { useFind } from '../../store/findStore'
import { useUiStore } from '../../store/uiStore'
import { journeyOfFavorite } from '../../utils/journey'
import type { Reason, Widen } from '../../utils/wish'
import { plainButton, primaryButton, smallButton } from '../platform/styles'

/** 넘겨 보는 화면의 글과 단추 — 매물·청약·임대·공경매가 같이 쓴다 */

/** 카드 맨 위 — 고른 까닭 */
export function ReasonChips({ reasons, note }: { reasons: Reason[]; note?: ReactNode }) {
  return (
    <div className="mb-3 rounded-xl bg-orange-500/8 px-3 py-2.5">
      <ul aria-label="고른 까닭" className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px]">
        {reasons.map((r) => (
          <li key={r.key} className={`flex items-center gap-1 ${r.bad ? 'font-medium text-red-600 dark:text-red-400' : r.good ? 'font-medium' : 'text-neutral-600 dark:text-neutral-300'}`}>
            {r.good && (
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" className="text-emerald-600 dark:text-emerald-400" aria-label="조건에 맞음">
                <path d="m5 12.5 4.5 4.5L19 7.5" />
              </svg>
            )}
            {r.text}
          </li>
        ))}
      </ul>
      {note && <p className="mt-1.5 text-xs break-keep text-neutral-600 dark:text-neutral-300">{note}</p>}
    </div>
  )
}

const NOW_LIKED: Record<FavoriteType, string> = {
  LISTING: '관심에 담았어요',
  COMPLEX: '관심에 담았어요 · 매물이 올라오면 알려 드릴게요',
  PRESALE: '관심에 담았어요',
  RENTAL: '관심에 담았어요',
  AUCTION: '관심에 담았어요 · 입찰이 끝나는 날 알려 드릴게요',
}

/** 좋아요를 누르면 잠깐 뜨는 글 — 손님에게는 로그인하면 무엇이 좋은지 */
export function LikedText({ type, member }: { type: FavoriteType; member: boolean }) {
  const chat = useAuthStore((s) => s.me?.sellerChatOk)
  const login = useUiStore((s) => s.openAuthModal)
  if (member) return type === 'LISTING' && chat ? '관심에 담았어요 · 판매자가 채팅을 보낼 수 있어요' : NOW_LIKED[type]
  return (
    <span className="inline-flex flex-wrap items-center justify-center gap-x-2 gap-y-1">
      {type === 'LISTING' ? '로그인하면 판매자의 채팅을 받을 수 있어요' : '로그인하면 새 소식을 알려 드려요'}
      <button type="button" className="cursor-pointer font-bold text-orange-400 underline underline-offset-2 dark:text-orange-600" onClick={() => login('로그인하면 좋아요한 것을 관심에 담아 두고 판매자와 채팅할 수 있어요.')}>
        로그인
      </button>
    </span>
  )
}

/** 보여 줄 카드가 없을 때 — 다 봤거나, 맞는 것이 없거나 */
export function DeckEnd({
  what,
  seen,
  liked,
  why,
  widen,
  onWiden,
  onAsk,
  onReview,
  types,
  mapTo,
}: {
  /** 집 · 공고 · 물건 */
  what: string
  seen: number
  liked: number
  /** 맞는 것이 없는 까닭 */
  why: string
  widen: Widen[]
  onWiden: (w: Widen) => void
  onAsk: () => void
  onReview: () => void
  types: FavoriteType[]
  mapTo: string
}) {
  const { member, passes } = useFind()
  const login = useUiStore((s) => s.openAuthModal)
  const [busy, setBusy] = useState(false)
  const passed = passes.filter((k) => types.some((t) => k.startsWith(`${t}:`))).length
  const all = seen > 0 || passed > 0
  return (
    <div className="mx-auto w-full max-w-md text-center">
      <p className="text-4xl" aria-hidden>
        {all ? '🎉' : '🔍'}
      </p>
      <h2 className="mt-3 text-lg font-bold break-keep">{all ? `조건에 맞는 ${what}은 다 봤어요`.replace('고은', '고는') : `조건에 맞는 ${what}이 없어요`.replace('고이', '고가')}</h2>
      <p className="mt-1.5 text-sm break-keep text-neutral-600 dark:text-neutral-300">
        {liked > 0 ? `이번에 ${liked}곳을 좋아요했어요. 새로 올라오면 다시 보여 드릴게요.` : all ? '새로 올라오면 다시 보여 드릴게요. 조건을 조금 넓혀 볼까요?' : why}
      </p>

      {widen.length > 0 && (
        <div className="mt-5">
          <p className="text-xs font-semibold text-neutral-500 dark:text-neutral-400">조금만 넓혀 보기</p>
          <div className="mt-2 flex flex-wrap justify-center gap-1.5">
            {widen.map((w) => (
              <button
                key={w.label}
                type="button"
                disabled={busy}
                className={`${smallButton} h-9 rounded-full`}
                onClick={() => {
                  setBusy(true)
                  onWiden(w)
                }}
              >
                {w.label}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="mt-6 flex flex-col gap-2">
        {liked > 0 && member && (
          <Link to={`/favorites?for=${journeyOfFavorite(types[0])}`} className={`${primaryButton} h-11 w-full`}>
            좋아요한 {what} 견주기
          </Link>
        )}
        {liked > 0 && !member && (
          <button type="button" className={`${primaryButton} h-11 w-full`} onClick={() => login('로그인하면 좋아요한 것을 관심에 담아 드려요.')}>
            로그인하고 관심에 담기
          </button>
        )}
        <button type="button" className={`${liked > 0 ? plainButton : primaryButton} h-11 w-full`} onClick={onAsk}>
          조건 바꾸기
        </button>
        <div className="flex gap-2">
          {passed > 0 && (
            <button type="button" className={`${plainButton} h-11 flex-1`} onClick={onReview}>
              넘긴 {passed}곳 다시 보기
            </button>
          )}
          <Link to={mapTo} className={`${plainButton} h-11 flex-1`}>
            지도로 둘러보기
          </Link>
        </div>
      </div>
    </div>
  )
}
