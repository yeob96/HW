import { type Dispatch, type SetStateAction, useMemo, useState } from 'react'
import { type RentalNotice, favoriteHref, fetchPopularRentals } from '../api/client'
import { ApiProblem } from '../components/ApiProblem'
import { VerdictBadge } from '../components/EligibilityFilter'
import { type CalEvent, DayCards, EventCalendar } from '../components/EventCalendar'
import { FavoriteButton } from '../components/FavoriteButton'
import { EmptyResult, ListPage, ResultHeader, SummaryBadge, SummaryCell, SummaryGrid, SummaryJump } from '../components/ListTemplate'
import { TopTenCell } from '../components/PopularPanel'
import { RegionMultiPicker } from '../components/RegionMultiPicker'
import { RentalSearch } from '../components/RentalFilters'
import { RentalMapScreen } from '../components/RentalMapScreen'
import { StatusBadge } from '../components/RentalSections'
import { useEligibilityStore } from '../store/eligibilityStore'
import { itemsOn } from '../utils/calendarItems'
import type { Judgement } from '../utils/eligibility'
import { rentalFavorite } from '../utils/favoriteSnapshots'
import { formatWon } from '../utils/format'
import { daysBetween, fullSido } from '../utils/noticePlaces'
import { popularRange, scoreDetail } from '../utils/popular'
import { EMPTY_RENTAL, type RentalFilters, compareRentalDeadline, isAnnouncing, isClosedRental, isOngoing, isPrivateRental } from '../utils/rentalFilters'
import { rentalTypeTone } from '../utils/rentalTone'
import { defaultRentalFilters, useRentals } from '../utils/useRentals'
import { useStoredView } from '../utils/useStoredView'

/**
 * 임대주택 공고. 달력·목록은 공매 목록과 같은 틀(ListTemplate). 민간·공공은 탭 대신 상세 검색 체크박스(기본 둘 다).
 * 처음에는 아파트 시세와 같은 지도 화면(RentalMapScreen)으로 열고, 지도 설정(톱니)에서 달력(청약 접수 기간만 긴 띠로, 색은 공급 유형, 앞 동그라미는 민·공)·목록으로 바꾼다 — 고른 보기는 브라우저에 기억한다.
 * 공급 유형 칩은 검색 칸 첫 줄 아래에 늘 보이고, 고른 칩은 갤러리 띠와 같은 색으로 칠해진다 (utils/rentalTone.ts).
 *  - 공공 임대: 마이홈포털 공공주택 모집공고 (LH·지방 공사, 청약 접수 기간·임대료까지). 안 되면 LH 분양임대공고문(최근 석 달)으로.
 *    전부 한 번 받아 지역(여러 곳)·상태·유형·마감은 화면에서 거른다. 공고를 누르면 LH 청약플러스 공고가 새 탭으로.
 *  - 민간 임대: 청약홈 공공지원민간임대 모집공고 (최근 석 달, 접수 기간·사업주체·주소). 서버 id 가 PR 로 시작한다.
 *
 * TODO(SH·GH 공고, 2026-12-04 확인): 마이홈포털 API 에 SH(서울주택도시공사)·GH(경기주택도시공사) 공고가 없다
 *  (받은 공급기관: LH·경북개발공사·안양도시공사·광주도시공사·강원개발공사). 두 기관은 공고 오픈API 를 찾지 못했다 —
 *  SH 는 서울 열린데이터광장에 연 단위 공급 현황 파일뿐, GH 는 공공데이터포털·경기데이터드림에서 다시 찾아보고
 *  없으면 기관에 문의. 생기면 MyHomeRentalSource 옆에 소스를 더해 공급기관 SH·GH 로 합친다.
 * TODO(임대주택 확장, 당장은 아님 — 2026-12-02 요청):
 *  - 공공 임대 공급기관 확대: LH 만이 아니라 SH(서울주택도시공사)·GH(경기주택도시공사)·지방 도시공사 등 (마이홈포털 통합 소스 검토)
 *  - 유형 전부: 국민임대·행복주택·영구임대·장기전세·매입임대·전세임대 … (지금 유형 칩은 받은 공고에 있는 유형만)
 */

type Sort = 'newest' | 'closeSoon'
const SORTS: { value: Sort; label: string }[] = [
  { value: 'newest', label: '게시 최신순' },
  { value: 'closeSoon', label: '마감 임박순' },
]

/** 지역 고르기 — 공고 지역은 시도 단위라 시군구 없이 시도만 */
const SIDOS = [
  '서울특별시',
  '경기도',
  '인천광역시',
  '부산광역시',
  '대구광역시',
  '대전광역시',
  '전남광주통합특별시',
  '울산광역시',
  '세종특별자치시',
  '강원특별자치도',
  '충청북도',
  '충청남도',
  '전북특별자치도',
  '경상북도',
  '경상남도',
  '제주특별자치도',
]
const SIDO_ONLY: Record<string, string[]> = Object.fromEntries(SIDOS.map((s) => [s, []]))

type View = 'map' | 'calendar' | 'list'
/** 처음 열면 지도 — 예전 보기 기록(hw-rental-view, 달력이 기본)은 이어 쓰지 않는다 */
const VIEWS: readonly View[] = ['map', 'calendar', 'list']

export function RentalNoticePage() {
  const [filters, setFilters] = useState<RentalFilters>(defaultRentalFilters)
  const [view, setView] = useStoredView('hw-rental-screen', VIEWS)
  /** 달력·목록에서 지도로 넘어올 때 보던 시도 */
  const [startAt, setStartAt] = useState<string | null>(null)

  if (view === 'map') {
    return (
      <RentalMapScreen
        filters={filters}
        setFilters={setFilters}
        startAt={startAt}
        onView={(v, sido) => {
          setFilters((f) => ({ ...f, areas: sido ? [sido] : [] }))
          setView(v)
          window.scrollTo(0, 0)
        }}
      />
    )
  }
  return (
    <ListPage>
      <RentalList
        filters={filters}
        setFilters={setFilters}
        view={view === 'list' ? 'list' : 'calendar'}
        onView={(v) => {
          if (v === 'map') setStartAt(fullSido(filters.areas[0]))
          setView(v)
        }}
      />
    </ListPage>
  )
}

function RentalList({ filters, setFilters, view, onView }: { filters: RentalFilters; setFilters: Dispatch<SetStateAction<RentalFilters>>; view: 'calendar' | 'list'; onView: (view: View) => void }) {
  const { kinds } = filters
  const { today, loading, error, all, items: found, verdicts, options } = useRentals(filters)
  const [sort, setSort] = useState<Sort>('newest')
  const [day, setDay] = useState<string | null>(null)
  const items = useMemo(() => {
    const by: Record<Sort, (a: RentalNotice, b: RentalNotice) => number> = {
      newest: (a, b) => (b.postedDate ?? '').localeCompare(a.postedDate ?? ''),
      closeSoon: (a, b) => compareRentalDeadline(a, b, today),
    }
    return [...found].sort(by[sort])
  }, [found, sort, today])
  // 상시·수시 모집(접수 기간이 두 달 넘게)은 달력 칸을 다 덮으니 달력에서 빼고 위에 따로 모은다
  const ongoing = useMemo(() => items.filter(isOngoing), [items])
  const events = useMemo(() => items.filter((n) => !isOngoing(n)).flatMap((n, i) => rentalEvent(n, i, verdicts?.get(n))), [items, verdicts])
  const [showOngoing, setShowOngoing] = useState(false)

  /**
   * 요약 건수를 누르면 — 상세검색까지 모두 비우고(지역은 전국, 상시 모집도 넣어 요약 건수와 같은 범위로)
   * 그 조건 하나만 걸어 목록으로 보여 준다. '신청 가능한 공고만'도 끈다
   */
  const jump = (patch: Partial<RentalFilters>, nextSort: Sort = 'newest') => {
    setFilters({ ...EMPTY_RENTAL, hideOngoing: false, ...patch })
    setSort(nextSort)
    setDay(null)
    onView('list')
    useEligibilityStore.getState().setEnabled(false)
  }

  const known = (kinds.public || kinds.private) && error == null
  const receiving = all.filter((n) => n.status === '접수중').length
  const announcing = all.filter(isAnnouncing).length
  const closingWeek = all.filter((n) => {
    const left = n.closeDate ? daysBetween(today, n.closeDate) : null
    return left != null && left >= 0 && left <= 7 && !isClosedRental(n, today)
  }).length

  return (
    <>
      <SummaryGrid>
        <SummaryCell>
          <SummaryBadge solid>오늘</SummaryBadge>
          <SummaryJump label="접수중 공고" disabled={!known} onClick={() => jump({ statuses: ['접수중'] })}>
            <span className="text-neutral-500 dark:text-neutral-400">접수중</span>
            {/* 민간(준비 중)이거나 못 받았으면 0 대신 — */}
            <span className={`text-lg font-bold ${known ? '' : 'text-neutral-300 dark:text-neutral-600'}`}>{known ? receiving.toLocaleString() : '—'}건</span>
          </SummaryJump>
          <SummaryJump label="공고중 공고" disabled={!known} onClick={() => jump({ statuses: ['공고중'] })}>
            <span className="text-neutral-500 dark:text-neutral-400">공고중</span>
            <span className="font-semibold">{known ? announcing.toLocaleString() : '—'}건</span>
          </SummaryJump>
          {/* 마감임박 = 7일 안에 접수가 끝나는 공고 */}
          <SummaryJump label="마감임박(7일 안 마감) 공고" disabled={!known} onClick={() => jump({ closeWithin: '7', hideClosed: true }, 'closeSoon')}>
            <span className="text-neutral-500 dark:text-neutral-400">마감임박</span>
            <span className="font-semibold">{known ? closingWeek.toLocaleString() : '—'}건</span>
          </SummaryJump>
        </SummaryCell>
        <TopTenCell
          load={fetchPopularRentals}
          toRows={(d) => ({
            range: popularRange(d),
            rows: d.items.map((n) => ({
              key: n.id,
              rank: n.rank,
              title: n.title ?? n.id,
              sub: [n.subtitle, scoreDetail(n)].filter(Boolean).join(' · '),
              href: favoriteHref('RENTAL', n.id),
              change: d.prevTo ? n.change : undefined,
            })),
          })}
          empty="이 기간에 본 사람·관심 담은 사람이 없어요"
        />
      </SummaryGrid>

      <RentalSearch
        region={<RegionMultiPicker regions={SIDO_ONLY} sidoOnly value={filters.areas} onChange={(areas) => setFilters((f) => ({ ...f, areas }))} />}
        filters={filters}
        setFilters={setFilters}
        options={options}
      />

      <ResultHeader
        count={
          <>
            총 <span className="font-semibold text-neutral-900 dark:text-neutral-100">{items.length.toLocaleString()}</span>건
          </>
        }
        sorts={SORTS}
        sort={sort}
        onSort={setSort}
        view={view}
        onView={(v) => onView(v as View)}
        views={VIEWS}
      />

      {!kinds.public && !kinds.private ? (
        <EmptyResult>상세 검색에서 민간·공공 임대 중 하나 이상 골라 주세요.</EmptyResult>
      ) : (
        <div className="mt-3">
          {error != null && <ApiProblem error={error} />}
          {loading && <p className="py-10 text-center text-sm text-neutral-400">불러오는 중…</p>}
          {!loading && error == null && items.length === 0 && <EmptyResult>조건에 맞는 공고가 없어요.</EmptyResult>}
          {view === 'calendar' ? (
            !loading &&
            error == null && (
              <>
                {ongoing.length > 0 && (
                  <div className="mb-3 rounded-xl border border-neutral-200 dark:border-neutral-800">
                    <button
                      type="button"
                      aria-expanded={showOngoing}
                      onClick={() => setShowOngoing((v) => !v)}
                      className="flex w-full items-center gap-2 px-4 py-2.5 text-left text-sm"
                    >
                      <span className="font-semibold text-neutral-900 dark:text-neutral-50">상시·수시 모집 {ongoing.length}건</span>
                      <span className="text-xs text-neutral-500 dark:text-neutral-400">접수 기간이 두 달 넘는 공고 — 달력에서 빼고 여기 모았어요</span>
                      <span className="ml-auto text-xs text-neutral-500">{showOngoing ? '접기 ▲' : '펼치기 ▼'}</span>
                    </button>
                    {showOngoing && (
                      <ul className="grid gap-3 border-t border-neutral-200 p-3 sm:grid-cols-2 lg:grid-cols-3 dark:border-neutral-800">
                        {ongoing.map((n, i) => (
                          <li key={`${n.url ?? n.name}-${i}`}>
                            <NoticeCard notice={n} today={today} verdict={verdicts?.get(n)} />
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
                <EventCalendar events={events} today={today} selected={day} onSelect={setDay} maxLanes={5} />
                {day && (
                  <DayCards day={day}>
                    {itemsOn(events, day).map((n, i) => (
                      <li key={`${n.url ?? n.name}-${i}`}>
                        <NoticeCard notice={n} today={today} verdict={verdicts?.get(n)} />
                      </li>
                    ))}
                  </DayCards>
                )}
              </>
            )
          ) : (
            items.length > 0 && <NoticeTable items={items} today={today} verdicts={verdicts} />
          )}
        </div>
      )}
    </>
  )
}

/**
 * 달력에 얹을 일정 — 임대 공고는 신청 기간이 길어 시작일부터 끝날까지 한 줄로 이어 그린다.
 * 청약 접수 기간(마이홈)이 있으면 그 기간, 없으면(LH 공고문) 게시일~마감일. 색은 공급 유형, 앞 동그라미는 민·공.
 */
function rentalEvent(n: RentalNotice, i: number, verdict?: Judgement): CalEvent<RentalNotice>[] {
  const start = n.receiptStart ?? n.postedDate ?? n.closeDate
  if (!start) return []
  const last = n.receiptEnd ?? n.closeDate
  const end = last && last >= start ? last : start
  const period = n.receiptStart ? `접수 ${n.receiptStart} ~ ${n.receiptEnd ?? ''}` : n.postedDate && n.closeDate ? `게시 ${n.postedDate} ~ 마감 ${n.closeDate}` : ''
  return [
    {
      id: `${start}-${i}`,
      start,
      end,
      label: n.name,
      // 민간 = 청약홈 공공지원민간임대, 나머지는 공공(마이홈·LH)
      badge: isPrivateRental(n) ? '민' : '공',
      tone: rentalTypeTone(n.type),
      // 공매 매물처럼 우리 상세 화면을 새 탭으로 — 원문은 상세에서
      href: rentalHref(n),
      title: [
        `[${n.type ?? '임대'} · ${n.status}] ${n.name}`,
        n.supplier,
        n.region,
        period,
        n.winnerDate && `발표 ${n.winnerDate}`,
        verdict && `내 판정: ${verdict.verdict}${verdict.via.length ? ` (${verdict.via.join(', ')})` : ''}`,
      ]
        .filter(Boolean)
        .join('\n'),
      item: n,
    },
  ]
}

/** 공고 상세 화면 주소 — id 가 없으면(서버가 id 를 주기 전에 받아 둔 목록) 원문으로, 그것도 없으면 null */
function rentalHref(n: RentalNotice): string | null {
  return n.id ? `/rental/${encodeURIComponent(n.id)}` : n.url
}

/** 보증금 · 월세 한 줄 (없으면 null) */
function rentText(n: RentalNotice): string | null {
  const parts = [n.deposit ? `보증금 ${formatWon(n.deposit)}~` : null, n.monthlyRent ? `월 ${formatWon(n.monthlyRent)}~` : null].filter(Boolean)
  return parts.length ? parts.join(' · ') : null
}

/** 카드 — 유형·상태 배지, 공고명, 주소, 접수 기간·발표, 임대료, 공급기관·호수. 누르면 공급기관 공고가 새 탭으로 */
function NoticeCard({ notice: n, today, verdict }: { notice: RentalNotice; today: string; verdict?: Judgement }) {
  const fav = rentalFavorite(n)
  const body = (
    <>
      <div className="flex flex-wrap items-center gap-1.5">
        {n.type && <span className="rounded-md bg-neutral-100 px-1.5 py-0.5 text-xs font-medium text-neutral-700 dark:bg-neutral-800 dark:text-neutral-200">{n.type}</span>}
        {n.status && <StatusBadge status={n.status} />}
        <CloseDDay notice={n} today={today} />
        <VerdictBadge judgement={verdict} />
        <span className="ml-auto text-xs text-neutral-500 dark:text-neutral-400">{n.region ?? '-'}</span>
        {fav && <FavoriteButton type="RENTAL" id={fav.id} snapshot={fav.snapshot} small />}
      </div>
      <p className="mt-2 line-clamp-2 text-sm font-semibold text-neutral-900 group-hover:underline dark:text-neutral-50">{n.name}</p>
      {n.address && <p className="mt-1 line-clamp-1 text-xs text-neutral-500 dark:text-neutral-400">{n.address}</p>}
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-2 gap-y-0.5 text-xs text-neutral-600 dark:text-neutral-300">
        {n.receiptStart ? (
          <>
            <dt className="text-neutral-400">접수</dt>
            <dd>
              {n.receiptStart} ~ {n.receiptEnd ?? '-'}
            </dd>
            <dt className="text-neutral-400">공고·발표</dt>
            <dd>
              {n.postedDate ?? '-'} · {n.winnerDate ?? '-'}
            </dd>
          </>
        ) : (
          <>
            <dt className="text-neutral-400">게시·마감</dt>
            <dd>
              {n.postedDate ?? '-'} · {n.closeDate ?? '-'}
            </dd>
          </>
        )}
        {rentText(n) && (
          <>
            <dt className="text-neutral-400">임대료</dt>
            <dd>{rentText(n)}</dd>
          </>
        )}
        {(n.supplier || n.households) && (
          <>
            <dt className="text-neutral-400">공급</dt>
            <dd>{[n.supplier, n.households ? `${n.households.toLocaleString()}호` : null].filter(Boolean).join(' · ')}</dd>
          </>
        )}
      </dl>
    </>
  )
  const box = 'group flex h-full flex-col rounded-xl border border-neutral-200 p-4 transition-colors dark:border-neutral-800'
  const href = rentalHref(n)
  return href ? (
    <a href={href} target="_blank" rel="noopener" className={`${box} hover:border-orange-300 hover:bg-orange-50/40 dark:hover:border-orange-500/40 dark:hover:bg-orange-500/5`}>
      {body}
    </a>
  ) : (
    <div className={box}>{body}</div>
  )
}

/** 목록 보기 — 한 줄에 한 공고 */
function NoticeTable({ items, today, verdicts }: { items: RentalNotice[]; today: string; verdicts: Map<RentalNotice, Judgement> | null }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-neutral-200 dark:border-neutral-800">
      <table className="w-full min-w-[52.5rem] text-sm">
        <thead className="bg-neutral-50 text-left text-xs whitespace-nowrap text-neutral-500 dark:bg-neutral-800/60 dark:text-neutral-400">
          <tr>
            <th className="w-10 px-2 py-2 font-medium"><span className="sr-only">관심</span></th>
            <th className="px-3 py-2 font-medium">공고명</th>
            <th className="px-3 py-2 font-medium">유형</th>
            <th className="px-3 py-2 font-medium">지역</th>
            <th className="px-3 py-2 font-medium">공급</th>
            <th className="px-3 py-2 font-medium">게시</th>
            <th className="px-3 py-2 font-medium">접수 기간</th>
            <th className="px-3 py-2 font-medium">상태</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
          {items.map((n, i) => {
            const fav = rentalFavorite(n)
            return (
            <tr key={`${n.url ?? n.name}-${i}`} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/40">
              <td className="px-2 py-2">{fav && <FavoriteButton type="RENTAL" id={fav.id} snapshot={fav.snapshot} small />}</td>
              <td className="w-full max-w-0 min-w-56 px-3 py-2">
                {rentalHref(n) ? (
                  <a href={rentalHref(n)!} target="_blank" rel="noopener" className="line-clamp-1 font-medium hover:text-orange-600 hover:underline dark:hover:text-orange-400">
                    {n.name}
                  </a>
                ) : (
                  <span className="line-clamp-1 font-medium">{n.name}</span>
                )}
              </td>
              <td className="px-3 py-2 text-xs whitespace-nowrap">{n.type ?? '-'}</td>
              <td className="px-3 py-2 text-xs whitespace-nowrap">{n.region ?? '-'}</td>
              <td className="max-w-28 truncate px-3 py-2 text-xs" title={n.supplier ?? undefined}>
                {n.supplier ?? '-'}
              </td>
              <td className="px-3 py-2 text-xs whitespace-nowrap">{n.postedDate ?? '-'}</td>
              <td className="px-3 py-2 text-xs whitespace-nowrap">{n.receiptStart ? `${n.receiptStart} ~ ${n.receiptEnd ?? ''}` : (n.closeDate ?? '-')}</td>
              <td className="px-3 py-2 whitespace-nowrap">
                {n.status && <StatusBadge status={n.status} />} <CloseDDay notice={n} today={today} /> <VerdictBadge judgement={verdicts?.get(n)} />
              </td>
            </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

/** 마감까지 남은 날 — 마감된 공고는 없음 */
function CloseDDay({ notice: n, today }: { notice: RentalNotice; today: string }) {
  if (!n.closeDate || isClosedRental(n, today)) return null
  const left = daysBetween(today, n.closeDate)
  if (left < 0) return null
  return (
    <span className={`text-xs font-semibold ${left <= 3 ? 'text-orange-600 dark:text-orange-400' : 'text-neutral-500 dark:text-neutral-400'}`}>
      {left === 0 ? '오늘 마감' : `D-${left}`}
    </span>
  )
}
