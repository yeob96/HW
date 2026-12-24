import { type Dispatch, type SetStateAction, useMemo } from 'react'
import { favoriteHref, fetchPopularPresales, fetchPresalePoints } from '../api/client'
import { presaleFavorite } from '../utils/favoriteSnapshots'
import { type PresalePlace, noticeTitle, presalePlaces, salePriceShort, salePriceText, townOf } from '../utils/noticePlaces'
import { byNumber } from '../utils/placeList'
import { popularRange, scoreDetail } from '../utils/popular'
import { EMPTY_PRESALE, type PresaleFilters, comparePresaleDeadline, isPublicPresale, presaleStage, presaleStageText } from '../utils/presaleFilters'
import { useLoad } from '../utils/useLoad'
import { usePresales } from '../utils/usePresales'
import { ToneDot } from './EventCalendar'
import { MapKindSwitch } from './MapStageParts'
import { PlaceMapScreen, type PlaceRow } from './PlaceMapScreen'
import { TopTenCell } from './PopularPanel'
import { PresaleSearch } from './PresaleFilters'
import { PresaleSidePanel } from './PresaleSidePanel'
import { CalendarIcon, ListIcon } from './ToolIcons'

type Kind = 'all' | 'private' | 'public'
const KINDS: Record<Kind, PresaleFilters['kinds']> = { all: { public: true, private: true }, public: { public: true, private: false }, private: { public: false, private: true } }

/** 분양 지도 화면 — 아파트 시세와 같은 모습(PlaceMapScreen). 최근 6개월 공고 전부를 보이고, 접수가 끝난 것은 흐린 점과 목록 뒤쪽으로 */
export function PresaleMapScreen({
  filters,
  setFilters,
  startAt,
  onView,
}: {
  filters: PresaleFilters
  setFilters: Dispatch<SetStateAction<PresaleFilters>>
  startAt: string | null
  /** 달력·목록으로 — 보고 있는 지역을 조건으로 가져간다 */
  onView: (view: 'calendar' | 'list', areas: string[]) => void
}) {
  // 지역은 지도에서 고른다
  const conditions = useMemo(() => ({ ...filters, areas: [] }), [filters])
  const { today, loaded, loading, error, items, options } = usePresales(conditions)
  // 처음 보는 주소는 서버가 찾느라 조금 걸린다. 좌표를 못 받아도 목록은 본다
  const points = useLoad('points', (signal) => fetchPresalePoints(signal))
  const places = useMemo(() => (loaded && !points.loading ? presalePlaces(items, points.data ?? []) : undefined), [loaded, items, points.loading, points.data])
  const sorts = useMemo(
    () => [
      { value: 'end', label: '접수 마감순', compare: (a: PresalePlace, b: PresalePlace) => comparePresaleDeadline(a.presale, b.presale, today) },
      { value: 'new', label: '최근 공고순', compare: (a: PresalePlace, b: PresalePlace) => (b.presale.announceDate ?? '').localeCompare(a.presale.announceDate ?? '') },
      { value: 'cheap', label: '낮은 분양가순', compare: byNumber((p: PresalePlace) => p.presale.range?.priceMin ?? null, 1) },
      { value: 'dear', label: '높은 분양가순', compare: byNumber((p: PresalePlace) => p.presale.range?.priceMax ?? null, -1) },
      { value: 'big', label: '세대수 많은 순', compare: byNumber((p: PresalePlace) => p.presale.totalHouseholds, -1) },
    ],
    [today],
  )

  const row = (place: PresalePlace): PlaceRow => {
    const p = place.presale
    const stage = presaleStageText(p, today)
    const price = salePriceText(p.range)
    return {
      badge: (
        <span title={isPublicPresale(p) ? '공공 분양' : '민간 분양'} className="flex shrink-0">
          <ToneDot tone={isPublicPresale(p) ? 'green' : 'blue'} />
        </span>
      ),
      price: price ?? '분양가는 공고문에서',
      muted: !price,
      sub: [place.where ?? townOf(p.address, place.sgg), p.houseType, p.totalHouseholds && `${p.totalHouseholds.toLocaleString()}세대`].filter(Boolean).join(' · '),
      note: <span className={stage.soon ? 'font-semibold text-orange-600 dark:text-orange-400' : ''}>{stage.stage === 'closed' ? '마감' : stage.text}</span>,
      pin: salePriceShort(p.range),
    }
  }
  const kind: Kind = filters.kinds.public === filters.kinds.private ? 'all' : filters.kinds.public ? 'public' : 'private'
  const narrowed = JSON.stringify({ ...conditions, kinds: null }) !== JSON.stringify({ ...EMPTY_PRESALE, kinds: null })
  const active = useMemo(() => items.filter((p) => presaleStage(p, today) !== 'closed').length, [items, today])

  return (
    <PlaceMapScreen
      tab="presale"
      title="분양"
      kind="PRESALE"
      spread
      favorite={(p) => presaleFavorite(p.presale)}
      faded={(p) => presaleStage(p.presale, today) === 'closed'}
      places={places}
      loading={loading || points.loading}
      error={error ?? points.error}
      startAt={startAt}
      summary={`최근 6개월 ${items.length.toLocaleString()}건 · 접수 안 끝난 것 ${active.toLocaleString()}건`}
      empty={narrowed ? '조건에 맞는 공고가 없어요' : '이 지역에는 최근 6개월 분양 공고가 없어요'}
      search={(region) => <PresaleSearch floating region={region} filters={filters} setFilters={setFilters} options={options} />}
      lead={(closeItem) => (
        <MapKindSwitch
          label="공급 주체"
          kinds={[
            ['all', '전체'],
            ['private', '민간'],
            ['public', '공공'],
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
          load={fetchPopularPresales}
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
                href: onClick ? undefined : favoriteHref('PRESALE', n.id),
                change: d.prevTo ? n.change : undefined,
              }
            }),
          })}
          empty="순위 정보 없음"
        />
      )}
      panel={(item, props) => <PresaleSidePanel key={item.id} {...item} {...props} />}
      tools={(here) => [
        { key: 'calendar', label: '달력으로 보기', onClick: () => onView('calendar', here), children: <CalendarIcon /> },
        { key: 'list', label: '목록으로 보기', onClick: () => onView('list', here), children: <ListIcon /> },
      ]}
    />
  )
}
