import { type Dispatch, type SetStateAction, useEffect, useMemo, useState } from 'react'
import { type Presale, favoriteHref, fetchOnbidRegions, fetchPopularPresales, presaleFavoriteId } from '../api/client'
import { ApiProblem } from '../components/ApiProblem'
import { VerdictBadge } from '../components/EligibilityFilter'
import { type CalEvent, DayCards, EventCalendar } from '../components/EventCalendar'
import { FavoriteButton } from '../components/FavoriteButton'
import { EmptyResult, ListPage, ResultHeader, SummaryBadge, SummaryCell, SummaryGrid, SummaryJump } from '../components/ListTemplate'
import { TopTenCell } from '../components/PopularPanel'
import { PresaleSearch } from '../components/PresaleFilters'
import { PresaleMapScreen } from '../components/PresaleMapScreen'
import { Models, StageBadge } from '../components/PresaleSections'
import { RegionMultiPicker } from '../components/RegionMultiPicker'
import { useEligibilityStore } from '../store/eligibilityStore'
import { itemsOn } from '../utils/calendarItems'
import type { Judgement } from '../utils/eligibility'
import { presaleFavorite } from '../utils/favoriteSnapshots'
import { type Stage, daysBetween } from '../utils/noticePlaces'
import { byNumber } from '../utils/placeList'
import { popularRange, scoreDetail } from '../utils/popular'
import { EMPTY_PRESALE, type PresaleFilters, addDays, comparePresaleDeadline, isPublicPresale, moveInText, presaleStage, startsWithinWeek } from '../utils/presaleFilters'
import { defaultPresaleFilters, usePresales } from '../utils/usePresales'
import { useStoredView } from '../utils/useStoredView'

/**
 * 분양 — 최근 6개월 모집공고. 달력·목록은 공매 목록과 같은 틀(ListTemplate).
 * 청약홈(한국부동산원) APT 분양 · 무순위·잔여세대 · 임의공급 · 오피스텔·도시형 + LH 분양주택 공고(청약홈과 겹치는 건 서버가 뺀다).
 * 주택 구분 칩(APT · 무순위 · 임의공급 · 오피스텔 · LH 공공분양 …)은 받은 공고에 있는 값으로.
 * 처음에는 아파트 시세와 같은 지도 화면(PresaleMapScreen)으로 열고, 지도 설정(톱니)에서 달력(청약 접수일만 날마다, 앞 동그라미는 민·공)·목록으로 바꾼다 — 고른 보기는 브라우저에 기억한다.
 * 달력·목록에서 민간·공공은 탭 대신 상세 검색 체크박스(기본 둘 다).
 * 공공 = 주택상세구분 "국민"(청약홈 공공분양·LH), 나머지는 민간. 전국을 한 번 받아 지역·상태·조건은 화면에서 거른다.
 * LH 공고는 목록에 접수 기간이 없어(마감일만) 달력에 안 나온다.
 *
 * TODO(분양 확장):
 *  - SH·GH 분양 공고 — 공고 오픈API 를 찾지 못했다 (임대 쪽 TODO 와 같음)
 */

type Sort = 'newest' | 'receiptSoon' | 'households'
const SORTS: { value: Sort; label: string }[] = [
  { value: 'newest', label: '최근 공고순' },
  { value: 'receiptSoon', label: '접수 마감 임박순' },
  { value: 'households', label: '세대수 많은 순' },
]

type View = 'map' | 'calendar' | 'list'
/** 처음 열면 지도 — 예전 보기 기록(hw-presale-view, 달력이 기본)은 이어 쓰지 않는다 */
const VIEWS: readonly View[] = ['map', 'calendar', 'list']

export function PresalePage() {
  const [filters, setFilters] = useState<PresaleFilters>(defaultPresaleFilters)
  const [view, setView] = useStoredView('hw-presale-screen', VIEWS)
  /** 달력·목록에서 지도로 넘어올 때 보던 지역 */
  const [startAt, setStartAt] = useState<string | null>(null)

  if (view === 'map') {
    return (
      <PresaleMapScreen
        filters={filters}
        setFilters={setFilters}
        startAt={startAt}
        onView={(v, areas) => {
          setFilters((f) => ({ ...f, areas }))
          setView(v)
          window.scrollTo(0, 0)
        }}
      />
    )
  }
  return (
    <ListPage>
      <PresaleList
        filters={filters}
        setFilters={setFilters}
        view={view === 'list' ? 'list' : 'calendar'}
        onView={(v) => {
          if (v === 'map') setStartAt(filters.areas[0] ?? null)
          setView(v)
        }}
      />
    </ListPage>
  )
}

function PresaleList({ filters, setFilters, view, onView }: { filters: PresaleFilters; setFilters: Dispatch<SetStateAction<PresaleFilters>>; view: 'calendar' | 'list'; onView: (view: View) => void }) {
  const { kinds } = filters
  const { today, loading, error, all, items: found, verdicts, options } = usePresales(filters)
  const [regions, setRegions] = useState<Record<string, string[]>>({})
  const [sort, setSort] = useState<Sort>('newest')
  const [day, setDay] = useState<string | null>(null)

  useEffect(() => {
    fetchOnbidRegions().then(setRegions).catch(() => setRegions({}))
  }, [])

  const items = useMemo(() => {
    const by: Record<Sort, (a: Presale, b: Presale) => number> = {
      newest: (a, b) => (b.announceDate ?? '').localeCompare(a.announceDate ?? ''),
      receiptSoon: (a, b) => comparePresaleDeadline(a, b, today),
      households: byNumber((p) => p.totalHouseholds, -1),
    }
    return [...found].sort(by[sort])
  }, [found, sort, today])
  const events = useMemo(() => items.flatMap((p) => presaleEvents(p, verdicts?.get(p))), [items, verdicts])

  /** 요약 건수를 누르면 — 상세검색까지 모두 비우고(지역은 전국) 그 조건 하나만 걸어 목록으로. '신청 가능한 공고만'도 끈다 */
  const jump = (patch: Partial<PresaleFilters>, nextSort: Sort = 'newest') => {
    setFilters({ ...EMPTY_PRESALE, ...patch })
    setSort(nextSort)
    setDay(null)
    onView('list')
    useEligibilityStore.getState().setEnabled(false)
  }

  const open = all.filter((p) => presaleStage(p, today) === 'open').length
  const startingThisWeek = all.filter((p) => startsWithinWeek(p, today)).length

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

      <PresaleSearch
        region={<RegionMultiPicker regions={regions} value={filters.areas} onChange={(areas) => setFilters((f) => ({ ...f, areas }))} />}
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

      <div className="mt-3">
        {error != null && <ApiProblem error={error} />}
        {loading && <p className="py-10 text-center text-sm text-neutral-400">불러오는 중…</p>}
        {!loading && error == null && !kinds.private && !kinds.public && <EmptyResult>상세 검색에서 민간·공공 분양 중 하나 이상 골라 주세요.</EmptyResult>}
        {!loading && error == null && all.length === 0 && kinds.public && !kinds.private && (
          <EmptyResult>최근 6개월 청약홈 국민(공공분양)·LH 분양주택 공고가 없어요.</EmptyResult>
        )}
        {!loading && error == null && all.length > 0 && items.length === 0 && <EmptyResult>조건에 맞는 공고가 없어요.</EmptyResult>}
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
    </>
  )
}

/** 공고 상세 화면 주소 */
const presaleHref = (p: Presale): string | null => (p.houseManageNo ? favoriteHref('PRESALE', presaleFavoriteId(p.houseManageNo, p.pblancNo)) : null)

/** 달력에 얹을 일정 — 청약홈 갤러리보기처럼 청약 접수일만 하루 단위로. 앞 동그라미는 민간(민)·공공(공) */
function presaleEvents(p: Presale, verdict?: Judgement): CalEvent<Presale>[] {
  if (!p.receiptStart) return []
  const id = `${p.houseManageNo}-${p.pblancNo}`
  const name = p.houseName ?? '단지명 없음'
  const pub = isPublicPresale(p)
  const last = p.receiptEnd && p.receiptEnd >= p.receiptStart ? p.receiptEnd : p.receiptStart
  const out: CalEvent<Presale>[] = []
  // 접수는 보통 2~4일 (특별공급·1순위·2순위) — 날마다 따로 얹는다
  for (let d = p.receiptStart, i = 0; d <= last && i < 14; d = addDays(d, 1), i++) {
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

/** 카드 — 누르면 주택형별 공급 세대·최고 분양가를 펼친다 */
function PresaleCard({ p, today, verdict }: { p: Presale; today: string; verdict?: Judgement }) {
  const [open, setOpen] = useState(false)
  const stage = presaleStage(p, today)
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
          {p.winnerDate ?? '-'} · {moveInText(p.moveInMonth) ?? '-'}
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

/** 목록 보기 — 한 줄에 한 공고 */
function PresaleTable({ items, today, verdicts }: { items: Presale[]; today: string; verdicts: Map<Presale, Judgement> | null }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-neutral-200 dark:border-neutral-800">
      <table className="w-full min-w-[760px] text-sm">
        <thead className="bg-neutral-50 text-left text-xs whitespace-nowrap text-neutral-500 dark:bg-neutral-800/60 dark:text-neutral-400">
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
            const stage = presaleStage(p, today)
            const fav = presaleFavorite(p)
            return (
              <tr key={`${p.houseManageNo}-${p.pblancNo}`} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/40">
                <td className="px-2 py-2">{fav && <FavoriteButton type="PRESALE" id={fav.id} snapshot={fav.snapshot} small />}</td>
                <td className="w-full max-w-0 min-w-48 px-3 py-2 break-keep">
                  {presaleHref(p) ? (
                    <a href={presaleHref(p)!} target="_blank" rel="noopener" className="font-medium hover:text-orange-600 hover:underline dark:hover:text-orange-400">
                      {p.houseName ?? '단지명 없음'}
                    </a>
                  ) : (
                    <span className="font-medium">{p.houseName ?? '단지명 없음'}</span>
                  )}
                  <p className="truncate text-xs text-neutral-500 dark:text-neutral-400">{p.address ?? '-'}</p>
                </td>
                <td className="px-3 py-2 text-xs whitespace-nowrap">{p.houseType ?? '-'}</td>
                <td className="px-3 py-2 text-right text-xs">{p.totalHouseholds?.toLocaleString() ?? '-'}</td>
                <td className="px-3 py-2 text-xs whitespace-nowrap">{p.announceDate ?? '-'}</td>
                <td className="px-3 py-2 text-xs whitespace-nowrap">
                  {p.receiptStart ?? '-'} ~ {p.receiptEnd?.slice(5) ?? '-'}
                </td>
                <td className="px-3 py-2 text-xs whitespace-nowrap">{moveInText(p.moveInMonth) ?? '-'}</td>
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

/** 접수 중이면 마감까지, 예정이면 시작까지 남은 날 */
function DDay({ p, stage, today }: { p: Presale; stage: Stage; today: string }) {
  const target = stage === 'open' ? p.receiptEnd : stage === 'upcoming' ? p.receiptStart : null
  if (!target) return null
  const left = daysBetween(today, target)
  const text = stage === 'open' ? (left === 0 ? '오늘 마감' : `마감 D-${left}`) : left === 0 ? '오늘 시작' : `시작 D-${left}`
  return <span className={`text-xs font-semibold ${stage === 'open' && left <= 3 ? 'text-orange-600 dark:text-orange-400' : 'text-neutral-500 dark:text-neutral-400'}`}>{text}</span>
}
