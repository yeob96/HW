import { type ReactNode, useCallback, useMemo, useState } from 'react'
import { type FavoriteType, fetchComplex } from '../../api/client'
import { type HomePick, type Wish, fetchHomeFeed } from '../../api/home'
import { fetchListing } from '../../api/platform'
import { decidedKeys, keyOf, reviewPassed, saveWish } from '../../store/findStore'
import { useSafetyStore } from '../../store/safetyStore'
import { useWorkplace } from '../../store/workplaceStore'
import { fetchAhead } from '../../utils/ahead'
import { complexSnapshot } from '../../utils/favoriteSnapshots'
import { sellerItems } from '../../utils/listingMenu'
import { listingFacts } from '../../utils/platformText'
import { useLoad } from '../../utils/useLoad'
import { useSigungu } from '../../utils/useSigungu'
import { pickPrice, pickReasons, widenings } from '../../utils/wish'
import { ApiProblem } from '../ApiProblem'
import { ComplexSidePanel } from '../ComplexSidePanel'
import { ListingSidePanel } from '../ListingSidePanel'
import { DeckEnd, LikedText, ReasonChips } from './DeckParts'
import { type DeckCard, DeckScreen } from './DeckScreen'

type HomeCard = DeckCard & { pick: HomePick }
const TYPES: FavoriteType[] = ['LISTING', 'COMPLEX']

const address = (p: HomePick) => p.listing?.address ?? [p.complex?.sggName, p.complex?.umdNm, p.complex?.jibun].filter(Boolean).join(' ')

function toCard(pick: HomePick): HomeCard[] {
  const { listing: l, complex: c } = pick
  if (l) return [{ menu: sellerItems(l), type: 'LISTING', id: l.id, title: l.title, price: pickPrice(pick), sub: listingFacts(l) || l.address, lat: l.lat, lng: l.lng, complexId: l.complexId, pick }]
  if (c) return [{ type: 'COMPLEX', id: c.id, title: c.aptNm, price: pickPrice(pick), sub: address(pick), lat: c.lat, lng: c.lng, approx: c.approximateLocation, complexId: c.id, complex: c, snapshot: complexSnapshot(c), pick }]
  return []
}

/**
 * 매물 추천 — 인터뷰 답에 맞는 올라온 매물부터, 모자라면 실거래가 있는 단지를 (서버 HomeFeedService).
 * 한 번에 40곳까지 받고, 얼마 안 남으면 이미 정한 것을 빼고 더 받는다. 더 받아도 없으면 끝이다
 */
export function HomeDeck({ wish, member, bar, onAsk }: { wish: Wish; member: string | null; bar: ReactNode; onAsk: () => void }) {
  const workplace = useWorkplace()
  const { pathOf } = useSigungu()
  const spot = useMemo(() => (workplace?.lat != null && workplace.lng != null ? { lat: workplace.lat, lng: workplace.lng } : null), [workplace])
  /** 조건이 바뀌거나 누구를 차단하면(그 사람의 매물이 더 있을 수 있다) 처음부터 — 받아 둔 카드를 버린다 */
  const blocks = useSafetyStore((s) => s.version)
  const base = JSON.stringify([wish, spot, member, blocks])
  const [state, setState] = useState<{ base: string; round: number; cards: HomeCard[]; end: boolean; notes: string[] }>({ base, round: 0, cards: [], end: false, notes: [] })
  const now = state.base === base ? state : { base, round: 0, cards: [], end: false, notes: [] }
  const feed = useLoad(`${base}#${now.round}`, () => {
    const mine = now.cards.map((c) => keyOf(c.type, c.id))
    return fetchHomeFeed(wish, spot, [...new Set([...decidedKeys(TYPES), ...mine])])
  })
  // 받은 것을 뒤에 잇는다 (그리는 중에 바로 — 한 번만)
  const [taken, setTaken] = useState<unknown>(null)
  if (feed.data && !feed.loading && feed.error == null && feed.data !== taken) {
    const known = new Set(now.cards.map((c) => keyOf(c.type, c.id)))
    const fresh = feed.data.picks.flatMap(toCard).filter((c) => !known.has(keyOf(c.type, c.id)))
    setTaken(feed.data)
    setState({ ...now, cards: [...now.cards, ...fresh], end: fresh.length === 0, notes: feed.data.notes })
  }
  const more = () => {
    if (!feed.loading && feed.data === taken && taken != null && !now.end && feed.error == null) setState({ ...now, round: now.round + 1 })
  }
  const restart = () => setState({ base, round: now.round + 1, cards: [], end: false, notes: [] })

  const regionPaths = useMemo(() => wish.lawdCds.map(pathOf).filter((p) => p != null), [wish.lawdCds, pathOf])
  const likedText = useCallback((c: DeckCard) => <LikedText type={c.type} member={member != null} />, [member])
  const waiting = now.cards.length === 0 && (feed.loading || !now.end) && feed.error == null

  return (
    <DeckScreen
      key={base}
      kind="home"
      title="맞춤 추천"
      cards={waiting ? null : now.cards}
      more={more}
      bar={bar}
      regionPaths={regionPaths}
      workplace={workplace}
      now={wish.now}
      likedText={likedText}
      lead={(card) => <HomeLead wish={wish} pick={(card as HomeCard).pick} />}
      onAhead={(card) => fetchAhead(`${card.type}:${card.id}`, () => (card.type === 'LISTING' ? fetchListing(card.id) : fetchComplex(card.id)))}
      panel={(card, props) => {
        const { pick } = card as HomeCard
        if (!card.complex) return <ListingSidePanel id={card.id} title={card.title} {...props} />
        return <ComplexSidePanel c={card.complex} {...props} dealAt={pick.trade === 'SALE' ? 'trade' : pick.trade === 'JEONSE' ? 'jeonse' : 'monthly'} snapshot={() => complexSnapshot(card.complex!)} />
      }}
      empty={({ seen, liked }) =>
        feed.error != null && seen === 0 ? (
          <ApiProblem error={feed.error} onRetry={restart} />
        ) : (
          <DeckEnd
            what="집"
            seen={seen}
            liked={liked}
            why={whyEmpty(wish, feed.data?.funnel, workplace != null)}
            widen={widenings(wish, feed.data?.funnel ?? null)}
            onWiden={(w) => void saveWish({ ...wish, ...w.patch })}
            onAsk={onAsk}
            onReview={() => void reviewPassed(TYPES).then(restart)}
            types={TYPES}
            mapTo="/apt"
          />
        )
      }
    />
  )
}

function whyEmpty(wish: Wish, funnel: { listings: number; complexes: number; matched: number; tooFar: number } | undefined, commuting: boolean): string {
  if (!funnel) return ''
  const all = funnel.listings + funnel.complexes
  // 실거래로 채우는 것은 아파트뿐이다
  if (all === 0 && wish.types.length > 0 && !wish.types.includes('APT')) return '아파트가 아닌 집은 올라온 매물만 보여 드리는데, 고른 지역에는 아직 없어요.'
  if (all === 0) return '고른 지역에 올라온 매물도, 최근 실거래도 아직 없어요.'
  if (commuting && funnel.tooFar > 0) return `${all.toLocaleString()}곳을 살폈는데 ${funnel.tooFar.toLocaleString()}곳은 다니는 곳에서 멀어 뺐어요.`
  return `${all.toLocaleString()}곳을 살폈는데 예산이나 크기가 맞는 곳이 없었어요.`
}

/** 왜 골랐는지 — 매물이 없는 단지면 그 말부터 */
function HomeLead({ wish, pick }: { wish: Wish; pick: HomePick }) {
  return (
    <ReasonChips
      reasons={pickReasons(wish, pick)}
      note={
        pick.listing ? null : (
          <>
            <b className="font-semibold">조건에 맞게 올라온 매물은 아직 없어요.</b> 좋아요하면 매물이 올라올 때 알려 드려요.
          </>
        )
      }
    />
  )
}
