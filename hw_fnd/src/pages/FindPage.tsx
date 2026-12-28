import { AnimatePresence } from 'framer-motion'
import { useCallback } from 'react'
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { HomeDeck } from '../components/find/HomeDeck'
import { AuctionDeck, PresaleDeck, RentalDeck } from '../components/find/NoticeDecks'
import { OtherWish, WishBar } from '../components/find/WishBar'
import { WishInterview } from '../components/find/WishInterview'
import { MapLoading } from '../components/MapLoading'
import { useFind } from '../store/findStore'
import { FIND_MAP, type FindKind } from '../utils/menus'
import { useSigungu } from '../utils/useSigungu'
import { moneyText, regionText, typesText } from '../utils/wish'

const DECKS = { home: HomeDeck, presale: PresaleDeck, rental: RentalDeck, auction: AuctionDeck }

/** 매물구하기를 누르면 — 인터뷰를 했으면 추천부터, 아니면 시세 지도(인터뷰 권유가 뜬다) */
export function FindHome() {
  const { ready, wish } = useFind()
  if (!ready) return <Waiting />
  return <Navigate to={wish ? '/find/home' : '/apt'} replace />
}

const Waiting = () => (
  <main className="relative h-[calc(100dvh-var(--header-h,57px))]">
    <MapLoading show />
  </main>
)

/**
 * 추천 넘겨 보기 — 답은 네 탭이 함께 쓴다. 답이 없거나 ?ask 면 인터뷰를 띄운다
 */
export function FindPage() {
  const kind = useParams().kind as FindKind
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const { ready, wish, member } = useFind()
  const { nameOf } = useSigungu()
  const asking = params.has('ask') || !wish

  const ask = useCallback(() => setParams({ ask: '' }), [setParams])
  const done = useCallback(() => setParams({}, { replace: true }), [setParams])
  const close = useCallback(() => {
    // 답 없이 닫으면 지도로 — 답이 있으면 보던 추천으로
    if (wish) done()
    else navigate(FIND_MAP[kind], { replace: true })
  }, [wish, done, navigate, kind])

  if (!(kind in FIND_MAP)) return <Navigate to="/find" replace />
  if (!ready) return <Waiting />
  // 청약·임대에는 거래 방식이 없다 — 그 탭이 쓰는 조건만 적는다
  const line = wish && kind !== 'home' ? [regionText(wish.lawdCds, nameOf), kind === 'auction' && typesText(wish.types), moneyText(wish)].filter(Boolean).join(' · ') : undefined
  const bar = wish && <WishBar wish={wish} line={line} onAsk={ask} />
  const Deck = DECKS[kind]
  return (
    <>
      {wish ? <Deck wish={wish} member={member} bar={bar} onAsk={ask} /> : <Waiting />}
      <div className="pointer-events-none fixed top-[calc(var(--header-h,57px)+3.5rem)] left-3 z-[65] sm:left-4">
        <OtherWish />
      </div>
      <AnimatePresence>{asking && <WishInterview key="ask" wish={wish} onClose={close} onDone={done} />}</AnimatePresence>
    </>
  )
}
