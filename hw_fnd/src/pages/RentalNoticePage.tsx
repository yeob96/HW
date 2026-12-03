import { useMemo, useState } from 'react'
import { type OnbidSearch, type RentalNotice, fetchRentalNotices } from '../api/client'
import { ApiProblem } from '../components/ApiProblem'
import { type CalEvent, DayCards, EventCalendar } from '../components/EventCalendar'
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
} from '../components/ListTemplate'
import { OnbidMap } from '../components/OnbidMap'
import { RegionMultiPicker, fieldClass } from '../components/RegionMultiPicker'
import { itemsOn } from '../utils/calendarItems'
import { matchesAreas } from '../utils/regionMatch'
import { useLoad } from '../utils/useLoad'
import { useStoredView } from '../utils/useStoredView'

/**
 * 임대주택 공고 — 공매 목록과 같은 틀(ListTemplate). 민간·공공은 탭 대신 상세 검색 체크박스(기본 둘 다).
 * 보기는 갤러리(달력 — 공고마다 게시일~마감일을 긴 띠로)·목록·지도.
 *  - 공공 임대: LH 임대주택 모집공고 (최근 석 달, 한국토지주택공사_분양임대공고문 조회 서비스 — 공공데이터포털 활용신청 필요).
 *    전부 한 번 받아 지역(여러 곳)·상태·유형·마감은 화면에서 거른다. 공고를 누르면 LH 청약플러스 공고가 새 탭으로.
 *  - 민간 임대: 같은 화면을 데이터 없이 (경매 탭처럼).
 *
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
  /** 마감 — '' 전체, '0' 오늘, N 일 이내 */
  closeWithin: string
  /** 게시 — '' 석 달 전체, '7' · '30' 일 이내 */
  postedWithin: string
  /** 마감된 공고 빼기 */
  hideClosed: boolean
}

const EMPTY: Filters = { kinds: { private: true, public: true }, areas: [], status: '', q: '', types: [], closeWithin: '', postedWithin: '', hideClosed: false }

const VIEWS = ['calendar', 'list', 'map'] as const

const LEGEND = [
  { tone: 'blue', label: '접수중' },
  { tone: 'orange', label: '공고중' },
  { tone: 'gray', label: '마감' },
] as const

export function RentalNoticePage() {
  const [filters, setFilters] = useState<Filters>(EMPTY)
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
  const types = useMemo(() => [...new Set(all.map((n) => n.type).filter((v): v is string => !!v))].sort(), [all])

  const items = useMemo(() => {
    const q = filters.q.trim()
    const list = all.filter((n) => {
      if (!matchesAreas(filters.areas, n.region, null, n.region?.startsWith('전국'))) return false
      if (filters.status && n.status !== filters.status && !(filters.status === '공고중' && n.status === '정정공고중')) return false
      if (q && !n.name.includes(q)) return false
      if (filters.types.length > 0 && !(n.type && filters.types.includes(n.type))) return false
      if (filters.hideClosed && isClosed(n, today)) return false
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
  }, [all, filters, sort, today])
  const events = useMemo(() => items.flatMap((n, i) => rentalEvent(n, i, today)), [items, today])

  const update = (patch: Partial<Filters>) => setFilters((f) => ({ ...f, ...patch }))
  const detailCount = [!(kinds.private && kinds.public), filters.types.length > 0, filters.closeWithin, filters.postedWithin, filters.hideClosed].filter(Boolean).length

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
          <span className="text-neutral-500 dark:text-neutral-400">접수중</span>
          {/* 민간(준비 중)이거나 못 받았으면 0 대신 — */}
          <span className={`text-lg font-bold ${known ? '' : 'text-neutral-300 dark:text-neutral-600'}`}>{known ? receiving.toLocaleString() : '—'}건</span>
          <span className="ml-auto text-neutral-500 dark:text-neutral-400">공고중 {known ? announcing.toLocaleString() : '—'}건</span>
        </SummaryCell>
        <SummaryCell>
          <SummaryBadge>마감 임박</SummaryBadge>
          {pub ? (
            <span className="text-neutral-500 dark:text-neutral-400">
              7일 안에 마감 <span className="font-semibold text-neutral-900 dark:text-neutral-100">{known ? closingWeek.toLocaleString() : '—'}건</span>
            </span>
          ) : (
            <span className="text-neutral-400">민간 임대 데이터를 연결하면 보여요</span>
          )}
        </SummaryCell>
      </SummaryGrid>

      <SearchPanel
        label="임대주택 공고 검색"
        region={<RegionMultiPicker regions={SIDO_ONLY} value={filters.areas} onChange={(areas) => update({ areas })} />}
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
        placeholder="공고명 (예: 행복주택, 청년)"
        detailCount={detailCount}
        detailOpen={showDetail}
        onDetailToggle={() => setShowDetail((v) => !v)}
        onReset={() => setFilters(EMPTY)}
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
            <ChipGroup label="공급 유형">
              <Chip active={filters.types.length === 0} onClick={() => update({ types: [] })}>
                전체
              </Chip>
              {types.map((t) => (
                <Chip key={t} active={filters.types.includes(t)} onClick={() => update({ types: filters.types.includes(t) ? filters.types.filter((x) => x !== t) : [...filters.types, t] })}>
                  {t}
                </Chip>
              ))}
              {!pub && <span className="self-center text-xs text-neutral-400">유형은 데이터를 연결하면 나와요</span>}
            </ChipGroup>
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
            <CheckOption checked={filters.hideClosed} onChange={(hideClosed) => update({ hideClosed })}>
              마감된 공고 빼기
            </CheckOption>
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
          <OnbidMap
            search={{ areas: filters.areas.join(',') || undefined } as OnbidSearch}
            onClearAreas={() => update({ areas: [] })}
            noData="임대주택 단지 위치는 아직 준비 중이에요"
          />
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
                <EventCalendar events={events} today={today} selected={day} onSelect={setDay} legend={[...LEGEND]} maxLanes={5} />
                {day && (
                  <DayCards day={day}>
                    {itemsOn(events, day).map((n, i) => (
                      <li key={`${n.url ?? n.name}-${i}`}>
                        <NoticeCard notice={n} today={today} />
                      </li>
                    ))}
                  </DayCards>
                )}
              </>
            )
          ) : (
            items.length > 0 && <NoticeTable items={items} today={today} />
          )}
        </div>
      )}
    </>
  )
}

/**
 * 달력에 얹을 일정 — 임대 공고는 신청 기간이 길어 게시일부터 마감일까지 한 줄로 이어 그린다.
 * 마감일이 없으면 게시일 하루, 게시일이 없으면 마감일 하루. 띠 앞 글자는 유형 첫 글자(행복주택 → 행).
 */
function rentalEvent(n: RentalNotice, i: number, today: string): CalEvent<RentalNotice>[] {
  const start = n.postedDate ?? n.closeDate
  if (!start) return []
  const end = n.closeDate && n.closeDate >= start ? n.closeDate : start
  const tone = isClosed(n, today) ? 'gray' : n.status === '접수중' ? 'blue' : 'orange'
  const period = n.postedDate && n.closeDate ? ` · ${n.postedDate} ~ ${n.closeDate}` : ''
  return [
    {
      id: `${start}-${i}`,
      start,
      end,
      label: n.name,
      badge: n.type?.slice(0, 1) || '임',
      tone,
      href: n.url,
      title: `[${n.type ?? '임대'} · ${n.status}] ${n.name}${n.region ? ` · ${n.region}` : ''}${period}`,
      item: n,
    },
  ]
}

/** 카드 — 유형·상태 배지, 공고명, 지역, 게시일~마감일 (마감까지 며칠). 누르면 LH 청약플러스 공고가 새 탭으로 */
function NoticeCard({ notice: n, today }: { notice: RentalNotice; today: string }) {
  const body = (
    <>
      <div className="flex flex-wrap items-center gap-1.5">
        {n.type && <span className="rounded-md bg-neutral-100 px-1.5 py-0.5 text-xs font-medium text-neutral-700 dark:bg-neutral-800 dark:text-neutral-200">{n.type}</span>}
        {n.status && <StatusBadge status={n.status} />}
        <CloseDDay notice={n} today={today} />
        <span className="ml-auto text-xs text-neutral-500 dark:text-neutral-400">{n.region ?? '-'}</span>
      </div>
      <p className="mt-2 line-clamp-2 text-sm font-semibold text-neutral-900 group-hover:underline dark:text-neutral-50">{n.name}</p>
      <p className="mt-2 text-xs text-neutral-500 dark:text-neutral-400">
        게시 {n.postedDate ?? '-'} · 마감 {n.closeDate ?? '-'}
      </p>
    </>
  )
  const box = 'group flex h-full flex-col rounded-xl border border-neutral-200 p-4 transition-colors dark:border-neutral-800'
  return n.url ? (
    <a href={n.url} target="_blank" rel="noopener noreferrer" className={`${box} hover:border-orange-300 hover:bg-orange-50/40 dark:hover:border-orange-500/40 dark:hover:bg-orange-500/5`}>
      {body}
    </a>
  ) : (
    <div className={box}>{body}</div>
  )
}

/** 목록 보기 — 한 줄에 한 공고 */
function NoticeTable({ items, today }: { items: RentalNotice[]; today: string }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-neutral-200 dark:border-neutral-800">
      <table className="w-full min-w-[720px] text-sm">
        <thead className="bg-neutral-50 text-left text-xs text-neutral-500 dark:bg-neutral-800/60 dark:text-neutral-400">
          <tr>
            <th className="px-3 py-2 font-medium">공고명</th>
            <th className="px-3 py-2 font-medium">유형</th>
            <th className="px-3 py-2 font-medium">지역</th>
            <th className="px-3 py-2 font-medium">게시</th>
            <th className="px-3 py-2 font-medium">마감</th>
            <th className="px-3 py-2 font-medium">상태</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
          {items.map((n, i) => (
            <tr key={`${n.url ?? n.name}-${i}`} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/40">
              <td className="max-w-96 px-3 py-2">
                {n.url ? (
                  <a href={n.url} target="_blank" rel="noopener noreferrer" className="line-clamp-1 font-medium hover:text-orange-600 hover:underline dark:hover:text-orange-400">
                    {n.name}
                  </a>
                ) : (
                  <span className="line-clamp-1 font-medium">{n.name}</span>
                )}
              </td>
              <td className="px-3 py-2 text-xs whitespace-nowrap">{n.type ?? '-'}</td>
              <td className="px-3 py-2 text-xs whitespace-nowrap">{n.region ?? '-'}</td>
              <td className="px-3 py-2 text-xs whitespace-nowrap">{n.postedDate ?? '-'}</td>
              <td className="px-3 py-2 text-xs whitespace-nowrap">{n.closeDate ?? '-'}</td>
              <td className="px-3 py-2 whitespace-nowrap">
                {n.status && <StatusBadge status={n.status} />} <CloseDDay notice={n} today={today} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function StatusBadge({ status }: { status: string }) {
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
