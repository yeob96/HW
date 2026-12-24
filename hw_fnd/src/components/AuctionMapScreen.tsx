import { type Dispatch, type ReactNode, type SetStateAction, useMemo, useState } from 'react'
import { type OnbidPlace, fetchOnbidOrgs, fetchOnbidPlaces, fetchPopularAuctions } from '../api/client'
import { DEFAULT_USAGES, EMPTY, type Filters, detailCount, sameSet, toSearch } from '../utils/auctionFilters'
import { formatWon } from '../utils/format'
import { dDay, daysLeft, ratioTone } from '../utils/onbidFormat'
import { type MapPlace, placeName } from '../utils/placeList'
import { popularRange, scoreDetail } from '../utils/popular'
import { useAuctionAlert } from '../utils/useAuctionAlert'
import { useLoad } from '../utils/useLoad'
import { AuctionSidePanel } from './AuctionSidePanel'
import { DetailFilters } from './AuctionFilters'
import { WarningIcon } from './CautionBadges'
import { SearchPanel } from './ListTemplate'
import { MapKindSwitch } from './MapStageParts'
import { PlaceMapScreen, type PlaceRow } from './PlaceMapScreen'
import { TopTenCell } from './PopularPanel'
import { PriceRangePicker } from './PriceRangePicker'
import { PanelToast } from './SidePanelFrame'

/** area — 이름에서 뗀 동네 (문산읍 선유리) */
type AuctionPlace = MapPlace & { area: string | null } & Pick<OnbidPlace, 'usage' | 'kind' | 'price' | 'ratio' | 'failed' | 'endAt' | 'warning' | 'rent'>

const toPlace = (p: OnbidPlace): AuctionPlace => ({
  id: String(p.id),
  ...(p.name ? placeName(p.name, p.sggNm, p.usage) : { title: [p.emdNm, p.usage].filter(Boolean).join(' ') || '이름 없는 물건', area: null }),
  sido: p.sdNm,
  sgg: p.sggNm,
  lat: p.lat,
  lng: p.lng,
  approx: p.approx,
  usage: p.usage,
  kind: p.kind,
  price: p.price,
  ratio: p.ratio,
  failed: p.failed,
  endAt: p.endAt,
  warning: p.warning,
  rent: p.rent,
})

/** 모르는 값은 늘 뒤로 */
const by = (value: (p: AuctionPlace) => number | null, dir: 1 | -1) => (a: AuctionPlace, b: AuctionPlace) => {
  const x = value(a)
  const y = value(b)
  return x === y ? 0 : x == null ? 1 : y == null ? -1 : (x - y) * dir
}
const SORTS = [
  { value: 'end', label: '마감순', compare: by((p) => (p.endAt ? Number(p.endAt) : null), 1) },
  { value: 'ratio', label: '감정가 대비 싼 순', compare: by((p) => p.ratio, 1) },
  { value: 'cheap', label: '낮은 가격순', compare: by((p) => p.price, 1) },
  { value: 'dear', label: '높은 가격순', compare: by((p) => p.price, -1) },
  { value: 'failed', label: '유찰 많은 순', compare: by((p) => p.failed ?? 0, -1) },
  // 온비드 물건번호는 올라온 차례대로 커진다
  { value: 'new', label: '새로 올라온 순', compare: by((p) => Number(p.id), -1) },
]

function row(p: AuctionPlace): PlaceRow {
  const days = daysLeft(p.endAt)
  return {
    badge: p.warning && (
      <span title="경고 — 인수·추가 부담 위험">
        <WarningIcon size={14} />
      </span>
    ),
    price: p.price == null ? '비공개' : formatWon(p.price),
    sub: [p.area, p.usage ?? p.kind, p.rent && '임대', p.failed ? `유찰 ${p.failed}회` : '신건'].filter(Boolean).join(' · '),
    note: (
      <>
        {p.ratio != null && (
          <span className={ratioTone(p.ratio)} title="최저입찰가 ÷ 감정가">
            {p.ratio}%
          </span>
        )}
        {days != null && <span className={`ml-1.5 ${days <= 3 ? 'font-semibold text-orange-600 dark:text-orange-400' : ''}`}>{dDay(p.endAt)}</span>}
      </>
    ),
  }
}

const COURT_NOTICE = '법원 경매 물건은 아직 준비 중이에요'
const NO_PLACES: AuctionPlace[] = []

/** 공매·경매 지도 화면 — 아파트 시세와 같은 모습(PlaceMapScreen). 경매(court)는 같은 화면을 물건 없이 보여 준다 */
export function AuctionMapScreen({
  kind,
  onKind,
  filters,
  setFilters,
  startAt,
  onView,
}: {
  kind: 'onbid' | 'court'
  onKind: (kind: 'onbid' | 'court') => void
  filters: Filters
  setFilters: Dispatch<SetStateAction<Filters>>
  /** 카드·목록에서 고른 지역 — 그곳부터 */
  startAt: string | null
  /** 카드·목록으로 — 보고 있는 지역을 조건으로 가져간다 */
  onView: (view: 'card' | 'list', areas: string[]) => void
}) {
  const court = kind === 'court'
  const [showDetail, setShowDetail] = useState(false)
  const update = (patch: Partial<Filters>) => setFilters((f) => ({ ...f, ...patch }))
  // 지역은 지도에서 고른다 — 조건에 맞는 전국 물건을 한 번에 받는다. 검색어를 칠 때마다 부르지 않게 잠깐 기다린다
  const search = useMemo(() => toSearch({ ...filters, areas: [] }), [filters])
  const loaded = useLoad(court ? null : JSON.stringify(search), (signal) => fetchOnbidPlaces(search, signal), (last) => (last ? 250 : 0))
  const orgs = useLoad(court ? null : 'orgs', () => fetchOnbidOrgs())
  const found = useMemo(() => loaded.data?.items.map(toPlace), [loaded.data])
  const places = court ? NO_PLACES : found
  const alert = useAuctionAlert()

  const what = filters.usages.length === 0 ? '모든 용도' : sameSet(filters.usages, DEFAULT_USAGES) ? '집' : '고른 용도'

  return (
    <PlaceMapScreen
      tab="auction"
      title="공매·경매"
      kind="AUCTION"
      places={places}
      loading={loaded.loading}
      error={loaded.error}
      startAt={startAt}
      summary={`${what} ${(places?.length ?? 0).toLocaleString()}건${loaded.data?.truncated ? ' (일부)' : ''}`}
      notice={court ? COURT_NOTICE : undefined}
      empty={detailCount(filters) > 0 || filters.q || filters.minPrice || filters.maxPrice ? '조건에 맞는 물건이 없어요' : '이 지역에는 지금 나온 집이 없어요. 상세검색에서 용도를 넓혀 보세요'}
      search={(region) => (
        <SearchPanel
          floating
          label="공매·경매 물건 검색"
          region={region}
          second={<PriceRangePicker min={filters.minPrice} max={filters.maxPrice} onChange={(range) => update(range)} />}
          query={filters.q}
          onQuery={(q) => update({ q })}
          placeholder="주소·물건관리번호"
          detailCount={detailCount(filters)}
          detailOpen={showDetail}
          onDetailToggle={() => setShowDetail((v) => !v)}
          onReset={() => setFilters(EMPTY)}
          detail={<DetailFilters filters={filters} update={update} orgs={orgs.data ?? []} court={court} />}
        />
      )}
      lead={(closeItem) => (
        <MapKindSwitch
          label="물건 종류"
          kinds={[
            ['onbid', '공매'],
            ['court', '경매'],
          ]}
          value={kind}
          onChange={(k) => {
            closeItem()
            onKind(k)
          }}
        />
      )}
      sorts={SORTS}
      row={row}
      topTen={(period, onPeriod, open) => (
        <TopTenCell
          size="sm"
          period={period}
          onPeriod={onPeriod}
          popupAlign="left"
          className="flex-1"
          load={fetchPopularAuctions}
          toRows={(d) => ({
            range: popularRange(d, '전국'),
            rows: d.items.map((i) => {
              // 지금 조건에 있으면 그 지역으로 가서 열고, 없으면(용도가 다르거나 마감) 상세 화면으로
              const onClick = open(String(i.onbidCltrno))
              return {
                key: String(i.onbidCltrno),
                rank: i.rank,
                title: placeName(i.cltrNm, null, null).title,
                sub: [i.usgMclsNm, scoreDetail(i)].filter(Boolean).join(' · '),
                onClick,
                href: onClick ? undefined : `/auction/${i.onbidCltrno}`,
                change: d.prevTo ? i.change : undefined,
              }
            }),
          })}
          empty="순위 정보 없음"
        />
      )}
      panel={(item, props) => <AuctionSidePanel key={item.id} {...item} {...props} />}
      tools={(here) => [
        { key: 'card', label: '카드로 보기', onClick: () => onView('card', here), children: icon(<path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z" />) },
        { key: 'list', label: '목록으로 보기', onClick: () => onView('list', here), children: icon(<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01" />) },
        {
          key: 'alert',
          label: alert.label,
          active: alert.on,
          onClick: () => void alert.toggle({ ...filters, areas: here }),
          children: icon(
            <>
              <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
              <path d="M10.3 21a1.9 1.9 0 0 0 3.4 0" />
            </>,
          ),
        },
      ]}
    >
      <div className="pointer-events-none absolute inset-x-0 bottom-10 z-[75]">
        <PanelToast text={alert.message} />
      </div>
    </PlaceMapScreen>
  )
}

const icon = (path: ReactNode) => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {path}
  </svg>
)
