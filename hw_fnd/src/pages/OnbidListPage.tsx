import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  type OnbidItem,
  type OnbidSort,
  type OnbidSummary,
  fetchOnbidItems,
  fetchOnbidOrgs,
  fetchOnbidRegions,
  fetchOnbidSummary,
  fetchPopularAuctions,
} from '../api/client'
import { ApiProblem } from '../components/ApiProblem'
import { DetailFilters } from '../components/AuctionFilters'
import { AuctionMapScreen } from '../components/AuctionMapScreen'
import { UsbdBadge } from '../components/AuctionSections'
import { CautionBadges } from '../components/CautionBadges'
import { FavoriteButton } from '../components/FavoriteButton'
import { KindTabs, SearchPanel, SummaryJump, ViewButton } from '../components/ListTemplate'
import { TopTenCell } from '../components/PopularPanel'
import { PriceRangePicker } from '../components/PriceRangePicker'
import { RegionMultiPicker, fieldClass } from '../components/RegionMultiPicker'
import { EMPTY, type Filters, detailCount, toSearch, withDefaultAreas } from '../utils/auctionFilters'
import { formatWon } from '../utils/format'
import { dDay, formatAge, formatArea, formatShort, isBuilding, ratioTone } from '../utils/onbidFormat'
import { popularRange, scoreDetail } from '../utils/popular'
import { useAuctionAlert } from '../utils/useAuctionAlert'
import { useLoad } from '../utils/useLoad'
import { useStoredView } from '../utils/useStoredView'

const PAGE_SIZE = 24

const SORTS: Array<{ value: OnbidSort; label: string }> = [
  { value: 'endAsc', label: '마감 임박순' },
  { value: 'ratioAsc', label: '감정가 대비 싼 순' },
  { value: 'priceAsc', label: '최저가 낮은 순' },
  { value: 'priceDesc', label: '최저가 높은 순' },
  { value: 'usbdDesc', label: '유찰 많은 순' },
  { value: 'newest', label: '새로 들어온 순' },
]

type View = 'map' | 'card' | 'list'
/** 처음 열면 지도 — 예전 보기 기록(hw-auction-view, 카드가 기본)은 이어 쓰지 않는다 */
const VIEWS: readonly View[] = ['map', 'card', 'list']

/**
 * 공매·경매. 처음에는 아파트 시세와 같은 지도 화면(AuctionMapScreen)으로 열고, 지도 설정(톱니)에서 카드·목록 보기로 바꾼다 — 고른 보기는 브라우저에 기억한다.
 * 공매는 온비드에서 수집한 실제 물건, 경매(법원)는 공개 API 가 없어 아직 없다 — 같은 화면을 데이터 없이 보여 준다.
 * 검색 조건은 공매·경매마다 따로 기억하고, 지도와 카드·목록은 같은 조건을 쓴다
 */
export function OnbidListPage() {
  const [params, setParams] = useSearchParams()
  const kind = params.get('kind') === 'court' ? 'court' : 'onbid'
  const setKind = (k: 'onbid' | 'court') => setParams(k === 'onbid' ? {} : { kind: k })
  // 로그인한 회원이 톱니바퀴로 정해 둔 기본 지역으로 시작한다
  const [onbidFilters, setOnbidFilters] = useState<Filters>(withDefaultAreas)
  const [courtFilters, setCourtFilters] = useState<Filters>(withDefaultAreas)
  const [filters, setFilters] = kind === 'court' ? [courtFilters, setCourtFilters] : [onbidFilters, setOnbidFilters]
  const [view, setView] = useStoredView('hw-auction-screen', VIEWS)
  /** 카드·목록에서 지도로 넘어올 때 보던 지역 */
  const [startAt, setStartAt] = useState<string | null>(null)
  const alert = useAuctionAlert()

  if (view === 'map') {
    return (
      <AuctionMapScreen
        kind={kind}
        onKind={setKind}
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
    <div className="min-h-[calc(100vh-57px)] bg-white text-neutral-900 dark:bg-neutral-900 dark:text-neutral-100">
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        <KindTabs
          label="물건 종류"
          tabs={[
            ['onbid', '공매'],
            ['court', '경매'],
          ]}
          value={kind}
          onChange={setKind}
          aside={kind === 'onbid' && <AlertBell alert={alert} onClick={() => void alert.toggle(filters)} />}
        />
        <OnbidList
          key={kind}
          kind={kind}
          filters={filters}
          setFilters={setFilters}
          view={view === 'list' ? 'list' : 'card'}
          onView={(v) => {
            if (v === 'map') setStartAt(filters.areas[0] ?? null)
            setView(v)
          }}
        />
      </div>
    </div>
  )
}

/** 새 물건 알림 — 켜져 있으면 꽉 찬 종(누르면 모두 끔), 꺼져 있으면 빈 종(누르면 켬) */
function AlertBell({ alert: { on, busy, message, label }, onClick }: { alert: ReturnType<typeof useAuctionAlert>; onClick: () => void }) {
  return (
    <div className="flex items-center gap-2">
      {message && (
        <p role="status" className="text-xs text-neutral-500 dark:text-neutral-400">
          {message}{' '}
          <Link to="/alerts" className="font-medium text-orange-600 hover:underline dark:text-orange-400">
            조건 보기
          </Link>
        </p>
      )}
      <button
        type="button"
        onClick={onClick}
        disabled={busy}
        aria-label={label}
        aria-pressed={on}
        className={[
          'group relative flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg transition-colors disabled:opacity-50',
          on
            ? 'text-orange-600 hover:bg-orange-50 dark:text-orange-400 dark:hover:bg-orange-500/10'
            : 'text-neutral-500 hover:bg-neutral-100 hover:text-neutral-800 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100',
        ].join(' ')}
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill={on ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
          <path d="M10.3 21a1.9 1.9 0 0 0 3.4 0" fill="none" />
        </svg>
        <span
          role="tooltip"
          className="pointer-events-none absolute top-full right-0 z-50 mt-1.5 rounded-md bg-neutral-900 px-2 py-1 text-xs font-medium whitespace-nowrap text-white opacity-0 shadow transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 dark:bg-neutral-100 dark:text-neutral-900"
        >
          {label}
        </span>
      </button>
    </div>
  )
}

/** 경매 결과 자리 — 데이터를 잇기 전까지 (카드·목록 보기) */
function CourtNotice() {
  return (
    <div className="mt-3 rounded-xl border border-dashed border-neutral-300 bg-neutral-50 px-6 py-12 text-center dark:border-neutral-700 dark:bg-neutral-800/40">
      <p className="text-base font-semibold">법원 경매 물건은 아직 준비 중이에요</p>
      <p className="mt-2 text-sm text-neutral-500 dark:text-neutral-400">
        검색 조건은 미리 골라 볼 수 있지만, 경매 데이터를 연결하기 전이라 결과는 아직 없어요. 지금은 공매 탭에서 온비드 물건을 볼 수 있어요.
      </p>
    </div>
  )
}

/** 경매 요약 자리 — 공매의 오늘 마감·TOP 10 과 같은 모양, 값은 데이터를 이으면 채운다 */
function CourtSummaryBar() {
  // TODO(경매 데이터): 오늘 마감 매각기일 건수·법원 수·진행 중 건수, 인기 TOP 10
  const cell = 'flex flex-wrap items-baseline gap-x-3 gap-y-1 bg-white px-4 py-3 dark:bg-neutral-900'
  return (
    <div className="mt-4 grid gap-px overflow-hidden rounded-xl border border-neutral-200 bg-neutral-200 text-sm sm:grid-cols-2 dark:border-neutral-800 dark:bg-neutral-800">
      <div className={cell}>
        <span className="rounded-full bg-orange-600 px-2 py-0.5 text-xs font-semibold text-white">오늘</span>
        <span className="text-neutral-500 dark:text-neutral-400">매각기일</span>
        <span className="text-lg font-bold text-neutral-300 dark:text-neutral-600">—건</span>
        <span className="ml-auto text-neutral-500 dark:text-neutral-400">진행 중 —건</span>
      </div>
      <div className={cell}>
        <span className="rounded-full border border-neutral-300 px-2 py-0.5 text-xs font-semibold text-neutral-600 dark:border-neutral-600 dark:text-neutral-300">
          TOP 10
        </span>
        <span className="text-neutral-400">경매 데이터를 연결하면 보여요</span>
      </div>
    </div>
  )
}

/**
 * 카드·목록 보기 — 요약·검색줄·상세검색·결과.
 * kind="court"(법원 경매)는 같은 화면을 데이터 없이 띄운다: 지역 목록만 받고(고르기용), 검색·요약·처분기관은 부르지 않는다.
 * TODO(경매 데이터): 경매 API(또는 수집)를 이으면 court 일 때도 toSearch → 경매 검색을 부르고, 결과를 ItemCard/ItemTable·지도(AuctionMapScreen)에 넣는다.
 * 그때 상세검색의 공매 전용 칸(재산 종류·처분 방식)과 정렬은 경매에 맞게 바꾼다
 */
function OnbidList({
  kind,
  filters,
  setFilters,
  view,
  onView,
}: {
  kind: 'onbid' | 'court'
  filters: Filters
  setFilters: React.Dispatch<React.SetStateAction<Filters>>
  view: 'card' | 'list'
  onView: (view: View) => void
}) {
  const court = kind === 'court'
  const [showDetail, setShowDetail] = useState(false)
  const [sort, setSort] = useState<OnbidSort>('endAsc')
  const [page, setPage] = useState(0)

  // 지역(시도·시군구) 목록은 경매도 같이 쓴다 — 고르기용. TODO(경매 데이터): 법원 목록·경매 요약
  const { data: regions = {} } = useLoad('regions', () => fetchOnbidRegions())
  const { data: orgs = [] } = useLoad(court ? null : 'orgs', () => fetchOnbidOrgs())
  const { data: summary } = useLoad(court ? null : 'summary', () => fetchOnbidSummary())

  const search = useMemo(() => ({ ...toSearch(filters), sort, page, size: PAGE_SIZE }), [filters, sort, page])

  // 검색어를 칠 때마다 부르지 않도록 잠깐(0.25초) 기다린다. 경매는 TODO(경매 데이터) — 조건만 고르고 부르지 않는다
  const loaded = useLoad(court ? null : JSON.stringify(search), (signal) => fetchOnbidItems(search, signal), 250)
  const { loading, error } = loaded
  const items = useMemo<OnbidItem[]>(() => loaded.data?.items ?? [], [loaded.data])
  const total = loaded.data?.total ?? 0
  const totalPages = loaded.data?.totalPages ?? 0
  const configured = loaded.data?.collectorConfigured ?? true

  const update = (patch: Partial<Filters>) => {
    setFilters((f) => ({ ...f, ...patch }))
    setPage(0)
  }
  /**
   * 요약 건수를 누르면 — 상세검색까지 모두 비우고(지역 전국·용도 전체, 요약 건수와 같은 범위로)
   * 그 조건 하나만 걸어 목록으로 보여 준다. 마감이 가까운 순으로
   */
  const jump = (patch: Partial<Filters>) => {
    setFilters({ ...EMPTY, usages: [], ...patch })
    setSort('endAsc')
    setPage(0)
    onView('list')
  }
  return (
    <>
      {court ? <CourtSummaryBar /> : summary && <SummaryBar summary={summary} onJump={jump} />}

      {!court && !configured && (
        <p className="mt-3 rounded-lg border border-neutral-200 px-3 py-2 text-xs text-neutral-500 dark:border-neutral-700">
          DATA_GO_KR_SERVICE_KEY 가 없어 새 물건을 수집하지 않고 있어요. 지금 보이는 건 이전에 모은 것입니다.
        </p>
      )}

      <SearchPanel
        label="물건 검색"
        region={<RegionMultiPicker regions={regions} value={filters.areas} onChange={(areas) => update({ areas })} />}
        second={<PriceRangePicker min={filters.minPrice} max={filters.maxPrice} onChange={(range) => update(range)} />}
        query={filters.q}
        onQuery={(q) => update({ q })}
        placeholder="주소·물건관리번호"
        detailCount={detailCount(filters)}
        detailOpen={showDetail}
        onDetailToggle={() => setShowDetail((v) => !v)}
        onReset={() => (setFilters(withDefaultAreas()), setPage(0))}
        detail={<DetailFilters filters={filters} update={update} orgs={orgs} court={court} />}
      />

      {/* 결과 머리 */}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-neutral-500 dark:text-neutral-400">
          총 <span className="font-semibold text-neutral-900 dark:text-neutral-100">{total.toLocaleString()}</span>건
          {totalPages > 0 && (
            <span className="ml-2">
              {page + 1} / {totalPages.toLocaleString()} 페이지
            </span>
          )}
        </p>
        <div className="flex items-center gap-2">
          <select className={`${fieldClass} h-9`} value={sort} onChange={(e) => (setSort(e.target.value as OnbidSort), setPage(0))} aria-label="정렬">
            {SORTS.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
          <div className="flex rounded-lg border border-neutral-200 p-0.5 dark:border-neutral-700" role="group" aria-label="보기 방식">
            <ViewButton active={view === 'card'} label="카드로 보기" onClick={() => onView('card')}>
              <path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z" />
            </ViewButton>
            <ViewButton active={view === 'list'} label="목록으로 보기" onClick={() => onView('list')}>
              <path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01" />
            </ViewButton>
            <ViewButton active={false} label="지도로 보기" onClick={() => onView('map')}>
              <path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14" />
            </ViewButton>
          </div>
        </div>
      </div>

      {court ? (
        <CourtNotice />
      ) : (
        <div className="mt-3">
          {error != null && <ApiProblem error={error} />}
          {loading && items.length === 0 && <p className="py-10 text-center text-sm text-neutral-400">불러오는 중…</p>}
          <div className={loading && items.length > 0 ? 'opacity-60 transition-opacity' : 'transition-opacity'}>
            {view === 'card' ? (
              <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {items.map((i) => (
                  <ItemCard key={i.onbidCltrno} item={i} />
                ))}
              </ul>
            ) : (
              <ItemTable items={items} />
            )}
          </div>
          {!loading && !error && items.length === 0 && (
            <p className="py-14 text-center text-sm text-neutral-400">조건에 맞는 물건이 없어요.</p>
          )}
        </div>
      )}

      {totalPages > 1 && <Pagination page={page} totalPages={totalPages} onChange={(p) => (setPage(p), window.scrollTo(0, 0))} />}
    </>
  )
}

/** 오늘 마감 · TOP 10. 칸 가르기는 divide 로 — TOP 10 목록이 칸 밖으로 열리도록 overflow-hidden 을 쓰지 않는다 */
function SummaryBar({ summary, onJump }: { summary: OnbidSummary; onJump: (patch: Partial<Filters>) => void }) {
  return (
    <div className="mt-4 grid divide-y divide-neutral-200 rounded-xl border border-neutral-200 bg-white text-sm sm:grid-cols-2 sm:divide-x sm:divide-y-0 dark:divide-neutral-800 dark:border-neutral-800 dark:bg-neutral-900">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 px-4 py-3">
        <span className="rounded-full bg-orange-600 px-2 py-0.5 text-xs font-semibold text-white">오늘</span>
        {/* 오늘 마감 — 이미 시간이 지난 오늘 마감분도 요약에 들어 있으므로 '마감 지난 것도'를 켜고 오늘 하루만 */}
        <SummaryJump label="오늘 마감하는 물건" onClick={() => onJump({ endWithin: '0', onlyOpen: false })}>
          <span className="text-neutral-500 dark:text-neutral-400">{formatYmd(summary.today)} 마감</span>
          <span className="text-lg font-bold">{summary.closingToday.toLocaleString()}건</span>
        </SummaryJump>
        <span className="text-neutral-500 dark:text-neutral-400">처분기관 {summary.orgsClosingToday.toLocaleString()}곳</span>
        <span className="hidden text-neutral-300 lg:inline dark:text-neutral-600" aria-hidden>
          |
        </span>
        <SummaryJump label="입찰 중인 물건" onClick={() => onJump({ onlyOpen: true })}>
          <span className="text-neutral-500 dark:text-neutral-400">입찰 중</span>
          <span className="font-semibold">{summary.openCount.toLocaleString()}건</span>
        </SummaryJump>
      </div>
      <TopTenCell
        load={fetchPopularAuctions}
        toRows={(d) => ({
          range: popularRange(d),
          rows: d.items.map((i) => ({
            key: String(i.onbidCltrno),
            rank: i.rank,
            title: i.cltrNm,
            sub: [i.usgMclsNm, scoreDetail(i)].filter(Boolean).join(' · '),
            href: `/auction/${i.onbidCltrno}`,
            change: d.prevTo ? i.change : undefined,
          })),
        })}
        empty="이 기간에 본 사람·관심 담은 사람이 없어요"
      />
    </div>
  )
}

function ItemCard({ item: i }: { item: OnbidItem }) {
  const id = String(i.onbidCltrno)
  const dday = dDay(i.bidEndDt)
  return (
    <li className="flex flex-col rounded-xl border border-neutral-200 bg-white p-4 transition-colors hover:border-neutral-400 dark:border-neutral-800 dark:bg-neutral-800/40 dark:hover:border-neutral-600">
      <div className="flex items-center gap-1.5 text-xs">
        <span className="rounded-md bg-neutral-100 px-2 py-0.5 font-medium text-neutral-700 dark:bg-neutral-700/60 dark:text-neutral-200">
          {i.usgSclsNm ?? i.usgMclsNm ?? '용도 미상'}
        </span>
        <UsbdBadge count={i.usbdNft} />
        <CautionBadges cautions={i.cautions} />
        <span className="ml-auto text-neutral-500 dark:text-neutral-400">{dday}</span>
      </div>

      <p className="mt-3 truncate text-xs text-neutral-500 dark:text-neutral-400" title={i.orgNm ?? undefined}>
        {i.orgNm ?? '처분기관 미상'} · {i.prptDivNm}
        {i.dspsMthodNm === '임대' && ' · 임대'}
      </p>
      <Link to={`/auction/${id}`} target="_blank" rel="noopener" className="mt-0.5 text-sm font-semibold text-neutral-900 hover:underline dark:text-neutral-50">
        {i.cltrMngNo ?? id}
      </Link>
      <p className="mt-1 line-clamp-2 min-h-10 text-sm text-neutral-600 dark:text-neutral-300">{i.cltrNm}</p>

      {/* 세 줄 높이로 고정 — 토지(두 줄)와 건물(세 줄) 카드의 아래 구분선이 같은 높이에 온다 */}
      <dl className="mt-3 grid min-h-14 grid-cols-[auto_1fr] content-start gap-x-3 gap-y-1 text-xs">
        {isBuilding(i) ? (
          <>
            <dt className="text-neutral-400">연식</dt>
            <dd className={i.useAprDay ? 'text-neutral-700 dark:text-neutral-200' : 'text-neutral-400'} title={ageTitle(i)}>
              {formatAge(i.useAprDay) ?? '확인 전'}
            </dd>
            {i.bldSqms != null && (
              <>
                <dt className="text-neutral-400">건물면적</dt>
                <dd className="text-neutral-700 dark:text-neutral-200">{formatArea(i.bldSqms)}</dd>
              </>
            )}
          </>
        ) : (
          i.landSqms != null && (
            <>
              <dt className="text-neutral-400">토지면적</dt>
              <dd className="text-neutral-700 dark:text-neutral-200">{formatArea(i.landSqms)}</dd>
            </>
          )
        )}
        <dt className="text-neutral-400">입찰</dt>
        <dd className="text-neutral-700 dark:text-neutral-200">
          {formatShort(i.bidBgngDt)} ~ {formatShort(i.bidEndDt)}
        </dd>
      </dl>

      <div className="mt-3 flex items-end justify-between border-t border-neutral-100 pt-3 dark:border-neutral-700/60">
        <div>
          <p className="text-xs text-neutral-400">
            감정가 <span className="line-through">{formatWon(i.apslEvlAmt)}</span>
          </p>
          <p className="mt-0.5 text-lg font-bold">
            {i.lowstBidPrc == null ? '비공개' : formatWon(i.lowstBidPrc)}
          </p>
        </div>
        <RatioBadge ratio={i.lowstRatio} />
      </div>

      <div className="mt-3 flex gap-2">
        <FavoriteButton type="AUCTION" id={id} />
        <Link
          to={`/auction/${id}`}
          target="_blank"
          rel="noopener"
          className="btn-accent flex h-10 flex-1 items-center justify-center rounded-lg text-sm font-semibold"
        >
          상세 보기
        </Link>
      </div>
    </li>
  )
}

function ItemTable({ items }: { items: OnbidItem[] }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-neutral-200 dark:border-neutral-800">
      <table className="w-full min-w-[760px] text-sm">
        <thead className="bg-neutral-50 text-xs text-neutral-500 dark:bg-neutral-800/60 dark:text-neutral-400">
          <tr>
            <th className="px-3 py-2 text-left font-semibold">용도</th>
            <th className="px-3 py-2 text-left font-semibold">물건</th>
            <th className="px-3 py-2 text-left font-semibold">연식·면적</th>
            <th className="px-3 py-2 text-right font-semibold">감정가</th>
            <th className="px-3 py-2 text-right font-semibold">최저가</th>
            <th className="px-3 py-2 text-left font-semibold">마감</th>
            <th className="px-3 py-2" />
          </tr>
        </thead>
        <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
          {items.map((i) => {
            const id = String(i.onbidCltrno)
            return (
              <tr key={id} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/40">
                <td className="px-3 py-3 align-top">
                  <p className="mb-1.5 whitespace-nowrap">{i.usgSclsNm ?? i.usgMclsNm}</p>
                  <span className="inline-flex items-center gap-1.5">
                    <UsbdBadge count={i.usbdNft} />
                    <CautionBadges cautions={i.cautions} />
                  </span>
                </td>
                <td className="w-full min-w-60 px-3 py-3 align-top break-keep">
                  <Link to={`/auction/${id}`} target="_blank" rel="noopener" className="font-medium hover:underline">
                    {i.cltrNm}
                  </Link>
                  <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
                    {i.cltrMngNo} · {i.orgNm ?? '처분기관 미상'}
                  </p>
                </td>
                <td className="px-3 py-3 align-top whitespace-nowrap text-neutral-600 dark:text-neutral-300">
                  {isBuilding(i) ? (
                    <>
                      <p className={i.useAprDay ? undefined : 'text-neutral-400'} title={ageTitle(i)}>
                        {formatAge(i.useAprDay) ?? '확인 전'}
                      </p>
                      {i.bldSqms != null && (
                        <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">건물 {formatArea(i.bldSqms)}</p>
                      )}
                    </>
                  ) : (
                    i.landSqms != null && (
                      <p className="text-xs text-neutral-500 dark:text-neutral-400">토지 {formatArea(i.landSqms)}</p>
                    )
                  )}
                </td>
                <td className="px-3 py-3 text-right align-top whitespace-nowrap text-neutral-400 line-through">
                  {formatWon(i.apslEvlAmt)}
                </td>
                <td className="px-3 py-3 text-right align-top whitespace-nowrap">
                  <p className="font-semibold">{i.lowstBidPrc == null ? '비공개' : formatWon(i.lowstBidPrc)}</p>
                  {i.lowstRatio != null && <p className={`text-xs ${ratioTone(i.lowstRatio)}`}>{i.lowstRatio}%</p>}
                </td>
                <td className="px-3 py-3 align-top whitespace-nowrap text-neutral-600 dark:text-neutral-300">
                  <p>{formatShort(i.bidEndDt)}</p>
                  <p className="text-xs text-neutral-400">{dDay(i.bidEndDt)}</p>
                </td>
                <td className="px-3 py-3 align-top">
                  <FavoriteButton type="AUCTION" id={id} small />
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

function RatioBadge({ ratio }: { ratio: number | null }) {
  if (ratio == null) return null
  // 최저입찰가 ÷ 감정가. 70% 이하면 강조, 100% 넘으면 감정가보다 비싸게 시작하는 물건
  return (
    <span className="flex flex-col items-end gap-1" title="최저입찰가 ÷ 감정가">
      <span className="text-xs text-neutral-400">감정가 대비</span>
      <span
        className={[
          'rounded-md px-2 py-1 text-sm leading-none font-bold',
          ratio <= 70
            ? 'bg-orange-600 text-white dark:bg-orange-500'
            : 'bg-neutral-100 text-neutral-700 dark:bg-neutral-700 dark:text-neutral-200',
        ].join(' ')}
      >
        {ratio}%
      </span>
    </span>
  )
}

function Pagination({ page, totalPages, onChange }: { page: number; totalPages: number; onChange: (p: number) => void }) {
  // 지금 페이지 주변 5개 + 처음·끝
  const pages = new Set<number>([0, totalPages - 1])
  for (let p = Math.max(0, page - 2); p <= Math.min(totalPages - 1, page + 2); p++) pages.add(p)
  const sorted = [...pages].sort((a, b) => a - b)
  const btn =
    'h-9 min-w-9 cursor-pointer rounded-lg px-2 text-sm disabled:cursor-default disabled:opacity-30'
  return (
    <nav aria-label="페이지" className="mt-6 flex flex-wrap items-center justify-center gap-1">
      <button className={`${btn} text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800`} disabled={page === 0} onClick={() => onChange(page - 1)}>
        이전
      </button>
      {sorted.map((p, idx) => (
        <span key={p} className="flex items-center gap-1">
          {idx > 0 && p - sorted[idx - 1] > 1 && <span className="px-1 text-neutral-400">…</span>}
          <button
            className={[
              btn,
              p === page
                ? 'btn-accent font-semibold'
                : 'text-neutral-600 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800',
            ].join(' ')}
            aria-current={p === page ? 'page' : undefined}
            onClick={() => onChange(p)}
          >
            {p + 1}
          </button>
        </span>
      ))}
      <button className={`${btn} text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800`} disabled={page >= totalPages - 1} onClick={() => onChange(page + 1)}>
        다음
      </button>
    </nav>
  )
}

function ageTitle(i: OnbidItem): string | undefined {
  return i.useAprDay ? `사용승인일 ${i.useAprDay.slice(0, 4)}.${i.useAprDay.slice(4, 6)}.${i.useAprDay.slice(6, 8)}` : '건축물대장 조회 전'
}

function formatYmd(v: string): string {
  return `${Number(v.slice(4, 6))}월 ${Number(v.slice(6, 8))}일`
}
