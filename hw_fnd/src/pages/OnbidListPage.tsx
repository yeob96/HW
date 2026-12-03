import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  type AlertSubscription,
  type OnbidItem,
  type SubscriptionInput,
  fetchSubscriptions,
  saveSubscription,
  setSubscriptionEnabled,
  type OnbidOrg,
  type OnbidSearch,
  type OnbidSort,
  type OnbidSummary,
  fetchOnbidItems,
  fetchOnbidOrgs,
  fetchOnbidRegions,
  fetchOnbidSummary,
} from '../api/client'
import { ApiProblem } from '../components/ApiProblem'
import { CautionBadges, LevelHint } from '../components/CautionBadges'
import { OnbidMap } from '../components/OnbidMap'
import { PriceRangePicker } from '../components/PriceRangePicker'
import { StepRangePicker } from '../components/StepRangePicker'
import { priceLabel } from '../utils/priceSteps'
import { RegionMultiPicker, fieldClass } from '../components/RegionMultiPicker'
import { useAuthStore, useCurrentUser } from '../store/authStore'
import { AUTH_REQUIRED_MESSAGE, useUiStore } from '../store/uiStore'
import { formatWon } from '../utils/format'

const PAGE_SIZE = 24

/** 상세검색 — 용도 소분류 (입찰 중인 물건이 많은 것 위주) */
const USAGES = [
  '아파트',
  '다세대주택',
  '연립주택',
  '단독주택',
  '다가구주택',
  '도시형생활주택',
  '오피스텔',
  '근린생활시설',
  '업무시설',
  '판매시설',
  '숙박시설',
  '공장시설',
  '창고시설',
  '대지',
  '전',
  '답',
  '임야',
  '잡종지',
]

const SORTS: Array<{ value: OnbidSort; label: string }> = [
  { value: 'endAsc', label: '마감 임박순' },
  { value: 'ratioAsc', label: '감정가 대비 싼 순' },
  { value: 'priceAsc', label: '최저가 낮은 순' },
  { value: 'priceDesc', label: '최저가 높은 순' },
  { value: 'usbdDesc', label: '유찰 많은 순' },
  { value: 'newest', label: '새로 들어온 순' },
]

interface Filters {
  areas: string[]
  orgNm: string
  maxPrice: string
  q: string
  // 상세검색
  usages: string[]
  minPrice: string
  maxRatio: string
  /** 유찰 횟수 범위 — '' 는 제한 없음. 최대 '0' 이면 신건만 */
  minUsbd: string
  maxUsbd: string
  endWithin: string
  dspsMthodCd: string
  pbctStatCd: string
  prptDivCd: string
  onlyOpen: boolean
  excludeCaution: boolean
  excludeWarning: boolean
  /** 건물 연식 범위 (년) — '' 는 제한 없음 */
  minAge: string
  maxAge: string
}

/** 처음 열었을 때·초기화했을 때 골라 두는 용도 — 사람이 사는 집 위주 */
const DEFAULT_USAGES = ['아파트', '다세대주택', '연립주택', '단독주택', '다가구주택', '오피스텔']

const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((v) => b.includes(v))

const EMPTY: Filters = {
  areas: [],
  orgNm: '',
  maxPrice: '',
  q: '',
  usages: DEFAULT_USAGES,
  minPrice: '',
  maxRatio: '',
  minUsbd: '',
  maxUsbd: '',
  endWithin: '',
  dspsMthodCd: '',
  pbctStatCd: '',
  prptDivCd: '',
  onlyOpen: true,
  excludeCaution: false,
  excludeWarning: false,
  minAge: '',
  maxAge: '',
}

/** 상세검색에 값이 몇 개 들어 있는지 — 접혀 있어도 알 수 있게 */
function detailCount(f: Filters): number {
  return [
    !sameSet(f.usages, DEFAULT_USAGES),
    f.orgNm,
    f.maxRatio,
    f.minUsbd || f.maxUsbd,
    f.endWithin,
    f.dspsMthodCd,
    f.pbctStatCd,
    f.prptDivCd,
    !f.onlyOpen,
    f.excludeCaution,
    f.excludeWarning,
    f.minAge || f.maxAge,
  ].filter(Boolean).length
}

function toSearch(f: Filters, sort: OnbidSort, page: number): OnbidSearch {
  const endTo = f.endWithin ? isoDate(addDays(new Date(), Number(f.endWithin))) : undefined
  return {
    areas: f.areas.join(',') || undefined,
    orgNm: f.orgNm || undefined,
    maxPrice: f.maxPrice ? Number(f.maxPrice) : undefined,
    minPrice: f.minPrice ? Number(f.minPrice) : undefined,
    q: f.q.trim() || undefined,
    usgSclsNm: f.usages.join(',') || undefined,
    maxRatio: f.maxRatio ? Number(f.maxRatio) : undefined,
    minUsbdNft: f.minUsbd ? Number(f.minUsbd) : undefined,
    maxUsbdNft: f.maxUsbd ? Number(f.maxUsbd) : undefined,
    endTo,
    dspsMthodCd: f.dspsMthodCd || undefined,
    pbctStatCd: f.pbctStatCd || undefined,
    prptDivCd: f.prptDivCd || undefined,
    onlyOpen: f.onlyOpen,
    excludeCaution: f.excludeCaution || undefined,
    excludeWarning: f.excludeWarning || undefined,
    // 연식을 고르면 서버가 연식을 아는 건물만 준다 — 용도를 따로 고르지 않아도 토지는 빠진다
    minAge: f.minAge ? Number(f.minAge) : undefined,
    maxAge: f.maxAge ? Number(f.maxAge) : undefined,
    sort,
    page,
    size: PAGE_SIZE,
  }
}

/**
 * 공매·경매 목록. 공매는 온비드에서 수집한 실제 물건, 경매(법원)는 공개 API 가 없어 아직 없다 —
 * 경매 탭은 공매와 같은 화면(검색줄·상세검색·카드/목록/지도)을 데이터 없이 보여 준다 (OnbidList kind="court").
 * 검색 조건은 탭마다 따로 기억한다
 */
export function OnbidListPage() {
  const [params, setParams] = useSearchParams()
  const kind = params.get('kind') === 'court' ? 'court' : 'onbid'
  const [filters, setFilters] = useState<Filters>(EMPTY)
  const [courtFilters, setCourtFilters] = useState<Filters>(EMPTY)

  return (
    <div className="min-h-[calc(100vh-57px)] bg-white text-neutral-900 dark:bg-neutral-900 dark:text-neutral-100">
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div role="tablist" aria-label="물건 종류" className="flex gap-6 border-b border-neutral-200 dark:border-neutral-800">
            {(
              [
                ['onbid', '공매'],
                ['court', '경매'],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                role="tab"
                aria-selected={kind === value}
                onClick={() => setParams(value === 'onbid' ? {} : { kind: value })}
                className={[
                  '-mb-px cursor-pointer border-b-2 px-1 pb-2 text-lg font-bold transition-colors',
                  kind === value
                    ? 'border-orange-600 text-neutral-900 dark:border-orange-400 dark:text-neutral-50'
                    : 'border-transparent text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200',
                ].join(' ')}
              >
                {label}
              </button>
            ))}
          </div>
          {kind === 'onbid' && <AlertBell filters={filters} />}
        </div>

        {kind === 'onbid' ? (
          <OnbidList kind="onbid" filters={filters} setFilters={setFilters} />
        ) : (
          <OnbidList key="court" kind="court" filters={courtFilters} setFilters={setCourtFilters} />
        )}
      </div>
    </div>
  )
}

/**
 * 새 물건 알림 — 켜진 관심조건이 있으면 꽉 찬 종(누르면 모두 끔), 없으면 빈 종(누르면 켬).
 * 켤 때 꺼 둔 조건이 있으면 다시 켜고, 하나도 없으면 지금 검색 조건으로 하나 만든다. 조건 수정은 알림 화면에서.
 */
function AlertBell({ filters }: { filters: Filters }) {
  const user = useCurrentUser()
  const openAuthModal = useUiStore((s) => s.openAuthModal)
  const [subs, setSubs] = useState<AlertSubscription[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  useEffect(() => {
    if (!user) return
    let alive = true
    fetchSubscriptions()
      .then((list) => alive && setSubs(list))
      .catch(() => alive && setSubs([]))
    return () => {
      alive = false
    }
  }, [user])

  useEffect(() => {
    if (!message) return
    const t = setTimeout(() => setMessage(null), 4000)
    return () => clearTimeout(t)
  }, [message])

  const on = !!user && (subs ?? []).some((s) => s.enabled)
  const label = on ? '알림 끄기' : '새 물건 알림 받기'

  const click = async () => {
    if (!user) {
      openAuthModal(AUTH_REQUIRED_MESSAGE)
      return
    }
    if (busy || subs === null) return
    setBusy(true)
    try {
      if (on) {
        await Promise.all(subs.filter((s) => s.enabled).map((s) => setSubscriptionEnabled(s.id, false)))
        setMessage('새 물건 알림을 껐어요')
      } else if (subs.length > 0) {
        await Promise.all(subs.map((s) => setSubscriptionEnabled(s.id, true)))
        setMessage(`관심조건 ${subs.length}개로 새 물건 알림을 다시 받아요`)
      } else {
        await saveSubscription(subscriptionFrom(filters))
        setMessage('지금 검색 조건으로 새 물건 알림을 받아요')
      }
      setSubs(await fetchSubscriptions())
    } catch (e) {
      setMessage(e instanceof Error ? e.message : '알림 설정을 바꾸지 못했어요')
    } finally {
      setBusy(false)
    }
  }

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
        onClick={click}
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

/** 목록의 검색 조건 → 관심조건. 관심조건은 시도·시군구를 하나만 받으므로 지역이 한 곳일 때만 넣는다 */
function subscriptionFrom(f: Filters): SubscriptionInput {
  const single = f.areas.length === 1 ? f.areas[0].split('>') : []
  const where = single.length > 0 ? single.join(' ') : '전국'
  const price = f.minPrice || f.maxPrice ? `가격 ${priceLabel(f.minPrice, f.maxPrice)}` : ''
  return {
    name: `공매 목록 — ${[where, price].filter(Boolean).join(', ')}`,
    sdNm: single[0] ?? null,
    sggNm: single[1] ?? null,
    usgMclsIds: null,
    prptDivCds: f.prptDivCd || null,
    minPrice: f.minPrice ? Number(f.minPrice) : null,
    maxPrice: f.maxPrice ? Number(f.maxPrice) : null,
    maxLowstRatio: f.maxRatio ? Number(f.maxRatio) : null,
    // 관심조건은 유찰 하한만 받는다
    minUsbdNft: f.minUsbd ? Number(f.minUsbd) : null,
  }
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

/** 경매 요약 자리 — 공매의 오늘 마감·최근 낙찰과 같은 모양, 값은 데이터를 이으면 채운다 */
function CourtSummaryBar() {
  // TODO(경매 데이터): 오늘 마감 매각기일 건수·법원 수·진행 중 건수, 최근 매각 결과와 평균 매각가율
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
          최근 매각
        </span>
        <span className="text-neutral-400">경매 데이터를 연결하면 보여요</span>
      </div>
    </div>
  )
}

/** 카드 · 목록 · 지도 보기 */
type View = 'card' | 'list' | 'map'

/**
 * 물건 목록 화면 — 요약·검색줄·상세검색·결과(카드/목록/지도).
 * kind="court"(법원 경매)는 같은 화면을 데이터 없이 띄운다: 지역 목록만 받고(고르기용), 검색·요약·처분기관은 부르지 않는다.
 * TODO(경매 데이터): 경매 API(또는 수집)를 이으면 court 일 때도 toSearch → 경매 검색을 부르고, 결과를 ItemCard/ItemTable/지도에 넣는다.
 * 그때 상세검색의 공매 전용 칸(재산 종류·처분 방식)과 정렬은 경매에 맞게 바꾼다
 */
function OnbidList({
  kind,
  filters,
  setFilters,
}: {
  kind: 'onbid' | 'court'
  filters: Filters
  setFilters: React.Dispatch<React.SetStateAction<Filters>>
}) {
  const court = kind === 'court'
  const user = useCurrentUser()
  const toggleLikeAuction = useAuthStore((s) => s.toggleLikeAuction)
  const openAuthModal = useUiStore((s) => s.openAuthModal)

  const [regions, setRegions] = useState<Record<string, string[]>>({})
  const [orgs, setOrgs] = useState<OnbidOrg[]>([])
  const [summary, setSummary] = useState<OnbidSummary | null>(null)

  const [showDetail, setShowDetail] = useState(false)
  const [sort, setSort] = useState<OnbidSort>('endAsc')
  const [page, setPage] = useState(0)
  const [view, setView] = useState<View>(() => {
    try {
      const saved = localStorage.getItem('hw-auction-view')
      return saved === 'list' || saved === 'map' ? saved : 'card'
    } catch {
      return 'card'
    }
  })

  const [items, setItems] = useState<OnbidItem[]>([])
  const [total, setTotal] = useState(0)
  const [totalPages, setTotalPages] = useState(0)
  const [configured, setConfigured] = useState(true)
  const [error, setError] = useState<unknown>(null)
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    // 지역(시도·시군구) 목록은 경매도 같이 쓴다 — 고르기용
    fetchOnbidRegions().then(setRegions).catch(() => setRegions({}))
    if (court) return // TODO(경매 데이터): 법원 목록·경매 요약
    fetchOnbidOrgs().then(setOrgs).catch(() => setOrgs([]))
    fetchOnbidSummary().then(setSummary).catch(() => setSummary(null))
  }, [court])

  const search = useMemo(() => toSearch(filters, sort, page), [filters, sort, page])

  useEffect(() => {
    if (court) return // TODO(경매 데이터): 경매 검색 — 지금은 조건만 고르고 부르지 않는다
    const controller = new AbortController()
    setLoading(true)
    setError(null)
    // 검색어를 칠 때마다 부르지 않도록 잠깐 기다린다
    const timer = setTimeout(() => {
      fetchOnbidItems(search, controller.signal)
        .then((res) => {
          setItems(res.items)
          setTotal(res.total)
          setTotalPages(res.totalPages)
          setConfigured(res.collectorConfigured)
        })
        .catch((err) => !controller.signal.aborted && setError(err))
        .finally(() => !controller.signal.aborted && setLoading(false))
    }, 250)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [search, court])

  const update = (patch: Partial<Filters>) => {
    setFilters((f) => ({ ...f, ...patch }))
    setPage(0)
  }
  const changeView = (v: View) => {
    setView(v)
    try {
      localStorage.setItem('hw-auction-view', v)
    } catch {
      // 저장이 막혀 있어도 화면은 그대로 바뀐다
    }
  }
  const like = (id: string) => (user ? toggleLikeAuction(id) : openAuthModal(AUTH_REQUIRED_MESSAGE))
  const detailOn = detailCount(filters)

  return (
    <>
      {court ? <CourtSummaryBar /> : summary && <SummaryBar summary={summary} />}

      {!court && !configured && (
        <p className="mt-3 rounded-lg border border-neutral-200 px-3 py-2 text-xs text-neutral-500 dark:border-neutral-700">
          DATA_GO_KR_SERVICE_KEY 가 없어 새 물건을 수집하지 않고 있어요. 지금 보이는 건 이전에 모은 것입니다.
        </p>
      )}

      {/* 검색 — 꼭 필요한 것만, 나머지는 상세검색 */}
      <section aria-label="물건 검색" className="mt-4 rounded-xl border border-neutral-200 bg-neutral-50 p-3 dark:border-neutral-800 dark:bg-neutral-800/40">
        {/* 처분기관은 상세검색으로, 상세검색·초기화는 아이콘 버튼으로 — 빠진 폭만큼 검색어 칸을 넓힌다 */}
        <div className="grid grid-cols-[minmax(0,1fr)] gap-2 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,3.4fr)_auto]">
          <RegionMultiPicker regions={regions} value={filters.areas} onChange={(areas) => update({ areas })} />
          <PriceRangePicker min={filters.minPrice} max={filters.maxPrice} onChange={(range) => update(range)} />
          <div className="relative">
            <input
              className={`${fieldClass} w-full pl-9`}
              placeholder="주소·물건관리번호"
              value={filters.q}
              onChange={(e) => update({ q: e.target.value })}
              aria-label="검색어"
            />
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="absolute top-1/2 left-3 -translate-y-1/2 text-neutral-400" aria-hidden>
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setShowDetail((v) => !v)}
              aria-expanded={showDetail}
              aria-label={detailOn > 0 ? `상세검색 (${detailOn}개 적용됨)` : '상세검색'}
              title="상세검색"
              className={[
                fieldClass,
                'relative flex w-10 cursor-pointer items-center justify-center px-0',
                showDetail || detailOn > 0
                  ? 'border-orange-500 text-orange-600 dark:border-orange-400 dark:text-orange-400'
                  : 'text-neutral-500 dark:text-neutral-400',
              ].join(' ')}
            >
              {/* 조절 슬라이더 아이콘 */}
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
                <path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1" />
                <circle cx="15" cy="6" r="2" />
                <circle cx="9" cy="12" r="2" />
                <circle cx="17" cy="18" r="2" />
              </svg>
              {detailOn > 0 && (
                <span className="absolute -top-1.5 -right-1.5 min-w-4 rounded-full bg-orange-600 px-1 text-center text-[10px] leading-4 font-semibold text-white">
                  {detailOn}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => (setFilters(EMPTY), setPage(0))}
              aria-label="검색 조건 초기화"
              title="초기화"
              className={`${fieldClass} flex w-10 cursor-pointer items-center justify-center px-0 text-neutral-500 dark:text-neutral-400`}
            >
              {/* 되돌리기(반시계) 아이콘 */}
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
                <path d="M3 3v5h5" />
              </svg>
            </button>
          </div>
        </div>

        {showDetail && <DetailFilters filters={filters} update={update} orgs={orgs} court={court} />}
      </section>

      {/* 결과 머리 */}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-neutral-500 dark:text-neutral-400">
          총 <span className="font-semibold text-neutral-900 dark:text-neutral-100">{total.toLocaleString()}</span>건
          {totalPages > 0 && view !== 'map' && (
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
            <ViewButton active={view === 'card'} label="카드로 보기" onClick={() => changeView('card')}>
              <path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z" />
            </ViewButton>
            <ViewButton active={view === 'list'} label="목록으로 보기" onClick={() => changeView('list')}>
              <path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01" />
            </ViewButton>
            <ViewButton active={view === 'map'} label="지도로 보기" onClick={() => changeView('map')}>
              <path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14" />
            </ViewButton>
          </div>
        </div>
      </div>

      {view === 'map' ? (
        <div className="mt-3">
          {/* 지도에서 시도·시군구를 누르면 고른 지역을 풀고 지도에 보이는 범위로 */}
          <OnbidMap
            search={search}
            onClearAreas={() => update({ areas: [] })}
            likedIds={user?.likedAuctionIds}
            onLike={like}
            noData={court ? '법원 경매 물건은 아직 준비 중이에요' : undefined}
          />
        </div>
      ) : court ? (
        <CourtNotice />
      ) : (
        <div className="mt-3">
          {error != null && <ApiProblem error={error} />}
          {loading && items.length === 0 && <p className="py-10 text-center text-sm text-neutral-400">불러오는 중…</p>}
          <div className={loading && items.length > 0 ? 'opacity-60 transition-opacity' : 'transition-opacity'}>
            {view === 'card' ? (
              <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {items.map((i) => (
                  <ItemCard key={i.onbidCltrno} item={i} liked={!!user?.likedAuctionIds.includes(String(i.onbidCltrno))} onLike={like} />
                ))}
              </ul>
            ) : (
              <ItemTable items={items} likedIds={user?.likedAuctionIds ?? []} onLike={like} />
            )}
          </div>
          {!loading && !error && items.length === 0 && (
            <p className="py-14 text-center text-sm text-neutral-400">조건에 맞는 물건이 없어요.</p>
          )}
        </div>
      )}

      {totalPages > 1 && view !== 'map' && <Pagination page={page} totalPages={totalPages} onChange={(p) => (setPage(p), window.scrollTo(0, 0))} />}
    </>
  )
}

function SummaryBar({ summary }: { summary: OnbidSummary }) {
  const diff =
    summary.avgRatioOnLatest != null && summary.avgRatio30d != null
      ? Math.round((summary.avgRatioOnLatest - summary.avgRatio30d) * 10) / 10
      : null
  return (
    <div className="mt-4 grid gap-px overflow-hidden rounded-xl border border-neutral-200 bg-neutral-200 text-sm sm:grid-cols-2 dark:border-neutral-800 dark:bg-neutral-800">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 bg-white px-4 py-3 dark:bg-neutral-900">
        <span className="rounded-full bg-orange-600 px-2 py-0.5 text-xs font-semibold text-white">오늘</span>
        <span className="text-neutral-500 dark:text-neutral-400">{formatYmd(summary.today)} 마감</span>
        <span className="text-lg font-bold">{summary.closingToday.toLocaleString()}건</span>
        <span className="text-neutral-500 dark:text-neutral-400">처분기관 {summary.orgsClosingToday.toLocaleString()}곳</span>
        <span className="ml-auto text-neutral-500 dark:text-neutral-400">입찰 중 {summary.openCount.toLocaleString()}건</span>
      </div>
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 bg-white px-4 py-3 dark:bg-neutral-900">
        <span className="rounded-full border border-neutral-300 px-2 py-0.5 text-xs font-semibold text-neutral-600 dark:border-neutral-600 dark:text-neutral-300">
          최근 낙찰
        </span>
        {summary.latestSoldDate ? (
          <>
            <span className="text-neutral-500 dark:text-neutral-400">{formatYmd(summary.latestSoldDate)}</span>
            <span className="text-lg font-bold">{summary.soldOnLatest.toLocaleString()}건</span>
            {summary.avgRatioOnLatest != null && (
              <span className="text-neutral-500 dark:text-neutral-400">
                평균 낙찰가율 <span className="font-semibold text-orange-600 dark:text-orange-400">{summary.avgRatioOnLatest}%</span>
                {diff != null && diff !== 0 && (
                  <span className="ml-1 text-xs">
                    (30일 평균보다 {diff > 0 ? '+' : ''}
                    {diff}%p)
                  </span>
                )}
              </span>
            )}
          </>
        ) : (
          <span className="text-neutral-400">아직 수집한 낙찰 결과가 없어요</span>
        )}
      </div>
    </div>
  )
}

function DetailFilters({
  filters,
  update,
  orgs,
  court,
}: {
  filters: Filters
  update: (patch: Partial<Filters>) => void
  orgs: OnbidOrg[]
  /** 법원 경매 — 처분기관 대신 법원 (목록은 데이터를 이으면) */
  court?: boolean
}) {
  const toggleUsage = (u: string) =>
    update({ usages: filters.usages.includes(u) ? filters.usages.filter((x) => x !== u) : [...filters.usages, u] })
  return (
    <div className="mt-3 border-t border-neutral-200 pt-3 dark:border-neutral-700">
      <p className="mb-2 text-xs font-semibold text-neutral-500 dark:text-neutral-400">용도</p>
      <div className="flex flex-wrap gap-1.5">
        <Chip active={filters.usages.length === 0} onClick={() => update({ usages: [] })}>
          전체
        </Chip>
        {USAGES.map((u) => (
          <Chip key={u} active={filters.usages.includes(u)} onClick={() => toggleUsage(u)}>
            {u}
          </Chip>
        ))}
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        <div className="col-span-2 sm:col-span-3 lg:col-span-2">
          <LabeledSelect label={court ? '법원' : '처분기관'} value={filters.orgNm} onChange={(v) => update({ orgNm: v })}>
            <option value="">{court ? '전체' : '전체 (법원 경매의 법원에 해당)'}</option>
            {orgs.map((o) => (
              <option key={o.orgNm} value={o.orgNm}>
                {o.orgNm} ({o.count.toLocaleString()})
              </option>
            ))}
          </LabeledSelect>
        </div>
        <LabeledSelect label="감정가 대비" value={filters.maxRatio} onChange={(v) => update({ maxRatio: v })}>
          <option value="">전체</option>
          <option value="90">90% 이하</option>
          <option value="70">70% 이하</option>
          <option value="50">50% 이하</option>
          <option value="30">30% 이하</option>
        </LabeledSelect>
        <LabeledRange label="건물 연식">
          <AgeRangePicker min={filters.minAge} max={filters.maxAge} onChange={(minAge, maxAge) => update({ minAge, maxAge })} />
        </LabeledRange>
        <LabeledRange label="유찰">
          <UsbdRangePicker min={filters.minUsbd} max={filters.maxUsbd} onChange={(minUsbd, maxUsbd) => update({ minUsbd, maxUsbd })} />
        </LabeledRange>
        <LabeledSelect label="입찰 마감" value={filters.endWithin} onChange={(v) => update({ endWithin: v })}>
          <option value="">전체</option>
          <option value="0">오늘</option>
          <option value="3">3일 이내</option>
          <option value="7">7일 이내</option>
          <option value="14">14일 이내</option>
          <option value="30">30일 이내</option>
        </LabeledSelect>
        <LabeledSelect label="재산 종류" value={filters.prptDivCd} onChange={(v) => update({ prptDivCd: v })}>
          <option value="">전체</option>
          <option value="0007">압류재산</option>
          <option value="0010">국유재산</option>
          <option value="0002">공유재산</option>
          <option value="0005">기타일반재산 (신탁 등)</option>
        </LabeledSelect>
        <LabeledSelect label="처분 방식" value={filters.dspsMthodCd} onChange={(v) => update({ dspsMthodCd: v })}>
          <option value="">전체</option>
          <option value="0001">매각</option>
          <option value="0002">임대</option>
        </LabeledSelect>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
        <LabeledSelect label="진행 상태" value={filters.pbctStatCd} onChange={(v) => update({ pbctStatCd: v })} inline>
          <option value="">전체</option>
          <option value="0002">입찰진행중</option>
          <option value="0001">입찰준비중</option>
        </LabeledSelect>
        <label className="flex cursor-pointer items-center gap-1.5 text-neutral-600 dark:text-neutral-300">
          <input
            type="checkbox"
            checked={filters.onlyOpen}
            onChange={(e) => update({ onlyOpen: e.target.checked })}
            className="check"
          />
          입찰 가능한 것만
        </label>
        {/* 경고·주의를 따로 뺀다 — 회색 ? 에 마우스를 올리면 어떤 물건이 해당하는지 보여 준다 */}
        <span className="flex items-center gap-1.5">
          <label className="flex cursor-pointer items-center gap-1.5 text-neutral-600 dark:text-neutral-300">
            <input
              type="checkbox"
              checked={filters.excludeWarning}
              onChange={(e) => update({ excludeWarning: e.target.checked })}
              className="check"
            />
            경고 물건 제외
          </label>
          <LevelHint level="WARNING" />
        </span>
        <span className="flex items-center gap-1.5">
          <label className="flex cursor-pointer items-center gap-1.5 text-neutral-600 dark:text-neutral-300">
            <input
              type="checkbox"
              checked={filters.excludeCaution}
              onChange={(e) => update({ excludeCaution: e.target.checked })}
              className="check"
            />
            주의 물건 제외
          </label>
          <LevelHint level="CAUTION" />
        </span>
      </div>
    </div>
  )
}

/** 상세검색 칸 — 위에 이름, 아래에 범위 버튼 (LabeledSelect 와 같은 모양) */
function LabeledRange({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <span className="text-xs font-semibold text-neutral-500 dark:text-neutral-400">{label}</span>
      {children}
    </div>
  )
}

/** 건물 연식 슬라이더 끝 칸 — "30년 넘어도 (제한 없음)" */
const AGE_LAST = 30
/** 유찰 슬라이더 끝 칸 — "10회 이상 (제한 없음)" */
const USBD_LAST = 10

/** 문자열 조건 → 슬라이더 칸 (빈 값은 empty 칸) */
const stepOf = (v: string, empty: number, last: number) => (v === '' ? empty : Math.min(last, Math.max(0, Number(v))))

/** 건물 연식 (년) — 0 ~ 30년+. 사용승인일을 모르는 건물(토지 등)은 조건을 걸면 빠진다 */
function AgeRangePicker({ min, max, onChange }: { min: string; max: string; onChange: (min: string, max: string) => void }) {
  const label = (lo: number, hi: number) => {
    if (lo === 0 && hi >= AGE_LAST) return '전체'
    if (lo === 0) return `${hi}년 이내`
    if (hi >= AGE_LAST) return `${lo}년 이상`
    return lo === hi ? `${lo}년` : `${lo}~${hi}년`
  }
  return (
    <StepRangePicker
      title="건물 연식"
      className="h-9"
      lo={stepOf(min, 0, AGE_LAST)}
      hi={stepOf(max, AGE_LAST, AGE_LAST)}
      last={AGE_LAST}
      ticks={[0, 5, 10, 15, 20, 25, 30]}
      formatTick={(i) => (i >= AGE_LAST ? '30년+' : `${i}년`)}
      rangeLabel={label}
      minText={(lo) => (lo > 0 ? `최소 ${lo}년` : '최소 없음 (신축부터)')}
      maxText={(hi) => (hi < AGE_LAST ? `최대 ${hi}년` : '최대 없음 (30년 넘어도)')}
      labelMin="최소 연식"
      labelMax="최대 연식"
      onApply={(lo, hi) => onChange(lo > 0 ? String(lo) : '', hi < AGE_LAST ? String(hi) : '')}
    />
  )
}

/** 유찰 횟수 — 0(신건) ~ 10회+ */
function UsbdRangePicker({ min, max, onChange }: { min: string; max: string; onChange: (min: string, max: string) => void }) {
  const label = (lo: number, hi: number) => {
    if (lo === 0 && hi >= USBD_LAST) return '전체'
    if (hi === 0) return '신건 (유찰 없음)'
    if (lo === 0) return `${hi}회 이하`
    if (hi >= USBD_LAST) return `${lo}회 이상`
    return lo === hi ? `${lo}회` : `${lo}~${hi}회`
  }
  return (
    <StepRangePicker
      title="유찰 횟수"
      className="h-9"
      lo={stepOf(min, 0, USBD_LAST)}
      hi={stepOf(max, USBD_LAST, USBD_LAST)}
      last={USBD_LAST}
      ticks={[0, 2, 4, 6, 8, 10]}
      formatTick={(i) => (i === 0 ? '신건' : i >= USBD_LAST ? '10회+' : `${i}회`)}
      rangeLabel={label}
      minText={(lo) => (lo > 0 ? `최소 ${lo}회` : '최소 없음 (신건부터)')}
      maxText={(hi) => (hi < USBD_LAST ? `최대 ${hi}회` : '최대 없음 (10회 넘어도)')}
      labelMin="최소 유찰 횟수"
      labelMax="최대 유찰 횟수"
      onApply={(lo, hi) => onChange(lo > 0 ? String(lo) : '', hi < USBD_LAST ? String(hi) : '')}
    />
  )
}

function LabeledSelect({
  label,
  value,
  onChange,
  inline,
  children,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  inline?: boolean
  children: React.ReactNode
}) {
  return (
    <label className={inline ? 'flex items-center gap-2' : 'flex min-w-0 flex-col gap-1'}>
      <span className="text-xs font-semibold text-neutral-500 dark:text-neutral-400">{label}</span>
      <select className={`${fieldClass} h-9 min-w-0 ${inline ? '' : 'w-full'}`} value={value} onChange={(e) => onChange(e.target.value)}>
        {children}
      </select>
    </label>
  )
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={[
        'cursor-pointer rounded-full border px-3 py-1 text-xs',
        active
          ? 'btn-accent border-transparent font-semibold'
          : 'border-neutral-200 bg-white text-neutral-600 transition-colors hover:border-neutral-400 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 dark:hover:border-neutral-500',
      ].join(' ')}
    >
      {children}
    </button>
  )
}

function ItemCard({ item: i, liked, onLike }: { item: OnbidItem; liked: boolean; onLike: (id: string) => void }) {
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
              {formatAge(i)}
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
        <LikeButton liked={liked} onClick={() => onLike(id)} />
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

function ItemTable({ items, likedIds, onLike }: { items: OnbidItem[]; likedIds: string[]; onLike: (id: string) => void }) {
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
                <td className="max-w-md px-3 py-3 align-top">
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
                        {formatAge(i)}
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
                  <LikeButton liked={likedIds.includes(id)} onClick={() => onLike(id)} small />
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

function UsbdBadge({ count }: { count: number | null }) {
  if (!count) {
    return (
      <span className="inline-block rounded-md border border-neutral-200 px-1.5 py-0.5 text-xs text-neutral-500 dark:border-neutral-700 dark:text-neutral-400">
        신건
      </span>
    )
  }
  return (
    <span className="inline-block rounded-md border border-orange-300 px-1.5 py-0.5 text-xs font-medium text-orange-700 dark:border-orange-500/50 dark:text-orange-300">
      유찰 {count}회
    </span>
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

function ratioTone(ratio: number) {
  return ratio <= 70 ? 'font-semibold text-orange-600 dark:text-orange-400' : 'text-neutral-500 dark:text-neutral-400'
}

function LikeButton({ liked, onClick, small }: { liked: boolean; onClick: () => void; small?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={liked ? '관심 물건에서 빼기' : '관심 물건에 담기'}
      aria-pressed={liked}
      className={[
        'flex shrink-0 cursor-pointer items-center justify-center rounded-lg border transition-colors',
        small ? 'h-8 w-8' : 'h-10 w-10',
        liked
          ? 'border-orange-500 text-orange-600 dark:border-orange-400 dark:text-orange-400'
          : 'border-neutral-200 text-neutral-400 hover:border-neutral-400 hover:text-neutral-600 dark:border-neutral-700 dark:hover:border-neutral-500 dark:hover:text-neutral-200',
      ].join(' ')}
    >
      <svg width="18" height="18" viewBox="0 0 24 24" fill={liked ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden>
        <path d="M12 20s-7-4.4-9.2-9A5 5 0 0 1 12 6a5 5 0 0 1 9.2 5c-2.2 4.6-9.2 9-9.2 9z" />
      </svg>
    </button>
  )
}

function ViewButton({ active, label, onClick, children }: { active: boolean; label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      aria-pressed={active}
      title={label}
      className={[
        'cursor-pointer rounded-md p-1.5',
        active
          ? 'bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900'
          : 'text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200',
      ].join(' ')}
    >
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
        {children}
      </svg>
    </button>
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

/** 아파트·주택·상가 등 건물인지 — 토지면 연식·면적을 보이지 않는다 */
function isBuilding(i: OnbidItem): boolean {
  return i.usgMclsNm != null && i.usgMclsNm !== '토지'
}

/** 건물 연식 — 사용승인일로 "1998년 (28년차)". 건축물대장을 아직 못 봤으면 "확인 전" */
function formatAge(i: OnbidItem): string {
  if (i.useAprDay && /^\d{8}$/.test(i.useAprDay)) {
    const year = Number(i.useAprDay.slice(0, 4))
    const age = new Date().getFullYear() - year + 1
    return `${year}년 (${age}년차)`
  }
  return '확인 전'
}

function ageTitle(i: OnbidItem): string | undefined {
  return i.useAprDay ? `사용승인일 ${i.useAprDay.slice(0, 4)}.${i.useAprDay.slice(4, 6)}.${i.useAprDay.slice(6, 8)}` : '건축물대장 조회 전'
}

/** ㎡ → "84.9㎡ (25.7평)" */
function formatArea(sqms: number): string {
  return `${sqms.toLocaleString('ko-KR', { maximumFractionDigits: 1 })}㎡ (${(sqms / 3.3058).toLocaleString('ko-KR', { maximumFractionDigits: 1 })}평)`
}

/** yyyyMMddHHmm → "12.01 10:00" */
function formatShort(v: string | null): string {
  if (!v || v.length < 12) return v ?? '-'
  return `${v.slice(4, 6)}.${v.slice(6, 8)} ${v.slice(8, 10)}:${v.slice(10, 12)}`
}

function formatYmd(v: string): string {
  return `${Number(v.slice(4, 6))}월 ${Number(v.slice(6, 8))}일`
}

/** 입찰 마감까지 — "오늘 마감", "D-3", "마감" */
function dDay(end: string | null): string {
  if (!end || end.length < 8) return ''
  const endDate = new Date(Number(end.slice(0, 4)), Number(end.slice(4, 6)) - 1, Number(end.slice(6, 8)))
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const days = Math.round((endDate.getTime() - today.getTime()) / 86_400_000)
  if (days < 0) return '마감'
  if (days === 0) return '오늘 마감'
  return `D-${days}`
}

function addDays(d: Date, days: number): Date {
  const r = new Date(d)
  r.setDate(r.getDate() + days)
  return r
}

function isoDate(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}
