import { type ReactNode, useCallback, useMemo, useState } from 'react'
import { type FavoriteType, fetchOnbidPlaces, fetchPresalePoints, fetchRentalPoints } from '../../api/client'
import type { Wish } from '../../api/home'
import { decidedKeys, keyOf, reviewPassed, saveWish } from '../../store/findStore'
import { useWorkplace } from '../../store/workplaceStore'
import { presaleFavorite, rentalFavorite } from '../../utils/favoriteSnapshots'
import { FIND_MAP, type FindKind } from '../../utils/menus'
import { noticeTitle, presalePlaces, rentalPlaces } from '../../utils/noticePlaces'
import { placeName } from '../../utils/placeList'
import { EMPTY_PRESALE } from '../../utils/presaleFilters'
import { EMPTY_RENTAL } from '../../utils/rentalFilters'
import { useLoad } from '../../utils/useLoad'
import { usePresales } from '../../utils/usePresales'
import { useRentals } from '../../utils/useRentals'
import { useSigungu } from '../../utils/useSigungu'
import { type Reason, widenings } from '../../utils/wish'
import { type Match, auctionPrice, matchAuctions, matchPresales, matchRentals, presalePrice, rentalPrice } from '../../utils/wishMatch'
import { ApiProblem } from '../ApiProblem'
import { AuctionSidePanel } from '../AuctionSidePanel'
import type { PlacePanelProps } from '../PlaceMapScreen'
import { PresaleSidePanel } from '../PresaleSidePanel'
import { RentalSidePanel } from '../RentalSidePanel'
import { DeckEnd, LikedText, ReasonChips } from './DeckParts'
import { type DeckCard, DeckScreen } from './DeckScreen'

/** 청약·임대·공경매 추천 — 매물과 같은 화면(DeckScreen)에 카드와 물건 창만 그 탭의 것으로 */

export interface DeckProps {
  wish: Wish
  member: string | null
  bar: ReactNode
  onAsk: () => void
}

type NoticeCard = DeckCard & { panelId: string; reasons: Reason[]; note?: string }

function NoticeDeck({
  kind,
  type,
  what,
  title,
  cards: found,
  error,
  nothing,
  keys,
  panel,
  wish,
  member,
  bar,
  onAsk,
}: DeckProps & {
  kind: FindKind
  type: FavoriteType
  /** 공고 · 물건 */
  what: string
  title: string
  /** 아직 받는 중이면 null */
  cards: NoticeCard[] | null
  error: unknown
  /** 맞는 것이 하나도 없을 때 까닭 */
  nothing: string
  /** 넓히기를 권할 조건 — 그 탭이 쓰는 것만 */
  keys: readonly (keyof Wish)[]
  panel: (id: string, title: string, props: PlacePanelProps) => ReactNode
}) {
  const { pathOf } = useSigungu()
  const workplace = useWorkplace()
  const base = JSON.stringify([wish, member])
  /** 열 때 이미 정한 것은 뺀다 — 이번에 정하는 것은 DeckScreen 이 뺀다 (되돌리기가 되게 여기서는 그대로 둔다) */
  const [seen, setSeen] = useState(() => ({ base, round: 0, keys: new Set(decidedKeys([type])) }))
  if (seen.base !== base) setSeen({ base, round: seen.round, keys: new Set(decidedKeys([type])) })
  const cards = useMemo(() => found?.filter((c) => !seen.keys.has(keyOf(c.type, c.id))) ?? null, [found, seen])
  const regionPaths = useMemo(() => wish.lawdCds.map(pathOf).filter((p) => p != null), [wish.lawdCds, pathOf])
  const likedText = useCallback((c: DeckCard) => <LikedText type={c.type} member={member != null} />, [member])
  return (
    <DeckScreen
      key={`${seen.base}#${seen.round}`}
      kind={kind}
      title={title}
      cards={error != null ? [] : cards}
      bar={bar}
      regionPaths={regionPaths}
      workplace={workplace}
      now={wish.now}
      likedText={likedText}
      lead={(card) => <ReasonChips reasons={(card as NoticeCard).reasons} />}
      panel={(card, props) => panel((card as NoticeCard).panelId, card.title, props)}
      empty={({ seen: count, liked }) =>
        error != null ? (
          <ApiProblem error={error} onRetry={() => window.location.reload()} />
        ) : (
          <DeckEnd
            what={what}
            seen={count}
            liked={liked}
            why={nothing}
            widen={widenings(wish, null, keys)}
            onWiden={(w) => void saveWish({ ...wish, ...w.patch })}
            onAsk={onAsk}
            onReview={() => void reviewPassed([type]).then(() => setSeen({ base, round: seen.round + 1, keys: new Set(decidedKeys([type])) }))}
            types={[type]}
            mapTo={FIND_MAP[kind]}
          />
        )
      }
    />
  )
}

/** 찾는 지역 "시도>시군구" — 시군구 이름을 아직 못 받았으면 null */
function usePaths(wish: Wish): string[] | null {
  const { regions, pathOf } = useSigungu()
  return useMemo(() => (regions.length ? wish.lawdCds.map(pathOf).filter((p) => p != null) : null), [regions, pathOf, wish.lawdCds])
}
const areaOf = (sido: string | null, sgg: string | null) => (sido ? (sgg ? `${sido}>${sgg}` : sido) : null)

export function PresaleDeck(props: DeckProps) {
  const { today, loaded, error, items } = usePresales(EMPTY_PRESALE)
  const points = useLoad('points', (signal) => fetchPresalePoints(signal))
  const paths = usePaths(props.wish)
  const cards = useMemo(() => {
    if (!loaded || points.loading || !paths) return null
    return matchPresales(presalePlaces(items, points.data ?? []), props.wish, paths, today).map(({ item: p, id, reasons }: Match<ReturnType<typeof presalePlaces>[number]>): NoticeCard => ({
      type: 'PRESALE',
      id,
      panelId: p.id,
      title: p.title,
      price: presalePrice(p),
      sub: p.presale.address ?? p.where ?? '',
      lat: p.lat,
      lng: p.lng,
      approx: p.approx,
      area: areaOf(p.sido, p.sgg),
      snapshot: presaleFavorite(p.presale)?.snapshot,
      reasons,
    }))
  }, [loaded, points.loading, points.data, paths, items, props.wish, today])
  return (
    <NoticeDeck
      {...props}
      kind="presale"
      type="PRESALE"
      what="공고"
      title="청약 추천"
      cards={cards}
      error={error}
      nothing="고른 지역과 그 시도에 지금 접수하거나 곧 접수하는 분양 공고가 없어요."
      keys={['loan', 'areaMin', 'types']}
      panel={(id, title, p) => <PresaleSidePanel id={id} title={title} {...p} />}
    />
  )
}

export function RentalDeck(props: DeckProps) {
  const { today, loaded, error, items } = useRentals(EMPTY_RENTAL)
  const points = useLoad('points', (signal) => fetchRentalPoints(signal))
  const paths = usePaths(props.wish)
  const cards = useMemo(() => {
    if (!loaded || points.loading || !paths) return null
    return matchRentals(rentalPlaces(items, points.data ?? []), props.wish, paths, today).map(({ item: p, id, reasons }): NoticeCard => ({
      type: 'RENTAL',
      id,
      panelId: p.id,
      title: p.complex ? p.title : noticeTitle(p.notice.name),
      price: rentalPrice(p),
      sub: p.complex?.address ?? p.notice.address ?? p.where ?? '',
      lat: p.lat,
      lng: p.lng,
      approx: p.approx,
      area: areaOf(p.sido, p.sgg),
      snapshot: rentalFavorite(p.notice)?.snapshot,
      reasons,
    }))
  }, [loaded, points.loading, points.data, paths, items, props.wish, today])
  return (
    <NoticeDeck
      {...props}
      kind="rental"
      type="RENTAL"
      what="공고"
      title="임대 추천"
      cards={cards}
      error={error}
      nothing="고른 지역과 그 시도에 지금 모집하는 임대 공고가 없어요."
      keys={['loan', 'monthlyMax']}
      panel={(id, title, p) => <RentalSidePanel id={id} title={title} {...p} />}
    />
  )
}

export function AuctionDeck(props: DeckProps) {
  const loaded = useLoad('open', (signal) => fetchOnbidPlaces({ onlyOpen: true }, signal))
  const paths = usePaths(props.wish)
  const cards = useMemo(() => {
    if (!loaded.data || !paths) return null
    return matchAuctions(loaded.data.items, props.wish, paths).map(({ item: p, id, reasons }): NoticeCard => ({
      type: 'AUCTION',
      id,
      panelId: id,
      title: p.name ? placeName(p.name, p.sggNm, p.usage).title : [p.emdNm, p.usage].filter(Boolean).join(' ') || '공매 물건',
      price: auctionPrice(p),
      sub: [p.sdNm, p.sggNm, p.emdNm].filter(Boolean).join(' '),
      lat: p.lat,
      lng: p.lng,
      approx: p.approx,
      area: areaOf(p.sdNm, p.sggNm),
      reasons,
    }))
  }, [loaded.data, paths, props.wish])
  return (
    <NoticeDeck
      {...props}
      kind="auction"
      type="AUCTION"
      what="물건"
      title="공매 추천"
      cards={cards}
      error={loaded.error}
      nothing="고른 지역과 그 시도에 지금 입찰할 수 있는 물건이 없어요."
      keys={['loan', 'types', 'trades']}
      panel={(id, title, p) => <AuctionSidePanel id={id} title={title} {...p} />}
    />
  )
}
