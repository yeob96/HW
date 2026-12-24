import { type Dispatch, type ReactNode, type SetStateAction, useMemo } from 'react'
import { type RentalNotice, favoriteHref, fetchPopularRentals, fetchRentalPoints } from '../api/client'
import { rentalFavorite } from '../utils/favoriteSnapshots'
import { type RentalPlace, noticeTitle, rentText, rentalPlaces, townOf } from '../utils/noticePlaces'
import { byNumber } from '../utils/placeList'
import { popularRange, scoreDetail } from '../utils/popular'
import { EMPTY_RENTAL, type RentalFilters, compareRentalDeadline, isClosedRental, rentalStage } from '../utils/rentalFilters'
import { rentalTypeTone } from '../utils/rentalTone'
import { useLoad } from '../utils/useLoad'
import { useRentals } from '../utils/useRentals'
import { ToneDot } from './EventCalendar'
import { MapKindSwitch } from './MapStageParts'
import { PlaceMapScreen, type PlaceRow } from './PlaceMapScreen'
import { TopTenCell } from './PopularPanel'
import { RentalSearch } from './RentalFilters'
import { RentalSidePanel } from './RentalSidePanel'
import { CalendarIcon, ListIcon } from './ToolIcons'

type Kind = 'all' | 'public' | 'private'
const KINDS: Record<Kind, RentalFilters['kinds']> = { all: { public: true, private: true }, public: { public: true, private: false }, private: { public: false, private: true } }

/** 금액 — 그 단지 것, 없으면 공고 것 */
const money = (p: RentalPlace): Pick<RentalNotice, 'deposit' | 'monthlyRent'> => (p.complex && rentText(p.complex) ? p.complex : p.notice)

/** 임대주택 공고 지도 화면 — 아파트 시세와 같은 모습(PlaceMapScreen). 한 공고에 단지가 여럿이면 단지마다 한 자리 */
export function RentalMapScreen({
  filters,
  setFilters,
  startAt,
  onView,
}: {
  filters: RentalFilters
  setFilters: Dispatch<SetStateAction<RentalFilters>>
  startAt: string | null
  /** 달력·목록으로 — 보고 있는 시도를 조건으로 가져간다 */
  onView: (view: 'calendar' | 'list', sido: string | null) => void
}) {
  // 지역은 지도에서 고른다
  const conditions = useMemo(() => ({ ...filters, areas: [] }), [filters])
  const { today, loaded, loading, error, items, options } = useRentals(conditions)
  // 처음 보는 주소는 서버가 찾느라 조금 걸린다. 좌표를 못 받아도 목록은 본다
  const points = useLoad('points', (signal) => fetchRentalPoints(signal))
  const places = useMemo(() => (loaded && !points.loading ? rentalPlaces(items, points.data ?? []) : undefined), [loaded, items, points.loading, points.data])
  const sorts = useMemo(
    () => [
      { value: 'end', label: '마감 임박순', compare: (a: RentalPlace, b: RentalPlace) => compareRentalDeadline(a.notice, b.notice, today) },
      { value: 'new', label: '새로 올라온 순', compare: (a: RentalPlace, b: RentalPlace) => (b.notice.postedDate ?? '').localeCompare(a.notice.postedDate ?? '') },
      { value: 'deposit', label: '보증금 낮은 순', compare: byNumber((p: RentalPlace) => money(p).deposit, 1) },
      { value: 'rent', label: '월세 낮은 순', compare: byNumber((p: RentalPlace) => money(p).monthlyRent, 1) },
    ],
    [today],
  )

  const row = (p: RentalPlace): PlaceRow => {
    const n = p.notice
    const stage = rentalStage(n, today)
    const rent = money(p)
    return {
      badge: <Dot type={n.type} />,
      price: rentText(rent) ?? '임대료는 공고문에서',
      muted: !rentText(rent),
      sub: [p.where ?? townOf(p.complex?.address ?? n.address, p.sgg), n.type, n.supplier].filter(Boolean).join(' · '),
      note: <span className={stage.soon ? 'font-semibold text-orange-600 dark:text-orange-400' : ''}>{stage.text}</span>,
      pin: rentText(rent.monthlyRent ? { deposit: null, monthlyRent: rent.monthlyRent } : rent),
    }
  }
  const kind: Kind = filters.kinds.public === filters.kinds.private ? 'all' : filters.kinds.public ? 'public' : 'private'
  const narrowed = JSON.stringify({ ...conditions, kinds: null }) !== JSON.stringify({ ...EMPTY_RENTAL, kinds: null })

  return (
    <PlaceMapScreen
      tab="rental"
      title="임대주택 공고"
      kind="RENTAL"
      unit="곳"
      spread
      favorite={(p) => rentalFavorite(p.notice)}
      faded={(p) => isClosedRental(p.notice, today)}
      places={places}
      loading={loading || points.loading}
      error={error ?? points.error}
      startAt={startAt}
      summary={`공고 ${items.length.toLocaleString()}건 · ${(places?.length ?? 0).toLocaleString()}곳`}
      empty={narrowed ? '조건에 맞는 공고가 없어요' : '이 지역에는 지금 모집하는 임대 공고가 없어요'}
      search={(region: ReactNode) => <RentalSearch floating region={region} filters={filters} setFilters={setFilters} options={options} />}
      lead={(closeItem) => (
        <MapKindSwitch
          label="공급 주체"
          kinds={[
            ['all', '전체'],
            ['public', '공공'],
            ['private', '민간'],
          ]}
          value={kind}
          onChange={(k) => {
            closeItem()
            setFilters((f) => ({ ...f, kinds: KINDS[k] }))
          }}
        />
      )}
      sorts={sorts}
      row={row}
      topTen={(period, onPeriod, open) => (
        <TopTenCell
          size="sm"
          period={period}
          onPeriod={onPeriod}
          popupAlign="left"
          className="flex-1"
          load={fetchPopularRentals}
          toRows={(d) => ({
            range: popularRange(d, '전국'),
            rows: d.items.map((n) => {
              const onClick = open(n.id)
              return {
                key: n.id,
                rank: n.rank,
                title: n.title ? noticeTitle(n.title) : n.id,
                sub: [n.subtitle, scoreDetail(n)].filter(Boolean).join(' · '),
                onClick,
                href: onClick ? undefined : favoriteHref('RENTAL', n.id),
                change: d.prevTo ? n.change : undefined,
              }
            }),
          })}
          empty="순위 정보 없음"
        />
      )}
      panel={(item, props) => <RentalSidePanel key={item.id} {...item} {...props} />}
      tools={(here) => [
        { key: 'calendar', label: '달력으로 보기', onClick: () => onView('calendar', here[0]?.split('>')[0] ?? null), children: <CalendarIcon /> },
        { key: 'list', label: '목록으로 보기', onClick: () => onView('list', here[0]?.split('>')[0] ?? null), children: <ListIcon /> },
      ]}
    />
  )
}

/** 공급 유형 색 — 달력의 띠와 같다 */
const Dot = ({ type }: { type: string | null }) => (
  <span title={type ?? undefined} className="flex shrink-0">
    <ToneDot tone={rentalTypeTone(type)} />
  </span>
)
