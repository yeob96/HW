import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { type ListingQuery, type TradeType, fetchAllListings } from '../api/platform'
import { useCurrentUser } from '../store/authStore'
import { useMode } from '../store/mode'
import { useSafetyStore } from '../store/safetyStore'
import { LISTING_SORTS, type ListingPatch, type ListingPlace, listingNarrowed, listingPlaces, listingPriceShort, tradePatch } from '../utils/listingQuery'
import { PROPERTY_LABEL, TRADE_LABEL, floorText, priceText } from '../utils/platformText'
import { useLoad } from '../utils/useLoad'
import { ListingSearch } from './ListingFilters'
import { ListingSidePanel } from './ListingSidePanel'
import { MapKindSwitch, MineEntryButton } from './MapStageParts'
import { PlaceMapScreen, type PlaceRow } from './PlaceMapScreen'
import { ListIcon, PlusIcon, SearchPlusIcon } from './ToolIcons'

/** 중개 매물 지도 화면 — 아파트 시세와 같은 모습(PlaceMapScreen). 조건은 주소에 담기고, 지역은 지도에서 고른다 */
export function ListingMapScreen({
  query,
  update,
  onReset,
  startAt,
  onList,
}: {
  query: ListingQuery
  update: (patch: ListingPatch) => void
  onReset: () => void
  startAt: string | null
  /** 목록으로 — 보고 있는 지역을 조건으로 가져간다 */
  onList: (areas: string[]) => void
}) {
  const navigate = useNavigate()
  const selling = useMode() === 'SELLER'
  // 지역과 차례는 화면에서
  const conditions = useMemo(() => ({ ...query, lawdCds: [], sort: undefined }), [query])
  // 차단한 사람의 매물은 서버가 뺀다 — 로그인하거나 차단을 바꾸면 다시 받는다
  const who = `${useCurrentUser()?.memberId ?? ''}#${useSafetyStore((s) => s.version)}`
  const { data, loading, error } = useLoad(`${JSON.stringify(conditions)}${who}`, (signal) => fetchAllListings(conditions, signal), (last) => (last == null || !last.endsWith(who) ? 0 : 250))
  const places = useMemo(() => data && listingPlaces(data.items), [data])
  const narrowed = listingNarrowed(query)
  const none = data != null && !loading && data.total === 0
  const only = query.complexId ? '고른 단지만' : query.brokerId ? '한 중개사무소만' : null

  const row = ({ listing: l, town }: ListingPlace): PlaceRow => ({
    price: priceText(l),
    sub: [town, PROPERTY_LABEL[l.propertyType], l.areaM2 != null && `${Number(l.areaM2.toFixed(1))}㎡`, floorText(l.floorNo, l.totalFloors)].filter(Boolean).join(' · '),
    note: l.status === 'RESERVED' ? <span className="font-semibold text-orange-600 dark:text-orange-400">예약 중</span> : l.broker ? '중개' : '집주인',
    pin: listingPriceShort(l),
  })

  return (
    <PlaceMapScreen
      tab="listings"
      title="중개 매물"
      kind="LISTING"
      places={places}
      loading={loading}
      error={error}
      startAt={startAt}
      summary={`매물 ${(data?.total ?? 0).toLocaleString()}건`}
      notice={none ? (narrowed ? '조건에 맞는 매물이 아직 없어요' : '아직 올라온 매물이 없어요') : undefined}
      empty={narrowed ? '이 지역에는 조건에 맞는 매물이 없어요' : '이 지역에는 아직 올라온 매물이 없어요'}
      search={(region) => <ListingSearch floating region={region} query={query} update={update} onReset={onReset} />}
      lead={(closeItem) => (
        <>
          <MapKindSwitch<TradeType | 'all'>
            label="거래 방식"
            kinds={[['all', '전체'], ...(Object.entries(TRADE_LABEL) as [TradeType, string][])]}
            value={query.tradeType ?? 'all'}
            onChange={(k) => {
              closeItem()
              update(tradePatch(k === 'all' ? null : k))
            }}
          />
          {only && (
            <button
              type="button"
              onClick={() => update({ complexId: null, brokerId: null })}
              className="cursor-pointer rounded-full bg-white/70 px-3 py-1 text-xs font-semibold text-orange-700 shadow-sm backdrop-blur-md dark:bg-neutral-900/70 dark:text-orange-400"
            >
              {only} 보는 중 ✕
            </button>
          )}
          {none && !selling && <MineEntryButton onClick={() => navigate('/find/home?ask')}>올라오면 알림 받기</MineEntryButton>}
        </>
      )}
      sorts={LISTING_SORTS}
      row={row}
      panel={(item, props) => <ListingSidePanel key={item.id} {...item} {...props} />}
      tools={(here) => [
        { key: 'list', label: '목록으로 보기', onClick: () => onList(here), children: <ListIcon /> },
        ...(selling
          ? [{ key: 'new', label: '매물 올리기', onClick: () => navigate('/listings/new'), children: <PlusIcon /> }]
          : [{ key: 'need', label: '찾는 조건 저장', onClick: () => navigate('/find/home?ask'), children: <SearchPlusIcon /> }]),
      ]}
    />
  )
}
