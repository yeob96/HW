import { useCallback, useMemo, useState } from 'react'
import { POPULAR_BASIS, type RentalNotice, favoriteHref, fetchPopularRentals, fetchRentalNotices, fetchRentalPoints } from '../api/client'
import { TopTenCell } from '../components/PopularPanel'
import { ApiProblem } from '../components/ApiProblem'
import { FavoriteButton } from '../components/FavoriteButton'
import { EligibilityFilter, VerdictBadge } from '../components/EligibilityFilter'
import { type CalEvent, DayCards, EventCalendar, ToneChip } from '../components/EventCalendar'
import {
  CheckOption,
  Chip,
  ChipGroup,
  EmptyResult,
  LabeledSelect,
  ListPage,
  NotReadyNotice,
  ResultHeader,
  SearchPanel,
  SummaryBadge,
  SummaryCell,
  SummaryGrid,
  SummaryJump,
} from '../components/ListTemplate'
import { useEligibilityStore } from '../store/eligibilityStore'
import { NoticeHeatMap } from '../components/NoticeHeatMap'
import { RegionMultiPicker, fieldClass } from '../components/RegionMultiPicker'
import { currentDefaultRegions } from '../utils/defaultRegions'
import { rentalFavorite } from '../utils/favoriteSnapshots'
import { itemsOn } from '../utils/calendarItems'
import { type Judgement, judgeRental } from '../utils/eligibility'
import { formatWon } from '../utils/format'
import { popularRange, scoreDetail, scoreText } from '../utils/popular'
import { RENTAL_TYPES, rentalTypeTone } from '../utils/rentalTone'
import { matchesAreas } from '../utils/regionMatch'
import { useEligibility } from '../utils/useEligibility'
import { useLoad } from '../utils/useLoad'
import { useStoredView } from '../utils/useStoredView'

/**
 * 임대주택 공고 — 공매 목록과 같은 틀(ListTemplate). 민간·공공은 탭 대신 상세 검색 체크박스(기본 둘 다).
 * 보기는 갤러리(달력 — 청약 접수 기간만 긴 띠로, 색은 공급 유형, 앞 동그라미는 민·공)·목록·지도.
 * 공급 유형 칩은 검색 칸 첫 줄 아래에 늘 보이고, 고른 칩은 갤러리 띠와 같은 색으로 칠해진다 (utils/rentalTone.ts).
 *  - 공공 임대: 마이홈포털 공공주택 모집공고 (LH·지방 공사, 청약 접수 기간·임대료까지). 안 되면 LH 분양임대공고문(최근 석 달)으로.
 *    전부 한 번 받아 지역(여러 곳)·상태·유형·마감은 화면에서 거른다. 공고를 누르면 LH 청약플러스 공고가 새 탭으로.
 *  - 민간 임대: 같은 화면을 데이터 없이 (경매 탭처럼).
 *
 * TODO(SH·GH 공고, 2026-12-04 확인): 마이홈포털 API 에 SH(서울주택도시공사)·GH(경기주택도시공사) 공고가 없다
 *  (받은 공급기관: LH·경북개발공사·안양도시공사·광주도시공사·강원개발공사). 두 기관은 공고 오픈API 를 찾지 못했다 —
 *  SH 는 서울 열린데이터광장에 연 단위 공급 현황 파일뿐, GH 는 공공데이터포털·경기데이터드림에서 다시 찾아보고
 *  없으면 기관에 문의. 생기면 MyHomeRentalSource 옆에 소스를 더해 공급기관 SH·GH 로 합친다.
 * TODO(임대주택 확장, 당장은 아님 — 2026-12-02 요청):
 *  - 민간 임대: 청약홈 공공지원민간임대 분양정보(getPblPvtRentLttotPblancDetail 등)를 이어 이 탭에 넣기
 *  - 공공 임대 공급기관 확대: LH 만이 아니라 SH(서울주택도시공사)·GH(경기주택도시공사)·지방 도시공사 등 (마이홈포털 통합 소스 검토)
 *  - 유형 전부: 국민임대·행복주택·영구임대·장기전세·매입임대·전세임대 … (지금 유형 칩은 받은 공고에 있는 유형만)
 *  - 지도로 보기 — 공고 단지 위치를 받아 공매 지도처럼 점·히트맵으로, 목록과 연동. 지금은 지도만 띄우고 "준비 중"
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
  '광주광역시',
  '울산광역시',
  '세종특별자치시',
  '강원특별자치도',
  '충청북도',
  '충청남도',
  '전북특별자치도',
  '전라남도',
  '경상북도',
  '경상남도',
  '제주특별자치도',
]
const SIDO_ONLY: Record<string, string[]> = Object.fromEntries(SIDOS.map((s) => [s, []]))

interface Filters {
  /** 공급 주체 — 민간(준비 중)·공공(LH) */
  kinds: { private: boolean; public: boolean }
  areas: string[]
  /** '' 전체 · 공고중 · 접수중 · 접수마감 */
  status: string
  q: string
  /** 공급 유형 (행복주택·국민임대 …) — 비우면 전체 */
  types: string[]
  /** 공급 기관 (LH · 지방 공사 …) — 비우면 전체 */
  suppliers: string[]
  /** 마감 — '' 전체, '0' 오늘, N 일 이내 */
  closeWithin: string
  /** 게시 — '' 석 달 전체, '7' · '30' 일 이내 */
  postedWithin: string
  /** 마감된 공고 빼기 */
  hideClosed: boolean
  /** 상시·수시 모집(접수 기간 60일 넘게) 빼기 — 기본 켬 */
  hideOngoing: boolean
}

const EMPTY: Filters = { kinds: { private: true, public: true }, areas: [], status: '', q: '', types: [], suppliers: [], closeWithin: '', postedWithin: '', hideClosed: false, hideOngoing: true }

const VIEWS = ['calendar', 'list', 'map'] as const

export function RentalNoticePage() {
  // 로그인한 회원이 정해 둔 기본 지역으로 시작한다 (이 화면은 시도까지만)
  const [filters, setFilters] = useState<Filters>(() => ({ ...EMPTY, areas: currentDefaultRegions(true) }))
  return (
    <ListPage>
      <RentalList filters={filters} setFilters={setFilters} />
    </ListPage>
  )
}

function RentalList({ filters, setFilters }: { filters: Filters; setFilters: (f: Filters | ((f: Filters) => Filters)) => void }) {
  const { kinds } = filters
  const pub = kinds.public
  const [showDetail, setShowDetail] = useState(false)
  const [sort, setSort] = useState<Sort>('newest')
  const [view, setView] = useStoredView('hw-rental-view', VIEWS)
  const [day, setDay] = useState<string | null>(null)

  // 공공(LH) 공고를 한 번 받는다 (서버 30분 캐시). 민간은 TODO — 데이터 없음
  const loaded = useLoad('lh', (signal) => fetchRentalNotices({}, signal))
  const { loading, error } = loaded
  const all = useMemo(() => (pub ? (loaded.data?.items ?? []) : []), [pub, loaded.data])

  const today = todayIso()
  // 공급 유형 칩 — 고정 유형 전부(공고 없으면 흐리게) + 받은 공고에만 있는 유형. 건수는 받은 공고 전체 기준
  const typeCounts = useMemo(() => {
    const c = new Map<string, number>(RENTAL_TYPES.map((t) => [t, 0]))
    for (const n of all) if (n.type) c.set(n.type, (c.get(n.type) ?? 0) + 1)
    return [...c]
  }, [all])
  const suppliers = useMemo(() => [...new Set(all.map((n) => n.supplier).filter((v): v is string => !!v))].sort(), [all])
  // 신청 가능한 공고만 — 로그인 + 켰을 때만 판정 (조건은 저장 안 함)
  const { keep, verdicts, counts: verdictCounts } = useEligibility(all, judgeRental)

  const items = useMemo(() => {
    const q = filters.q.trim()
    const list = all.filter((n) => {
      if (!matchesAreas(filters.areas, n.region, null, n.region?.startsWith('전국'))) return false
      if (filters.status && n.status !== filters.status && !(filters.status === '공고중' && n.status === '정정공고중')) return false
      if (q && ![n.name, n.address].some((v) => v?.includes(q))) return false
      if (filters.types.length > 0 && !(n.type && filters.types.includes(n.type))) return false
      if (filters.suppliers.length > 0 && !(n.supplier && filters.suppliers.includes(n.supplier))) return false
      if (filters.hideClosed && isClosed(n, today)) return false
      if (filters.hideOngoing && isOngoing(n)) return false
      if (!keep(n)) return false
      if (filters.closeWithin) {
        const left = n.closeDate ? daysBetween(today, n.closeDate) : null
        if (left == null || left < 0 || left > Number(filters.closeWithin)) return false
      }
      if (filters.postedWithin && (!n.postedDate || daysBetween(n.postedDate, today) > Number(filters.postedWithin))) return false
      return true
    })
    const by: Record<Sort, (a: RentalNotice, b: RentalNotice) => number> = {
      newest: (a, b) => (b.postedDate ?? '').localeCompare(a.postedDate ?? ''),
      // 아직 안 끝난 것 중 마감이 가까운 순, 끝난 것은 뒤로
      closeSoon: (a, b) => closeKey(a, today).localeCompare(closeKey(b, today)),
    }
    return list.sort(by[sort])
  }, [all, filters, sort, today, keep])
  // 상시·수시 모집(접수 기간이 두 달 넘게)은 달력 칸을 다 덮으니 달력에서 빼고 위에 따로 모은다
  const ongoing = useMemo(() => items.filter(isOngoing), [items])
  const events = useMemo(() => items.filter((n) => !isOngoing(n)).flatMap((n, i) => rentalEvent(n, i, verdicts?.get(n))), [items, verdicts])
  const [showOngoing, setShowOngoing] = useState(false)
  // 지도 — 단지 좌표는 지도로 볼 때만 받는다 (처음 보는 주소는 서버가 찾느라 조금 걸린다). 점은 목록과 같은 조건으로 거른다
  const points = useLoad(view === 'map' ? 'points' : null, (signal) => fetchRentalPoints(signal))
  const byId = useMemo(() => new Map(items.map((n) => [n.id, n])), [items])
  const mapPoints = useMemo(() => (points.data ?? []).filter((p) => byId.has(p.id)), [points.data, byId])
  const pointRow = useCallback(
    (id: string) => {
      const n = byId.get(id)
      return n ? { href: `/rental/${encodeURIComponent(id)}`, sub: [n.name, n.type, n.status].filter(Boolean).join(' · ') } : null
    },
    [byId],
  )

  const update = (patch: Partial<Filters>) => setFilters((f) => ({ ...f, ...patch }))
  /**
   * 요약 건수를 누르면 — 상세검색까지 모두 비우고(지역은 전국, 상시 모집도 넣어 요약 건수와 같은 범위로)
   * 그 조건 하나만 걸어 목록으로 보여 준다. '신청 가능한 공고만'도 끈다
   */
  const jump = (patch: Partial<Filters>, nextSort: Sort = 'newest') => {
    setFilters({ ...EMPTY, hideOngoing: false, ...patch })
    setSort(nextSort)
    setDay(null)
    setView('list')
    useEligibilityStore.getState().setEnabled(false)
  }
  const detailCount = [!(kinds.private && kinds.public), filters.suppliers.length > 0, filters.closeWithin, filters.postedWithin, filters.hideClosed, !filters.hideOngoing].filter(Boolean).length

  const known = pub && error == null
  const receiving = all.filter((n) => n.status === '접수중').length
  const announcing = all.filter((n) => n.status === '공고중' || n.status === '정정공고중').length
  const closingWeek = all.filter((n) => {
    const left = n.closeDate ? daysBetween(today, n.closeDate) : null
    return left != null && left >= 0 && left <= 7 && !isClosed(n, today)
  }).length

  return (
    <>
      <SummaryGrid>
        <SummaryCell>
          <SummaryBadge solid>오늘</SummaryBadge>
          <SummaryJump label="접수중 공고" disabled={!known} onClick={() => jump({ status: '접수중' })}>
            <span className="text-neutral-500 dark:text-neutral-400">접수중</span>
            {/* 민간(준비 중)이거나 못 받았으면 0 대신 — */}
            <span className={`text-lg font-bold ${known ? '' : 'text-neutral-300 dark:text-neutral-600'}`}>{known ? receiving.toLocaleString() : '—'}건</span>
          </SummaryJump>
          <SummaryJump label="공고중 공고" disabled={!known} onClick={() => jump({ status: '공고중' })}>
            <span className="text-neutral-500 dark:text-neutral-400">공고중</span>
            <span className="font-semibold">{known ? announcing.toLocaleString() : '—'}건</span>
          </SummaryJump>
          <span className="text-neutral-300 dark:text-neutral-600" aria-hidden>
            |
          </span>
          <SummaryJump label="7일 내 마감 공고" disabled={!known} onClick={() => jump({ closeWithin: '7', hideClosed: true }, 'closeSoon')}>
            <span className="text-neutral-500 dark:text-neutral-400">7일 내 마감</span>
            <span className="font-semibold">{known ? closingWeek.toLocaleString() : '—'}건</span>
          </SummaryJump>
        </SummaryCell>
        <TopTenCell
          basis={POPULAR_BASIS}
          load={fetchPopularRentals}
          toRows={(d) => ({
            range: popularRange(d),
            rows: d.items.map((n) => ({
              key: n.id,
              rank: n.rank,
              title: n.title ?? n.id,
              sub: [n.subtitle, scoreDetail(n)].filter(Boolean).join(' · '),
              metric: scoreText(n),
              href: favoriteHref('RENTAL', n.id),
              change: d.prevTo ? n.change : undefined,
            })),
          })}
          empty="이 기간에 본 사람·관심 담은 사람이 없어요"
        />
      </SummaryGrid>

      <SearchPanel
        label="임대주택 공고 검색"
        region={<RegionMultiPicker regions={SIDO_ONLY} sidoOnly value={filters.areas} onChange={(areas) => update({ areas })} />}
        second={
          <select
            className={`${fieldClass} w-full min-w-0 ${filters.status ? 'border-orange-500 dark:border-orange-400' : ''}`}
            value={filters.status}
            onChange={(e) => update({ status: e.target.value })}
            aria-label="공고 상태"
          >
            <option value="">공고 상태 전체</option>
            <option value="공고중">공고중</option>
            <option value="접수중">접수중</option>
            <option value="접수마감">접수마감</option>
          </select>
        }
        query={filters.q}
        onQuery={(q) => update({ q })}
        placeholder="공고명·주소 (예: 행복주택, 하남)"
        detailCount={detailCount}
        detailOpen={showDetail}
        onDetailToggle={() => setShowDetail((v) => !v)}
        onReset={() => setFilters({ ...EMPTY, areas: currentDefaultRegions(true) })}
        always={
          <div className="space-y-2.5">
            <EligibilityFilter counts={verdictCounts} />
            {pub && (
              <ChipGroup label="공급 유형">
                <Chip active={filters.types.length === 0} onClick={() => update({ types: [] })}>
                  전체
                </Chip>
                {typeCounts.map(([t, count]) => (
                  <ToneChip
                    key={t}
                    tone={rentalTypeTone(t)}
                    disabled={count === 0 && !filters.types.includes(t)}
                    title={count === 0 ? (t === '공공지원민간임대' ? '민간 임대는 준비 중이에요' : '지금 받은 공고가 없어요') : `${count}건`}
                    active={filters.types.includes(t)}
                    onClick={() => update({ types: filters.types.includes(t) ? filters.types.filter((x) => x !== t) : [...filters.types, t] })}
                  >
                    {t}
                  </ToneChip>
                ))}
              </ChipGroup>
            )}
          </div>
        }
        detail={
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <span className="text-xs font-medium text-neutral-500 dark:text-neutral-400">공급 주체</span>
              <CheckOption checked={kinds.private} onChange={(v) => update({ kinds: { ...kinds, private: v } })}>
                민간 임대 <span className="text-xs text-neutral-400">(준비 중)</span>
              </CheckOption>
              <CheckOption checked={kinds.public} onChange={(v) => update({ kinds: { ...kinds, public: v } })}>
                공공 임대
              </CheckOption>
            </div>
            {suppliers.length > 1 && (
              <ChipGroup label="공급 기관">
                <Chip active={filters.suppliers.length === 0} onClick={() => update({ suppliers: [] })}>
                  전체
                </Chip>
                {suppliers.map((t) => (
                  <Chip
                    key={t}
                    active={filters.suppliers.includes(t)}
                    onClick={() => update({ suppliers: filters.suppliers.includes(t) ? filters.suppliers.filter((x) => x !== t) : [...filters.suppliers, t] })}
                  >
                    {t}
                  </Chip>
                ))}
              </ChipGroup>
            )}
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
              <LabeledSelect label="접수 마감" value={filters.closeWithin} onChange={(v) => update({ closeWithin: v })}>
                <option value="">전체</option>
                <option value="0">오늘</option>
                <option value="3">3일 이내</option>
                <option value="7">7일 이내</option>
                <option value="14">14일 이내</option>
                <option value="30">30일 이내</option>
              </LabeledSelect>
              <LabeledSelect label="게시일" value={filters.postedWithin} onChange={(v) => update({ postedWithin: v })}>
                <option value="">최근 3개월</option>
                <option value="7">7일 이내</option>
                <option value="30">30일 이내</option>
              </LabeledSelect>
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-2">
              <CheckOption checked={filters.hideClosed} onChange={(hideClosed) => update({ hideClosed })}>
                마감된 공고 빼기
              </CheckOption>
              <CheckOption checked={filters.hideOngoing} onChange={(hideOngoing) => update({ hideOngoing })}>
                상시·수시 모집 제외 <span className="text-xs text-neutral-400">(접수 기간 두 달 넘게)</span>
              </CheckOption>
            </div>
          </div>
        }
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
        onView={setView}
        views={VIEWS}
      />

      {view === 'map' ? (
        <div className="mt-3">
          {points.error != null && <ApiProblem error={points.error} />}
          <NoticeHeatMap points={mapPoints} rowOf={pointRow} noun="단지" loading={points.loading} />
        </div>
      ) : !pub ? (
        kinds.private ? (
          <NotReadyNotice title="민간 임대 공고는 아직 준비 중이에요">
            검색 조건은 미리 골라 볼 수 있지만, 민간 임대(공공지원민간임대 등) 데이터를 연결하기 전이라 결과는 아직 없어요. 상세 검색에서 공공 임대를 켜면 LH 공고를 볼 수 있어요.
          </NotReadyNotice>
        ) : (
          <EmptyResult>상세 검색에서 민간·공공 임대 중 하나 이상 골라 주세요.</EmptyResult>
        )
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
      // 지금은 공공 임대(마이홈·LH)뿐 — 민간 임대를 이으면 그 공고는 '민'
      badge: '공',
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

/** 상시·수시 모집 — 청약 접수 기간이 60일을 넘는다 (정례·상시 모집은 몇 달~몇 년) */
function isOngoing(n: RentalNotice): boolean {
  return !!n.receiptStart && !!n.receiptEnd && daysBetween(n.receiptStart, n.receiptEnd) > 60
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
      <table className="w-full min-w-[720px] text-sm">
        <thead className="bg-neutral-50 text-left text-xs text-neutral-500 dark:bg-neutral-800/60 dark:text-neutral-400">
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
              <td className="max-w-96 px-3 py-2">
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
              <td className="px-3 py-2 text-xs whitespace-nowrap">{n.supplier ?? '-'}</td>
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

export function StatusBadge({ status }: { status: string }) {
  const tone =
    status === '접수중'
      ? 'bg-orange-600 text-white dark:bg-orange-500'
      : status === '공고중' || status === '정정공고중'
        ? 'border border-orange-300 text-orange-700 dark:border-orange-500/50 dark:text-orange-400'
        : 'bg-neutral-100 text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400'
  return <span className={`rounded-md px-1.5 py-0.5 text-xs font-medium ${tone}`}>{status}</span>
}

/** 마감까지 남은 날 — 마감된 공고는 없음 */
function CloseDDay({ notice: n, today }: { notice: RentalNotice; today: string }) {
  if (!n.closeDate || isClosed(n, today)) return null
  const left = daysBetween(today, n.closeDate)
  if (left < 0) return null
  return (
    <span className={`text-xs font-semibold ${left <= 3 ? 'text-orange-600 dark:text-orange-400' : 'text-neutral-500 dark:text-neutral-400'}`}>
      {left === 0 ? '오늘 마감' : `D-${left}`}
    </span>
  )
}

function isClosed(n: RentalNotice, today: string): boolean {
  return n.status === '접수마감' || (!!n.closeDate && n.closeDate < today)
}

/** 마감 임박순 — 안 끝난 것(마감일 순) → 끝난 것 */
function closeKey(n: RentalNotice, today: string): string {
  return isClosed(n, today) ? `1${n.closeDate ?? ''}` : `0${n.closeDate ?? '9999'}`
}

function todayIso(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function daysBetween(from: string, to: string): number {
  return Math.round((new Date(`${to}T00:00:00`).getTime() - new Date(`${from}T00:00:00`).getTime()) / 86_400_000)
}
