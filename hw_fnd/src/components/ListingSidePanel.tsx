import { favoriteHref } from '../api/client'
import { fetchListing } from '../api/platform'
import { useCurrentUser } from '../store/authStore'
import { PROPERTY_LABEL, STATUS_LABEL, TRADE_LABEL, listingFacts, priceText } from '../utils/platformText'
import { takeAhead } from '../utils/ahead'
import { useListingNext, useListingRoom } from '../utils/useListingRoom'
import { useLoad } from '../utils/useLoad'
import { pointOf } from '../utils/myPlaces'
import { useRecordView } from '../utils/useRecordView'
import { ListingAsk, ListingContact, ListingDescription, ListingFacts, ListingHistory, ListingMarket, ListingPhotos } from './ListingSections'
import type { PlacePanelProps, Placed } from './PlaceMapScreen'
import { ListingMenu } from './safety/ListingMenu'
import { PanelChip, PanelChips, PanelCommute, PanelPrice, PlacePanel } from './PlacePanel'

const PRICE_NAME = { SALE: '매매가', JEONSE: '전세 보증금', MONTHLY: '보증금 / 월세' }

/** 지도에서 중개 매물을 누르면 뜨는 창 — 아파트 시세의 단지 창과 같은 틀. 올린 사람의 관리(고치기·상태)는 전체 화면에서 */
export function ListingSidePanel({ id, title, placed, savedAddress = null, ...panel }: PlacePanelProps & { id: string; title: string | null; placed?: Placed; /** 관심에 담을 때 적어 둔 주소 — 끝나서 다시 못 받는 물건에 */ savedAddress?: string | null }) {
  // 올린 사람인지 구경하는 사람인지에 따라 답이 다르다 — 로그인하면 다시 받는다
  const me = useCurrentUser()?.id
  const loaded = useLoad(`${id}|${me ?? ''}`, (signal) => takeAhead(`LISTING:${id}`, () => fetchListing(id, signal)))
  const d = loaded.loading ? null : (loaded.data ?? null)
  const l = d?.listing
  useRecordView('LISTING', l?.id)
  const mine = d != null && d.viewer !== 'VISITOR'
  const room = useListingRoom(id)
  const ask = useListingNext(room, l?.broker != null)

  return (
    <PlacePanel
      {...panel}
      noun="매물 창"
      placed={placed}
      name={l?.title ?? title ?? '매물'}
      favorite={mine ? null : { type: 'LISTING', id }}
      next={mine ? { label: '내 매물 관리하기', to: favoriteHref('LISTING', id) } : ask}
      menu={l && !mine && <ListingMenu listing={l} onBlocked={panel.onClose} onOpen={() => panel.pos === 'down' && panel.onMove('half')} />}
      address={l ? l.address : loaded.loading ? null : savedAddress}
      loading={loaded.loading}
      error={loaded.error}
      gone="거래가 끝났거나 내려간 매물이에요"
      href={favoriteHref('LISTING', id)}
      hrefLabel={mine ? '내 매물 관리 — 고치기·상태 바꾸기' : '전체 화면으로 보기 — 둘레 지도'}
    >
      {d && l && (
        <>
          <PanelChips>
            <PanelChip>{TRADE_LABEL[l.tradeType]}</PanelChip>
            <PanelChip>{PROPERTY_LABEL[l.propertyType]}</PanelChip>
            <PanelChip>{l.broker ? '중개사무소 매물' : '집주인 직접'}</PanelChip>
            <span className={`font-semibold ${l.status === 'ACTIVE' ? 'text-emerald-700 dark:text-emerald-400' : 'text-orange-600 dark:text-orange-400'}`}>{STATUS_LABEL[l.status]}</span>
          </PanelChips>
          <PanelPrice label={PRICE_NAME[l.tradeType]} price={priceText(l).slice(TRADE_LABEL[l.tradeType].length + 1)} lines={[listingFacts(l)]} />
          <ListingPhotos key={id} d={d} />
          <ListingMarket d={d} />
          <ListingFacts d={d} />
          <PanelCommute name={l.title} point={pointOf(l)} />
          <ListingDescription d={d} />
          <ListingHistory d={d} />
          <ListingContact d={d} />
          {!mine && <ListingAsk d={d} room={room} />}
        </>
      )}
    </PlacePanel>
  )
}
