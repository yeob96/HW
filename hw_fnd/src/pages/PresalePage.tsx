import { useCallback, useEffect, useMemo, useState } from 'react'
import { type Presale, type PresaleCategory, type PresaleModel, favoriteHref, fetchOnbidRegions, fetchPopularPresales, fetchPresaleModels, fetchPresalePoints, fetchPresales } from '../api/client'
import { TopTenCell } from '../components/PopularPanel'
import { ApiProblem } from '../components/ApiProblem'
import { FavoriteButton } from '../components/FavoriteButton'
import { EligibilityFilter, VerdictBadge } from '../components/EligibilityFilter'
import { type CalEvent, DayCards, EventCalendar } from '../components/EventCalendar'
import {
  CheckOption,
  Chip,
  ChipGroup,
  EmptyResult,
  LabeledRange,
  LabeledSelect,
  ListPage,
  ResultHeader,
  SearchPanel,
  SummaryBadge,
  SummaryCell,
  SummaryGrid,
  SummaryJump,
} from '../components/ListTemplate'
import { useEligibilityStore } from '../store/eligibilityStore'
import { NoticeHeatMap } from '../components/NoticeHeatMap'
import { RegionMultiPicker } from '../components/RegionMultiPicker'
import { currentDefaultRegions } from '../utils/defaultRegions'
import { presaleFavorite } from '../utils/favoriteSnapshots'
import { StepRangePicker } from '../components/StepRangePicker'
import { MultiSelectField } from '../components/MultiSelectField'
import { formatManwon } from '../utils/format'
import { formatAreaText } from '../utils/area'
import { popularRange, scoreDetail } from '../utils/popular'
import { itemsOn } from '../utils/calendarItems'
import { type Judgement, judgePresale } from '../utils/eligibility'
import { matchesAreas } from '../utils/regionMatch'
import { useEligibility } from '../utils/useEligibility'
import { useLoad } from '../utils/useLoad'
import { useStoredView } from '../utils/useStoredView'

/**
 * 분양 — 최근 6개월 모집공고. 공매 목록과 같은 틀(ListTemplate).
 * 청약홈(한국부동산원) APT 분양 · 무순위·잔여세대 · 임의공급 · 오피스텔·도시형 + LH 분양주택 공고(청약홈과 겹치는 건 서버가 뺀다).
 * 주택 구분 칩(APT · 무순위 · 임의공급 · 오피스텔 · LH 공공분양 …)은 받은 공고에 있는 값으로.
 * 민간·공공은 탭 대신 상세 검색 체크박스(기본 둘 다). 보기는 갤러리(달력 — 청약 접수일만 날마다, 앞 동그라미는 민·공)·목록·지도.
 * 공공 = 주택상세구분 "국민"(청약홈 공공분양·LH), 나머지는 민간. 전국을 한 번 받아 지역·상태·조건은 화면에서 거른다.
 * LH 공고는 목록에 접수 기간이 없어(마감일만) 달력에 안 나온다.
 *
 * TODO(분양 확장):
 *  - SH·GH 분양 공고 — 공고 오픈API 를 찾지 못했다 (임대 쪽 TODO 와 같음)
 *  - 분양가 범위로 거르기 — 분양가는 주택형(models)마다 따로라 목록에서 바로 거르지 못한다
 */

/** 청약 진행 — 접수 시작 전 · 접수 중 · 접수 끝 */
type Stage = 'upcoming' | 'open' | 'closed' | 'unknown'
type StageFilter = Exclude<Stage, 'unknown'> | 'soon'
const STAGE_OPTIONS: readonly { value: StageFilter; label: string }[] = [
  { value: 'open', label: '청약 접수중' },
  { value: 'upcoming', label: '접수 예정' },
  { value: 'soon', label: '7일 안 접수 시작' },
  { value: 'closed', label: '접수 마감' },
]
const STAGE_LABEL: Record<Stage, string> = { upcoming: '접수 예정', open: '청약 접수중', closed: '접수 마감', unknown: '일정 미정' }

type Sort = 'newest' | 'receiptSoon' | 'households'
const SORTS: { value: Sort; label: string }[] = [
  { value: 'newest', label: '최근 공고순' },
  { value: 'receiptSoon', label: '접수 마감 임박순' },
  { value: 'households', label: '세대수 많은 순' },
]

interface Filters {
  /** 공급 주체 — 민간(민영)·공공(국민) */
  kinds: { private: boolean; public: boolean }
  areas: string[]
  /** 청약 상태 — 여러 개 골라 하나라도 맞으면. 비우면 전체. soon 은 7일 안에 접수를 시작하는 공고 (요약의 '7일 안 접수') */
  stages: StageFilter[]
  q: string
  /** 주택 구분 (APT · 오피스텔 …) — 비우면 전체 */
  houseTypes: string[]
  /** 세대수 범위 칸 (HOUSEHOLD_STEPS) */
  minHh: number
  maxHh: number
  /** 공고 시기 — '' 6개월 전체, '1' · '3' 개월 이내 */
  announcedWithin: string
  /** 입주 예정 — '' 전체, '12' · '24' 개월 이내, 'later' 2년 넘어 */
  moveIn: string
}

/** 세대수 슬라이더 칸 — 맨 끝은 "3,000세대 이상 (제한 없음)" */
const HOUSEHOLD_STEPS = [0, 50, 100, 200, 300, 500, 700, 1000, 1500, 2000, 3000]
const HH_LAST = HOUSEHOLD_STEPS.length - 1

const EMPTY: Filters = { kinds: { private: true, public: true }, areas: [], stages: [], q: '', houseTypes: [], minHh: 0, maxHh: HH_LAST, announcedWithin: '', moveIn: '' }

const VIEWS = ['calendar', 'list', 'map'] as const

export function PresalePage() {
  // 로그인한 회원이 정해 둔 기본 지역으로 시작한다
  const [filters, setFilters] = useState<Filters>(() => ({ ...EMPTY, areas: currentDefaultRegions() }))
  return (
    <ListPage>
      <PresaleList filters={filters} setFilters={setFilters} />
    </ListPage>
  )
}

function PresaleList({ filters, setFilters }: { filters: Filters; setFilters: (f: Filters | ((f: Filters) => Filters)) => void }) {
  const [regions, setRegions] = useState<Record<string, string[]>>({})
  const [showDetail, setShowDetail] = useState(false)
  const [sort, setSort] = useState<Sort>('newest')
  const [view, setView] = useStoredView('hw-presale-view', VIEWS)
  const [day, setDay] = useState<string | null>(null)

  useEffect(() => {
    fetchOnbidRegions().then(setRegions).catch(() => setRegions({}))
  }, [])

  // 전국 최근 6개월을 한 번 받는다 (서버 1시간 캐시) — 민간·공공·지역·상태는 아래에서 거른다
  const loaded = useLoad('all', (signal) => fetchPresales('', signal, 2000))
  const { loading, error } = loaded
  const all = useMemo(() => loaded.data?.items ?? [], [loaded.data])

  const today = todayIso()
  // 고른 공급 주체(민간·공공)의 공고 — 상세구분을 모르는 공고는 민간에 둔다
  const { kinds } = filters
  const mine = useMemo(() => all.filter((p) => kinds[p.supplyKind === '국민' ? 'public' : 'private']), [all, kinds])
  const houseTypes = useMemo(() => [...new Set(mine.map((p) => p.houseType).filter((v): v is string => !!v))].sort(), [mine])
  // 신청 가능한 공고만 — 로그인 + 켰을 때만 판정 (조건은 저장 안 함)
  const { keep, verdicts, counts: verdictCounts } = useEligibility(mine, judgePresale)

  const items = useMemo(() => {
    const q = filters.q.trim()
    const list = mine.filter((p) => {
      if (!matchesAreas(filters.areas, p.area, p.address)) return false
      if (filters.stages.length > 0 && !filters.stages.some((s) => (s === 'soon' ? startsWithinWeek(p, today) : stageOf(p, today) === s))) return false
      if (q && ![p.houseName, p.address, p.builder].some((v) => v?.includes(q))) return false
      if (filters.houseTypes.length > 0 && !(p.houseType && filters.houseTypes.includes(p.houseType))) return false
      const hh = p.totalHouseholds
      if (filters.minHh > 0 && (hh == null || hh < HOUSEHOLD_STEPS[filters.minHh])) return false
      if (filters.maxHh < HH_LAST && (hh == null || hh > HOUSEHOLD_STEPS[filters.maxHh])) return false
      if (filters.announcedWithin && (!p.announceDate || p.announceDate < monthsAgo(Number(filters.announcedWithin)))) return false
      if (filters.moveIn && !moveInMatches(p.moveInMonth, filters.moveIn)) return false
      if (!keep(p)) return false
      return true
    })
    const by: Record<Sort, (a: Presale, b: Presale) => number> = {
      newest: (a, b) => (b.announceDate ?? '').localeCompare(a.announceDate ?? ''),
      // 접수가 남은 것 중 끝나는 날이 가까운 순, 끝난 것은 뒤로
      receiptSoon: (a, b) => receiptKey(a, today).localeCompare(receiptKey(b, today)),
      households: (a, b) => (b.totalHouseholds ?? -1) - (a.totalHouseholds ?? -1),
    }
    return list.sort(by[sort])
  }, [mine, filters, sort, today, keep])
  const events = useMemo(() => items.flatMap((p) => presaleEvents(p, verdicts?.get(p))), [items, verdicts])
  // 지도 — 공고 좌표는 지도로 볼 때만 받는다. 점은 목록과 같은 조건으로 거르고, 누르면 그 공고 상세
  const points = useLoad(view === 'map' ? 'points' : null, (signal) => fetchPresalePoints(signal))
  const byNo = useMemo(() => new Map(items.map((p) => [p.houseManageNo, p])), [items])
  const mapPoints = useMemo(() => (points.data ?? []).filter((pt) => byNo.has(pt.id)), [points.data, byNo])
  const pointRow = useCallback(
    (id: string) => {
      const p = byNo.get(id)
      if (!p) return null
      const receipt = p.receiptStart ? `접수 ${p.receiptStart.slice(5).replace('-', '.')}${p.receiptEnd && p.receiptEnd !== p.receiptStart ? ` ~ ${p.receiptEnd.slice(5).replace('-', '.')}` : ''}` : null
      return { href: presaleHref(p), sub: [p.supplyKind, p.houseType, receipt].filter(Boolean).join(' · ') }
    },
    [byNo],
  )

  const update = (patch: Partial<Filters>) => setFilters((f) => ({ ...f, ...patch }))
  /** 요약 건수를 누르면 — 상세검색까지 모두 비우고(지역은 전국) 그 조건 하나만 걸어 목록으로. '신청 가능한 공고만'도 끈다 */
  const jump = (patch: Partial<Filters>, nextSort: Sort = 'newest') => {
    setFilters({ ...EMPTY, ...patch })
    setSort(nextSort)
    setDay(null)
    setView('list')
    useEligibilityStore.getState().setEnabled(false)
  }
  const detailCount = [
    !(kinds.private && kinds.public),
    filters.houseTypes.length > 0,
    filters.minHh > 0 || filters.maxHh < HH_LAST,
    filters.announcedWithin,
    filters.moveIn,
  ].filter(Boolean).length

  const open = mine.filter((p) => stageOf(p, today) === 'open').length
  const startingThisWeek = mine.filter((p) => startsWithinWeek(p, today)).length
  const latest = mine.reduce<string | null>((m, p) => (p.announceDate && (!m || p.announceDate > m) ? p.announceDate : m), null)
  // 상세검색 '공고 시기 1개월 이내'와 같은 기준 — 눌러서 목록으로 가면 같은 건수가 나오게
  const recentMonth = mine.filter((p) => p.announceDate && p.announceDate >= monthsAgo(1)).length

  return (
    <>
      <SummaryGrid>
        <SummaryCell>
          <SummaryBadge solid>오늘</SummaryBadge>
          <SummaryJump label="청약 접수중 공고" disabled={error != null} onClick={() => jump({ stages: ['open'] }, 'receiptSoon')}>
            <span className="text-neutral-500 dark:text-neutral-400">청약 접수중</span>
            {/* 못 받았으면 0 대신 — */}
            <span className="text-lg font-bold">{error != null ? '—' : open.toLocaleString()}건</span>
          </SummaryJump>
          <SummaryJump label="7일 안에 접수를 시작하는 공고" disabled={error != null} onClick={() => jump({ stages: ['soon'] }, 'receiptSoon')}>
            <span className="text-neutral-500 dark:text-neutral-400">7일 안 접수</span>
            <span className="font-semibold">{error != null ? '—' : startingThisWeek.toLocaleString()}건</span>
          </SummaryJump>
          <span className="text-neutral-300 dark:text-neutral-600" aria-hidden>
            |
          </span>
          {/* 최근 한 달 공고 수 — 마지막 공고일은 마우스를 올리면 */}
          <SummaryJump label={`최근 1개월 공고${latest ? ` (마지막 공고 ${latest})` : ''}`} disabled={error != null || !latest} onClick={() => jump({ announcedWithin: '1' })}>
            <span className="text-neutral-500 dark:text-neutral-400">최근 공고</span>
            <span className="font-semibold">{error != null || (loading && !latest) ? '—' : recentMonth.toLocaleString()}건</span>
          </SummaryJump>
        </SummaryCell>
        <TopTenCell
          load={fetchPopularPresales}
          toRows={(d) => ({
            range: popularRange(d),
            rows: d.items.map((n) => ({
              key: n.id,
              rank: n.rank,
              title: n.title ?? n.id,
              sub: [n.subtitle, scoreDetail(n)].filter(Boolean).join(' · '),
              href: favoriteHref('PRESALE', n.id),
              change: d.prevTo ? n.change : undefined,
            })),
          })}
          empty="이 기간에 본 사람·관심 담은 사람이 없어요"
        />
      </SummaryGrid>

      <SearchPanel
        label="분양 공고 검색"
        region={<RegionMultiPicker regions={regions} value={filters.areas} onChange={(areas) => update({ areas })} />}
        second={
          <MultiSelectField
            label="청약 상태"
            allLabel="청약 상태 전체"
            options={STAGE_OPTIONS}
            value={filters.stages}
            onChange={(stages) => update({ stages })}
          />
        }
        query={filters.q}
        onQuery={(q) => update({ q })}
        placeholder="단지명·주소·시공사"
        detailCount={detailCount}
        detailOpen={showDetail}
        onDetailToggle={() => setShowDetail((v) => !v)}
        onReset={() => setFilters({ ...EMPTY, areas: currentDefaultRegions() })}
        always={<EligibilityFilter counts={verdictCounts} />}
        detail={
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <span className="text-xs font-medium text-neutral-500 dark:text-neutral-400">공급 주체</span>
              <CheckOption checked={kinds.private} onChange={(v) => update({ kinds: { ...kinds, private: v } })}>
                민간 분양
              </CheckOption>
              <CheckOption checked={kinds.public} onChange={(v) => update({ kinds: { ...kinds, public: v } })}>
                공공 분양
              </CheckOption>
            </div>
            <ChipGroup label="주택 구분">
              <Chip active={filters.houseTypes.length === 0} onClick={() => update({ houseTypes: [] })}>
                전체
              </Chip>
              {houseTypes.map((t) => (
                <Chip
                  key={t}
                  active={filters.houseTypes.includes(t)}
                  onClick={() =>
                    update({ houseTypes: filters.houseTypes.includes(t) ? filters.houseTypes.filter((x) => x !== t) : [...filters.houseTypes, t] })
                  }
                >
                  {t}
                </Chip>
              ))}
            </ChipGroup>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
              <LabeledRange label="공급 세대수">
                <StepRangePicker
                  title="공급 세대수"
                  className="h-9"
                  lo={filters.minHh}
                  hi={filters.maxHh}
                  last={HH_LAST}
                  ticks={[0, 2, 5, 7, 9, HH_LAST]}
                  formatTick={(i) => (i >= HH_LAST ? '3천+' : HOUSEHOLD_STEPS[i].toLocaleString())}
                  rangeLabel={householdLabel}
                  minText={(lo) => (lo > 0 ? `최소 ${HOUSEHOLD_STEPS[lo].toLocaleString()}세대` : '최소 없음')}
                  maxText={(hi) => (hi < HH_LAST ? `최대 ${HOUSEHOLD_STEPS[hi].toLocaleString()}세대` : '최대 없음 (3,000세대 넘어도)')}
                  labelMin="최소 세대수"
                  labelMax="최대 세대수"
                  onApply={(minHh, maxHh) => update({ minHh, maxHh })}
                />
              </LabeledRange>
              <LabeledSelect label="공고 시기" value={filters.announcedWithin} onChange={(v) => update({ announcedWithin: v })}>
                <option value="">최근 6개월</option>
                <option value="1">1개월 이내</option>
                <option value="3">3개월 이내</option>
              </LabeledSelect>
              <LabeledSelect label="입주 예정" value={filters.moveIn} onChange={(v) => update({ moveIn: v })}>
                <option value="">전체</option>
                <option value="12">1년 이내</option>
                <option value="24">2년 이내</option>
                <option value="later">2년 넘어</option>
              </LabeledSelect>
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
          <NoticeHeatMap points={mapPoints} rowOf={pointRow} loading={points.loading} />
        </div>
      ) : (
        <div className="mt-3">
          {error != null && <ApiProblem error={error} />}
          {loading && <p className="py-10 text-center text-sm text-neutral-400">불러오는 중…</p>}
          {!loading && error == null && !kinds.private && !kinds.public && <EmptyResult>상세 검색에서 민간·공공 분양 중 하나 이상 골라 주세요.</EmptyResult>}
          {!loading && error == null && mine.length === 0 && kinds.public && !kinds.private && all.length > 0 && (
            <EmptyResult>최근 6개월 청약홈 국민(공공분양)·LH 분양주택 공고가 없어요.</EmptyResult>
          )}
          {!loading && error == null && mine.length > 0 && items.length === 0 && <EmptyResult>조건에 맞는 공고가 없어요.</EmptyResult>}
          {view === 'calendar' ? (
            !loading &&
            error == null && (
              <>
                <EventCalendar events={events} today={today} selected={day} onSelect={setDay} />
                {day && (
                  <DayCards day={day}>
                    {itemsOn(events, day).map((p) => (
                      <PresaleCard key={`${p.houseManageNo}-${p.pblancNo}`} p={p} today={today} verdict={verdicts?.get(p)} />
                    ))}
                  </DayCards>
                )}
              </>
            )
          ) : (
            items.length > 0 && <PresaleTable items={items} today={today} verdicts={verdicts} />
          )}
        </div>
      )}
    </>
  )
}

/** 공고 상세 화면 주소 */
function presaleHref(p: Presale): string | null {
  if (!p.houseManageNo) return null
  return `/presale/${encodeURIComponent(p.houseManageNo)}${p.pblancNo ? `?pblancNo=${encodeURIComponent(p.pblancNo)}` : ''}`
}

/** 달력에 얹을 일정 — 청약홈 갤러리보기처럼 청약 접수일만 하루 단위로. 앞 동그라미는 민간(민)·공공(공) */
function presaleEvents(p: Presale, verdict?: Judgement): CalEvent<Presale>[] {
  if (!p.receiptStart) return []
  const id = `${p.houseManageNo}-${p.pblancNo}`
  const name = p.houseName ?? '단지명 없음'
  const pub = p.supplyKind === '국민'
  const last = p.receiptEnd && p.receiptEnd >= p.receiptStart ? p.receiptEnd : p.receiptStart
  const out: CalEvent<Presale>[] = []
  // 접수는 보통 2~4일 (특별공급·1순위·2순위) — 날마다 따로 얹는다
  for (let d = p.receiptStart, i = 0; d <= last && i < 14; d = addDaysIso(d, 1), i++) {
    out.push({
      id: `${id}-${i}`,
      group: id,
      start: d,
      end: d,
      label: name,
      badge: pub ? '공' : '민',
      tone: pub ? 'green' : 'blue',
      // 공매 매물처럼 우리 상세 화면을 새 탭으로 — 청약홈 원문은 상세에서
      href: presaleHref(p),
      title: `[청약 접수 · ${pub ? '공공' : '민간'}] ${name}${p.area ? ` · ${p.area}` : ''}
접수 ${p.receiptStart} ~ ${last}${verdict ? `\n내 판정: ${verdict.verdict}` : ''}`,
      item: p,
    })
  }
  return out
}

function householdLabel(lo: number, hi: number) {
  if (lo === 0 && hi >= HH_LAST) return '전체'
  const n = (i: number) => `${HOUSEHOLD_STEPS[i].toLocaleString()}`
  if (lo === 0) return `${n(hi)}세대 이하`
  if (hi >= HH_LAST) return `${n(lo)}세대 이상`
  return `${n(lo)}~${n(hi)}세대`
}

/** 카드 — 누르면 주택형별 공급 세대·최고 분양가를 펼친다 */
function PresaleCard({ p, today, verdict }: { p: Presale; today: string; verdict?: Judgement }) {
  const [open, setOpen] = useState(false)
  const stage = stageOf(p, today)
  const fav = presaleFavorite(p)
  return (
    <li className="flex flex-col rounded-xl border border-neutral-200 p-4 transition-colors hover:border-orange-300 dark:border-neutral-800 dark:hover:border-orange-500/40">
      <div className="flex flex-wrap items-center gap-1.5">
        {p.houseType && <span className="rounded-md bg-neutral-100 px-1.5 py-0.5 text-xs font-medium text-neutral-700 dark:bg-neutral-800 dark:text-neutral-200">{p.houseType}</span>}
        <StageBadge stage={stage} />
        <DDay p={p} stage={stage} today={today} />
        <VerdictBadge judgement={verdict} />
        <span className="ml-auto text-xs text-neutral-500 dark:text-neutral-400">{p.area ?? ''}</span>
        {fav && <FavoriteButton type="PRESALE" id={fav.id} snapshot={fav.snapshot} small />}
      </div>
      {presaleHref(p) ? (
        <a href={presaleHref(p)!} target="_blank" rel="noopener" className="mt-2 font-semibold text-neutral-900 hover:text-orange-600 hover:underline dark:text-neutral-50 dark:hover:text-orange-400">
          {p.houseName ?? '단지명 없음'}
        </a>
      ) : (
        <p className="mt-2 font-semibold text-neutral-900 dark:text-neutral-50">{p.houseName ?? '단지명 없음'}</p>
      )}
      <p className="mt-0.5 line-clamp-1 text-xs text-neutral-500 dark:text-neutral-400">{p.address ?? '-'}</p>
      <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
        <dt className="text-neutral-400">세대수</dt>
        <dd>{p.totalHouseholds != null ? `${p.totalHouseholds.toLocaleString()}세대` : '-'}</dd>
        <dt className="text-neutral-400">접수</dt>
        <dd>
          {p.receiptStart ?? '-'} ~ {p.receiptEnd ?? '-'}
        </dd>
        <dt className="text-neutral-400">발표 · 입주</dt>
        <dd>
          {p.winnerDate ?? '-'} · {formatMoveIn(p.moveInMonth)}
        </dd>
        {p.builder && (
          <>
            <dt className="text-neutral-400">시공</dt>
            <dd className="truncate">{p.builder}</dd>
          </>
        )}
      </dl>
      <div className="mt-auto flex items-center justify-between gap-2 pt-3">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="cursor-pointer text-xs font-medium text-neutral-600 hover:text-orange-600 dark:text-neutral-300 dark:hover:text-orange-400"
        >
          주택형·분양가 {open ? '접기' : '보기'}
        </button>
        {p.pblancUrl && (
          <a href={p.pblancUrl} target="_blank" rel="noopener noreferrer" className="text-xs font-medium text-orange-600 hover:underline dark:text-orange-400">
            {p.category === 'LH' ? 'LH 공고' : '청약홈 공고'} ↗
          </a>
        )}
      </div>
      {open && p.houseManageNo && <Models houseManageNo={p.houseManageNo} category={p.category} />}
    </li>
  )
}

/** 주택형별 공급 세대·최고 분양가 — 펼칠 때 한 번 부른다 */
export function Models({ houseManageNo, category }: { houseManageNo: string; category: PresaleCategory }) {
  const [models, setModels] = useState<PresaleModel[] | 'loading' | 'error'>('loading')
  useEffect(() => {
    let alive = true
    fetchPresaleModels(houseManageNo, category)
      .then((list) => alive && setModels(list))
      .catch(() => alive && setModels('error'))
    return () => {
      alive = false
    }
  }, [houseManageNo, category])
  if (models === 'loading') return <p className="mt-2 text-xs text-neutral-400">주택형 불러오는 중…</p>
  if (models === 'error') return <p className="mt-2 text-xs text-red-500">주택형 정보를 불러오지 못했어요.</p>
  return (
    <table className="mt-2 w-full border-t border-neutral-100 pt-2 text-xs dark:border-neutral-800">
      <thead className="text-left text-neutral-400">
        <tr>
          <th className="py-1 font-medium">주택형</th>
          <th className="font-medium">공급면적</th>
          <th className="font-medium">일반/특별</th>
          <th className="text-right font-medium">최고 분양가</th>
        </tr>
      </thead>
      <tbody>
        {models.map((row, i) => (
          <tr key={i} className="border-t border-neutral-50 dark:border-neutral-800/60">
            <td className="py-1">{row.houseType}</td>
            <td>{row.supplyArea ? formatAreaText(row.supplyArea) : '-'}</td>
            <td>
              {row.households ?? '-'} / {row.specialHouseholds ?? '-'}
            </td>
            <td className="text-right">{row.topAmount != null ? formatManwon(row.topAmount) : '-'}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

/** 목록 보기 — 한 줄에 한 공고 */
function PresaleTable({ items, today, verdicts }: { items: Presale[]; today: string; verdicts: Map<Presale, Judgement> | null }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-neutral-200 dark:border-neutral-800">
      <table className="w-full min-w-[760px] text-sm">
        <thead className="bg-neutral-50 text-left text-xs text-neutral-500 dark:bg-neutral-800/60 dark:text-neutral-400">
          <tr>
            <th className="w-10 px-2 py-2 font-medium"><span className="sr-only">관심</span></th>
            <th className="px-3 py-2 font-medium">단지</th>
            <th className="px-3 py-2 font-medium">구분</th>
            <th className="px-3 py-2 text-right font-medium">세대수</th>
            <th className="px-3 py-2 font-medium">공고</th>
            <th className="px-3 py-2 font-medium">접수</th>
            <th className="px-3 py-2 font-medium">입주</th>
            <th className="px-3 py-2 font-medium">상태</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
          {items.map((p) => {
            const stage = stageOf(p, today)
            const fav = presaleFavorite(p)
            return (
              <tr key={`${p.houseManageNo}-${p.pblancNo}`} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/40">
                <td className="px-2 py-2">{fav && <FavoriteButton type="PRESALE" id={fav.id} snapshot={fav.snapshot} small />}</td>
                <td className="max-w-80 px-3 py-2">
                  {presaleHref(p) ? (
                    <a href={presaleHref(p)!} target="_blank" rel="noopener" className="font-medium hover:text-orange-600 hover:underline dark:hover:text-orange-400">
                      {p.houseName ?? '단지명 없음'}
                    </a>
                  ) : (
                    <span className="font-medium">{p.houseName ?? '단지명 없음'}</span>
                  )}
                  <p className="truncate text-xs text-neutral-500 dark:text-neutral-400">{p.address ?? '-'}</p>
                </td>
                <td className="px-3 py-2 text-xs">{p.houseType ?? '-'}</td>
                <td className="px-3 py-2 text-right text-xs">{p.totalHouseholds?.toLocaleString() ?? '-'}</td>
                <td className="px-3 py-2 text-xs whitespace-nowrap">{p.announceDate ?? '-'}</td>
                <td className="px-3 py-2 text-xs whitespace-nowrap">
                  {p.receiptStart ?? '-'} ~ {p.receiptEnd?.slice(5) ?? '-'}
                </td>
                <td className="px-3 py-2 text-xs whitespace-nowrap">{formatMoveIn(p.moveInMonth)}</td>
                <td className="px-3 py-2 whitespace-nowrap">
                  <StageBadge stage={stage} /> <DDay p={p} stage={stage} today={today} /> <VerdictBadge judgement={verdicts?.get(p)} />
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

function StageBadge({ stage }: { stage: Stage }) {
  const tone =
    stage === 'open'
      ? 'bg-orange-600 text-white dark:bg-orange-500'
      : stage === 'upcoming'
        ? 'border border-orange-300 text-orange-700 dark:border-orange-500/50 dark:text-orange-400'
        : 'bg-neutral-100 text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400'
  return <span className={`rounded-md px-1.5 py-0.5 text-xs font-medium ${tone}`}>{STAGE_LABEL[stage]}</span>
}

/** 접수 중이면 마감까지, 예정이면 시작까지 남은 날 */
function DDay({ p, stage, today }: { p: Presale; stage: Stage; today: string }) {
  const target = stage === 'open' ? p.receiptEnd : stage === 'upcoming' ? p.receiptStart : null
  if (!target) return null
  const left = daysBetween(today, target)
  const text = stage === 'open' ? (left === 0 ? '오늘 마감' : `마감 D-${left}`) : left === 0 ? '오늘 시작' : `시작 D-${left}`
  return <span className={`text-xs font-semibold ${stage === 'open' && left <= 3 ? 'text-orange-600 dark:text-orange-400' : 'text-neutral-500 dark:text-neutral-400'}`}>{text}</span>
}

function stageOf(p: Presale, today: string): Stage {
  if (!p.receiptStart || !p.receiptEnd) return 'unknown'
  if (today < p.receiptStart) return 'upcoming'
  if (today > p.receiptEnd) return 'closed'
  return 'open'
}

/** 접수 마감 임박순 — 접수 중(끝나는 날) → 접수 예정(시작하는 날) → 마감·미정 */
function receiptKey(p: Presale, today: string): string {
  const s = stageOf(p, today)
  if (s === 'open') return `0${p.receiptEnd}`
  if (s === 'upcoming') return `1${p.receiptStart}`
  return `2${p.receiptEnd ?? ''}`
}

/** 입주 예정 (yyyyMM) 이 조건에 맞는지 */
function moveInMatches(month: string | null, cond: string): boolean {
  if (!month || month.length < 6) return false
  const ym = Number(month.slice(0, 4)) * 12 + Number(month.slice(4, 6)) - 1
  const now = new Date()
  const diff = ym - (now.getFullYear() * 12 + now.getMonth())
  if (cond === 'later') return diff > 24
  return diff <= Number(cond)
}

function formatMoveIn(month: string | null): string {
  if (!month || month.length < 6) return '-'
  return `${month.slice(0, 4)}.${month.slice(4, 6)}`
}

function todayIso(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function addDaysIso(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00`)
  d.setDate(d.getDate() + days)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** 오늘부터 7일 안에 청약 접수를 시작 */
function startsWithinWeek(p: Presale, today: string): boolean {
  return !!p.receiptStart && p.receiptStart >= today && p.receiptStart <= addDaysIso(today, 7)
}

function monthsAgo(months: number): string {
  const d = new Date()
  d.setMonth(d.getMonth() - months)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function daysBetween(from: string, to: string): number {
  return Math.round((new Date(`${to}T00:00:00`).getTime() - new Date(`${from}T00:00:00`).getTime()) / 86_400_000)
}
