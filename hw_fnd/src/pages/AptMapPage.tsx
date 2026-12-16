import type { LngLat } from 'maplibre-gl'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { type ComplexSummary, type FavoriteSnapshot, type Sigungu, fetchComplexPoints, fetchComplexes, fetchPopularComplexes, fetchRegions } from '../api/client'
import { ApiProblem } from '../components/ApiProblem'
import { ComplexMap } from '../components/ComplexMap'
import { FavoriteButton } from '../components/FavoriteButton'
import { Chip, ChipGroup, EmptyResult, LabeledSelect, ListPage, ResultHeader, SearchPanel, SummaryBadge, SummaryCell, SummaryGrid, SummaryJump } from '../components/ListTemplate'
import { TopTenCell } from '../components/PopularPanel'
import { fieldClass } from '../components/RegionMultiPicker'
import type { IsoPick } from '../components/isoMap'
import { formatManwon } from '../utils/format'
import { formatArea } from '../utils/area'
import { popularRange, scoreDetail } from '../utils/popular'
import { useLoad } from '../utils/useLoad'
import { useRecordView } from '../utils/useRecordView'
import { type View, useStoredView } from '../utils/useStoredView'

/**
 * 아파트 시세 — 공매·분양·임대와 같은 목록 틀(ListTemplate): 요약 줄 → 검색 칸(시군구·가격대·단지명 + 상세검색) → 카드/목록/지도.
 * 데이터는 국토교통부 실거래가 API 에서 시군구 단위로 받는다 (받아 둔 시군구는 바로, 처음 여는 시군구만 기다림).
 */

type Sort = 'name' | 'priceAsc' | 'priceDesc' | 'trades' | 'newest' | 'growth' | 'drop'

const SORTS: { value: Sort; label: string }[] = [
  { value: 'trades', label: '거래 많은 순' },
  { value: 'priceAsc', label: '낮은 가격 순' },
  { value: 'priceDesc', label: '높은 가격 순' },
  { value: 'growth', label: '많이 오른 순' },
  { value: 'drop', label: '많이 내린 순' },
  { value: 'newest', label: '신축 순' },
  { value: 'name', label: '이름 순' },
]

/** 지도가 먼저 — 예전 화면처럼 */
const VIEWS: readonly View[] = ['map', 'card', 'list']

/** 가격대 (만 원) — [이상, 미만) */
const PRICE_BANDS: Record<string, [number, number]> = {
  u3: [0, 30000],
  '3-6': [30000, 60000],
  '6-9': [60000, 90000],
  '9-12': [90000, 120000],
  '12-15': [120000, 150000],
  '15+': [150000, Infinity],
}
const PRICE_LABEL: Record<string, string> = { u3: '3억 미만', '3-6': '3~6억', '6-9': '6~9억', '9-12': '9~12억', '12-15': '12~15억', '15+': '15억 이상' }

/** 전용면적 (㎡) — 대표 면적(가장 많이 거래된) 기준 */
const AREA_BANDS: Record<string, [number, number]> = { u60: [0, 60], '60-85': [60, 85.0001], '85-135': [85.0001, 135.0001], '135+': [135.0001, Infinity] }

interface Filters {
  q: string
  price: string
  area: string
  /** 준공 n년 이내 ('30+' 는 30년 넘음) */
  age: string
  minTrades: string
  trend: '' | 'up' | 'down'
}
const EMPTY: Filters = { q: '', price: '', area: '', age: '', minTrades: '', trend: '' }

const LAST_REGION_KEY = 'hw-last-sigungu'

function readLastRegion(): string {
  try {
    return localStorage.getItem(LAST_REGION_KEY) ?? '41135'
  } catch {
    return '41135'
  }
}

export function AptMapPage() {
  const [regions, setRegions] = useState<Sigungu[]>([])
  const [regionsError, setRegionsError] = useState<unknown>(null)
  const [code, setCode] = useState(readLastRegion)
  /**
   * 지도를 옮길 시군구 — 검색 칸에서 고를 때만 바뀐다. 지도에서 시군구를 눌러 고르면 지도는 이미 그 시군구에 맞춰 옮겼으므로
   * (공매 지도처럼 시군구가 꽉 차게) 다시 가까이 날아가지 않는다
   */
  const [viewCode, setViewCode] = useState(code)
  const choose = (next: string) => {
    setCode(next)
    setViewCode(next)
  }
  const [filters, setFilters] = useState<Filters>(EMPTY)
  const update = (patch: Partial<Filters>) => setFilters((f) => ({ ...f, ...patch }))
  const [showDetail, setShowDetail] = useState(false)
  const [sort, setSort] = useState<Sort>('trades')
  const [view, setView] = useStoredView('hw-apt-view', VIEWS)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  // 단지를 고르면(지도·목록) 그 단지 상세를 본 것으로 — 인기 TOP 10 의 조회 1점
  useRecordView('COMPLEX', selectedId)

  useEffect(() => {
    fetchRegions().then(setRegions).catch(setRegionsError)
  }, [])

  // 시군구를 바꾸면 고른 단지를 풀고 — 그리는 중에 바로 맞춘다 — 그 시군구 단지를 받는다 (받는 동안은 앞 목록을 그대로)
  const [prevCode, setPrevCode] = useState(code)
  if (code !== prevCode) {
    setPrevCode(code)
    setSelectedId(null)
  }
  useEffect(() => {
    try {
      localStorage.setItem(LAST_REGION_KEY, code)
    } catch {
      /* 저장이 막힌 브라우저 */
    }
  }, [code])
  const loaded = useLoad(code, (signal) => fetchComplexes(code, signal))
  const { loading } = loaded
  const complexes = useMemo<ComplexSummary[]>(() => (loaded.error ? [] : (loaded.data ?? [])), [loaded.error, loaded.data])
  const error = regionsError ?? loaded.error

  const region = regions.find((r) => r.code === code)
  const viewRegion = regions.find((r) => r.code === viewCode) ?? region
  const sidos = useMemo(() => [...new Set(regions.map((r) => r.sido))], [regions])

  /**
   * 지도에서 시군구를 누르면 그 시군구 단지로 — 지도 판은 시(수원시) 단위라, 구가 나뉜 시는 누른 자리에서 가장 가까운 구.
   * 시도를 누르면 지도만 그 시도로 (공매 지도처럼)
   */
  const pickRegion = (pick: IsoPick, at: LngLat) => {
    if (pick.kind !== 'city') return
    const exact = regions.find((r) => r.code === pick.code)
    const parts = regions.filter((r) => r.code.slice(0, 4) === pick.code.slice(0, 4) && r.name.startsWith(`${pick.name} `))
    const near = (r: Sigungu) => (r.lat - at.lat) ** 2 + (r.lng - at.lng) ** 2
    const next = exact ?? [...parts].sort((a, b) => near(a) - near(b))[0]
    if (next) setCode(next.code)
  }

  const items = useMemo(() => {
    const q = filters.q.trim()
    const thisYear = new Date().getFullYear()
    const list = complexes.filter((c) => {
      if (q && !c.aptNm.includes(q) && !c.umdNm.includes(q)) return false
      if (filters.price) {
        const [lo, hi] = PRICE_BANDS[filters.price]
        if (!(c.stats.price >= lo && c.stats.price < hi)) return false
      }
      if (filters.area) {
        const [lo, hi] = AREA_BANDS[filters.area]
        if (!(c.stats.area >= lo && c.stats.area < hi)) return false
      }
      if (filters.age) {
        if (c.buildYear == null) return false
        const age = thisYear - c.buildYear
        if (filters.age === '30+' ? age <= 30 : age > Number(filters.age)) return false
      }
      if (filters.minTrades && c.stats.tradeCount12m < Number(filters.minTrades)) return false
      if (filters.trend === 'up' && !((c.stats.growthPct ?? 0) > 0)) return false
      if (filters.trend === 'down' && !((c.stats.growthPct ?? 0) < 0)) return false
      return true
    })
    const sorted = [...list]
    switch (sort) {
      case 'priceAsc':
        sorted.sort((a, b) => a.stats.price - b.stats.price)
        break
      case 'priceDesc':
        sorted.sort((a, b) => b.stats.price - a.stats.price)
        break
      case 'trades':
        sorted.sort((a, b) => b.stats.tradeCount12m - a.stats.tradeCount12m)
        break
      case 'growth':
        sorted.sort((a, b) => (b.stats.growthPct ?? -Infinity) - (a.stats.growthPct ?? -Infinity))
        break
      case 'drop':
        sorted.sort((a, b) => (a.stats.growthPct ?? Infinity) - (b.stats.growthPct ?? Infinity))
        break
      case 'newest':
        sorted.sort((a, b) => (b.buildYear ?? 0) - (a.buildYear ?? 0))
        break
      default:
        sorted.sort((a, b) => a.aptNm.localeCompare(b.aptNm))
    }
    return sorted
  }, [complexes, filters, sort])

  /** 요약 줄에서 누르면 — 다른 탭처럼 조건을 새로 걸고 목록으로 */
  const jump = (patch: Partial<Filters>, nextSort: Sort) => {
    setFilters({ ...EMPTY, ...patch })
    setSort(nextSort)
    setView('list')
  }
  const detailCount = [filters.area, filters.age, filters.minTrades, filters.trend].filter(Boolean).length
  const selected = complexes.find((c) => c.id === selectedId) ?? null
  // 손으로 지도를 움직이면 고른 단지를 풀어 요약 카드를 닫는다 (공매 지도처럼)
  const deselect = useCallback(() => setSelectedId(null), [])
  const byId = useMemo(() => new Map(complexes.map((c) => [c.id, c])), [complexes])

  // 전국 히트맵 — 목록은 고른 시군구뿐이라 받아 둔 시군구 전부의 단지 좌표를 따로 받는다.
  // 고른 시군구는 지금 받은 목록으로 칠한다 (막 처음 받은 시군구도 바로 보이게). 못 받으면 고른 시군구만
  const allPoints = useLoad('all', (signal) => fetchComplexPoints(signal))
  const heatPoints = useMemo(() => {
    const others = Object.entries(allPoints.data?.byRegion ?? {}).flatMap(([lawd, pts]) => (lawd === code ? [] : pts))
    const mine = complexes.flatMap((c) => (c.lat != null && c.lng != null ? [[c.lng, c.lat] as [number, number]] : []))
    return [...others, ...mine]
  }, [allPoints.data, code, complexes])

  // 요약 — 이 시군구 전체 (검색 조건과 상관없이)
  const totalTrades = complexes.reduce((s, c) => s + c.stats.tradeCount12m, 0)
  const rising = complexes.filter((c) => (c.stats.growthPct ?? 0) > 0).length
  const falling = complexes.filter((c) => (c.stats.growthPct ?? 0) < 0).length
  const medianPrice = median(complexes.map((c) => c.stats.price))
  const firstLoad = loading && complexes.length === 0
  const dash = (v: string) => (error != null || firstLoad ? '—' : v)

  return (
    <ListPage>
      <h1 className="text-lg font-bold">아파트 시세</h1>
      <SummaryGrid>
        <SummaryCell>
          <SummaryBadge solid>{region?.name ?? '시군구'}</SummaryBadge>
          <span className="text-neutral-500 dark:text-neutral-400">단지</span>
          <span className="text-lg font-bold">{dash(`${complexes.length.toLocaleString()}개`)}</span>
          <span className="text-neutral-500 dark:text-neutral-400">1년 거래</span>
          <span className="font-semibold">{dash(`${totalTrades.toLocaleString()}건`)}</span>
          <span className="text-neutral-500 dark:text-neutral-400" title="단지별 최근 6개월 실거래 중앙값들의 중앙값">
            시세 중앙값
          </span>
          <span className="font-semibold">{dash(medianPrice != null ? formatManwon(medianPrice) : '-')}</span>
          <span className="text-neutral-300 dark:text-neutral-600" aria-hidden>
            |
          </span>
          <SummaryJump label="1년 전보다 오른 단지" disabled={error != null || firstLoad} onClick={() => jump({ trend: 'up' }, 'growth')}>
            <span className="text-neutral-500 dark:text-neutral-400">오른 단지</span>
            <span className="font-semibold text-rose-500">{dash(`${rising.toLocaleString()}`)}</span>
          </SummaryJump>
          <SummaryJump label="1년 전보다 내린 단지" disabled={error != null || firstLoad} onClick={() => jump({ trend: 'down' }, 'drop')}>
            <span className="text-neutral-500 dark:text-neutral-400">내린 단지</span>
            <span className="font-semibold text-blue-500">{dash(`${falling.toLocaleString()}`)}</span>
          </SummaryJump>
        </SummaryCell>
        {/* 인기 단지 — 그 시군구 단지를 조회·관심 점수로. 고르면 지도에서 그 단지로 */}
        <TopTenCell
          loadKey={code}
          load={(period, signal) => fetchPopularComplexes(code, period, signal)}
          toRows={(d) => ({
            range: popularRange(d, region?.name),
            rows: d.items.map((p) => {
              const c = byId.get(p.complexId)
              return {
                key: p.complexId,
                rank: p.rank,
                // 단지 목록(실거래)을 받기 전에는 이름을 모른다 — '없음' 대신 불러오는 중으로
                title: c?.aptNm ?? (firstLoad ? '불러오는 중…' : '단지 정보 없음'),
                sub: [c && `${c.umdNm} · ${formatManwon(c.stats.price)}`, scoreDetail(p)].filter(Boolean).join(' · '),
                onClick: c
                  ? () => {
                      setSelectedId(c.id)
                      setView('map')
                    }
                  : undefined,
                active: p.complexId === selectedId,
                change: d.prevTo ? p.change : undefined,
              }
            }),
          })}
          empty="이 기간에 이 시군구 단지를 본 사람이 없어요"
        />
      </SummaryGrid>

      <SearchPanel
        label="아파트 단지 검색"
        region={
          // 시군구 하나 — 시도별로 묶어서 (실거래는 시군구 단위로 받는다)
          <select className={`${fieldClass} min-w-0`} aria-label="시군구" value={code} onChange={(e) => choose(e.target.value)}>
            {sidos.map((sido) => (
              <optgroup key={sido} label={sido}>
                {regions
                  .filter((r) => r.sido === sido)
                  .map((r) => (
                    <option key={r.code} value={r.code}>
                      {r.name}
                    </option>
                  ))}
              </optgroup>
            ))}
          </select>
        }
        second={
          <select className={`${fieldClass} min-w-0`} aria-label="가격대" value={filters.price} onChange={(e) => update({ price: e.target.value })}>
            <option value="">가격 전체</option>
            {Object.entries(PRICE_LABEL).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
        }
        query={filters.q}
        onQuery={(q) => update({ q })}
        placeholder="단지명·동"
        detailCount={detailCount}
        detailOpen={showDetail}
        onDetailToggle={() => setShowDetail((v) => !v)}
        onReset={() => setFilters(EMPTY)}
        detail={
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              <LabeledSelect label="전용면적 (대표 평형)" value={filters.area} onChange={(area) => update({ area })}>
                <option value="">전체</option>
                <option value="u60">60㎡(18평) 미만 · 소형</option>
                <option value="60-85">60~85㎡(18~26평) · 국민평형</option>
                <option value="85-135">85~135㎡(26~41평) · 중대형</option>
                <option value="135+">135㎡(41평) 넘게 · 대형</option>
              </LabeledSelect>
              <LabeledSelect label="연식" value={filters.age} onChange={(age) => update({ age })}>
                <option value="">전체</option>
                <option value="5">5년 이내 (신축)</option>
                <option value="10">10년 이내</option>
                <option value="20">20년 이내</option>
                <option value="30+">30년 넘음 (재건축 연한)</option>
              </LabeledSelect>
              <LabeledSelect label="1년 거래" value={filters.minTrades} onChange={(minTrades) => update({ minTrades })}>
                <option value="">전체</option>
                <option value="5">5건 이상</option>
                <option value="10">10건 이상</option>
                <option value="20">20건 이상</option>
              </LabeledSelect>
            </div>
            <ChipGroup label="1년 전 대비">
              <Chip active={filters.trend === ''} onClick={() => update({ trend: '' })}>
                전체
              </Chip>
              <Chip active={filters.trend === 'up'} onClick={() => update({ trend: 'up' })}>
                오른 단지
              </Chip>
              <Chip active={filters.trend === 'down'} onClick={() => update({ trend: 'down' })}>
                내린 단지
              </Chip>
            </ChipGroup>
          </div>
        }
      />

      <ResultHeader
        count={
          loading ? (
            '실거래가를 불러오는 중… 처음 여는 지역은 10초쯤 걸려요'
          ) : (
            <>
              총 <span className="font-semibold text-neutral-900 dark:text-neutral-100">{items.length.toLocaleString()}</span>개 단지 · 가격은 최근 6개월 실거래 중앙값
            </>
          )
        }
        sorts={SORTS}
        sort={sort}
        onSort={setSort}
        view={view}
        onView={setView}
        views={VIEWS}
      />

      <div className="mt-3">
        {error != null && <ApiProblem error={error} />}
        {!loading && error == null && complexes.length > 0 && items.length === 0 && <EmptyResult>조건에 맞는 단지가 없어요.</EmptyResult>}
        {view === 'map' && (
          <div className="grid h-[72vh] min-h-[480px] grid-rows-[minmax(0,2fr)_minmax(0,3fr)] overflow-hidden rounded-xl border border-neutral-200 md:grid-cols-[340px_minmax(0,1fr)] md:grid-rows-1 dark:border-neutral-800">
            <ul className="overflow-y-auto border-b border-neutral-100 md:border-r md:border-b-0 dark:border-neutral-800">
              {items.map((c) => (
                <ComplexRow key={c.id} c={c} active={c.id === selectedId} onClick={() => setSelectedId(c.id)} />
              ))}
            </ul>
            <section className="relative min-h-0">
              {region && (
                <ComplexMap
                  complexes={items}
                  heatPoints={heatPoints}
                  center={selected?.lat != null && selected.lng != null ? { lat: selected.lat, lng: selected.lng } : (viewRegion ?? region)}
                  selectedId={selectedId}
                  onSelect={setSelectedId}
                  startWide
                  onRegionClick={pickRegion}
                  centerZoom={selected ? 16 : 13}
                  onUserMove={deselect}
                />
              )}
              {selected && <SelectedCard c={selected} />}
            </section>
          </div>
        )}
        {view === 'card' && items.length > 0 && (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((c) => (
              <ComplexCard key={c.id} c={c} />
            ))}
          </ul>
        )}
        {view === 'list' && items.length > 0 && <ComplexTable items={items} />}
      </div>
    </ListPage>
  )
}

/** 지도 옆 목록 한 줄 — 누르면 지도에서 그 단지로 */
function ComplexRow({ c, active, onClick }: { c: ComplexSummary; active: boolean; onClick: () => void }) {
  return (
    <li className="relative">
      {/* 관심 하트 — 줄 버튼 안에 넣지 않고 위에 띄운다 */}
      <FavoriteButton type="COMPLEX" id={c.id} snapshot={() => complexSnapshot(c)} small className="absolute top-1/2 right-3 z-10 -translate-y-1/2" />
      <button
        onClick={onClick}
        className={[
          'block w-full cursor-pointer border-b border-neutral-100 py-3 pr-14 pl-4 text-left hover:bg-neutral-50 dark:border-neutral-800 dark:hover:bg-neutral-800/50',
          active ? 'bg-orange-50 dark:bg-orange-500/10' : '',
        ].join(' ')}
      >
        <div className="flex items-baseline justify-between gap-2">
          <span className="truncate text-sm font-semibold">{c.aptNm}</span>
          <span className="shrink-0 text-sm font-bold text-orange-600 dark:text-orange-400">{formatManwon(c.stats.price)}</span>
        </div>
        <div className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
          {c.umdNm} · {c.buildYear ? `${c.buildYear}년` : '연식 미상'} · 전용 {formatArea(c.stats.area, 0)} · 1년 거래 {c.stats.tradeCount12m}건
          <Growth pct={c.stats.growthPct} prefix=" · " />
        </div>
      </button>
    </li>
  )
}

/** 지도에서 고른 단지 — 지도 위 요약. 넓은 화면은 왼쪽 위, 휴대폰은 아래 (위는 지도 버튼 자리) */
function SelectedCard({ c }: { c: ComplexSummary }) {
  return (
    <div className="absolute right-4 bottom-4 left-4 z-50 max-w-sm rounded-xl bg-white/70 p-4 shadow-lg ring-1 ring-neutral-200/60 backdrop-blur-md sm:top-4 sm:right-auto sm:bottom-auto dark:bg-neutral-900/70 dark:ring-neutral-700/60">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-base font-semibold">{c.aptNm}</p>
          <p className="text-xs text-neutral-500 dark:text-neutral-400">
            {c.sggName} {c.umdNm} {c.jibun ?? ''}
            {c.approximateLocation && ' (위치는 법정동 중심 근사)'}
          </p>
        </div>
        <FavoriteButton type="COMPLEX" id={c.id} snapshot={() => complexSnapshot(c)} />
      </div>
      <p className="mt-2 text-sm">
        최근 실거래 중앙값 <b>{formatManwon(c.stats.price)}</b> (전용 {formatArea(c.stats.area)})
      </p>
      <p className="text-xs text-neutral-500 dark:text-neutral-400">
        마지막 거래 {c.stats.lastDealDate} · {formatManwon(c.stats.lastDealPrice)}
      </p>
      <Link to={`/apt/${c.id}`} className="btn-accent mt-3 block rounded-lg py-2 text-center text-sm font-medium">
        실거래 상세 보기
      </Link>
    </div>
  )
}

/** 카드 보기 — 다른 탭 카드와 같은 모양 */
function ComplexCard({ c }: { c: ComplexSummary }) {
  return (
    <li className="flex flex-col rounded-xl border border-neutral-200 p-4 transition-colors hover:border-orange-300 dark:border-neutral-800 dark:hover:border-orange-500/40">
      <div className="flex items-center gap-1.5">
        <span className="rounded-md bg-neutral-100 px-1.5 py-0.5 text-xs font-medium text-neutral-700 dark:bg-neutral-800 dark:text-neutral-200">{c.umdNm}</span>
        {c.buildYear && <span className="text-xs text-neutral-500 dark:text-neutral-400">{c.buildYear}년 준공</span>}
        <span className="ml-auto">
          <FavoriteButton type="COMPLEX" id={c.id} snapshot={() => complexSnapshot(c)} small />
        </span>
      </div>
      <Link to={`/apt/${c.id}`} className="mt-2 font-semibold hover:text-orange-600 hover:underline dark:hover:text-orange-400">
        {c.aptNm}
      </Link>
      <p className="mt-0.5 line-clamp-1 text-xs text-neutral-500 dark:text-neutral-400">
        {c.sggName} {c.umdNm} {c.jibun ?? ''}
      </p>
      <p className="mt-3 text-lg font-bold text-orange-600 dark:text-orange-400">
        {formatManwon(c.stats.price)}
        <Growth pct={c.stats.growthPct} className="ml-2 text-xs font-semibold" />
      </p>
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
        <dt className="text-neutral-400">대표 전용</dt>
        <dd>{formatArea(c.stats.area, 0)}</dd>
        <dt className="text-neutral-400">1년 거래</dt>
        <dd>{c.stats.tradeCount12m}건</dd>
        <dt className="text-neutral-400">마지막 거래</dt>
        <dd>
          {c.stats.lastDealDate} · {formatManwon(c.stats.lastDealPrice)}
        </dd>
      </dl>
    </li>
  )
}

/** 목록 보기 — 한 줄에 한 단지 */
function ComplexTable({ items }: { items: ComplexSummary[] }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-neutral-200 dark:border-neutral-800">
      <table className="w-full min-w-[760px] text-sm">
        <thead className="bg-neutral-50 text-left text-xs text-neutral-500 dark:bg-neutral-800/60 dark:text-neutral-400">
          <tr>
            <th className="w-10 px-2 py-2 font-medium">
              <span className="sr-only">관심</span>
            </th>
            <th className="px-3 py-2 font-medium">단지</th>
            <th className="px-3 py-2 text-right font-medium">시세 (중앙값)</th>
            <th className="px-3 py-2 text-right font-medium">1년 전 대비</th>
            <th className="px-3 py-2 text-right font-medium">대표 전용</th>
            <th className="px-3 py-2 text-right font-medium">준공</th>
            <th className="px-3 py-2 text-right font-medium">1년 거래</th>
            <th className="px-3 py-2 font-medium">마지막 거래</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
          {items.map((c) => (
            <tr key={c.id} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/40">
              <td className="px-2 py-2">
                <FavoriteButton type="COMPLEX" id={c.id} snapshot={() => complexSnapshot(c)} small />
              </td>
              <td className="max-w-72 px-3 py-2">
                <Link to={`/apt/${c.id}`} className="font-medium hover:text-orange-600 hover:underline dark:hover:text-orange-400">
                  {c.aptNm}
                </Link>
                <p className="truncate text-xs text-neutral-500 dark:text-neutral-400">{c.umdNm}</p>
              </td>
              <td className="px-3 py-2 text-right font-semibold whitespace-nowrap">{formatManwon(c.stats.price)}</td>
              <td className="px-3 py-2 text-right text-xs whitespace-nowrap">
                <Growth pct={c.stats.growthPct} fallback="-" />
              </td>
              <td className="px-3 py-2 text-right text-xs">{formatArea(c.stats.area, 0)}</td>
              <td className="px-3 py-2 text-right text-xs">{c.buildYear ?? '-'}</td>
              <td className="px-3 py-2 text-right text-xs">{c.stats.tradeCount12m}건</td>
              <td className="px-3 py-2 text-xs whitespace-nowrap">
                {c.stats.lastDealDate} · {formatManwon(c.stats.lastDealPrice)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** 1년 전 대비 변동률 — 오르면 빨강, 내리면 파랑 */
function Growth({ pct, prefix = '', className = '', fallback = null }: { pct: number | null; prefix?: string; className?: string; fallback?: string | null }) {
  if (pct == null) return fallback
  return (
    <span className={`${pct >= 0 ? 'text-rose-500' : 'text-blue-500'} ${className}`}>
      {prefix}
      {pct > 0 ? '+' : ''}
      {pct}%
    </span>
  )
}

function median(values: number[]): number | null {
  const v = values.filter((x) => Number.isFinite(x)).sort((a, b) => a - b)
  if (v.length === 0) return null
  const m = Math.floor(v.length / 2)
  return v.length % 2 ? v[m] : Math.round((v[m - 1] + v[m]) / 2)
}

/** 관심 탭 지도·목록에 쓸 단지 이름·주소·좌표 */
function complexSnapshot(c: ComplexSummary): FavoriteSnapshot {
  return {
    title: c.aptNm,
    subtitle: `전용 ${formatArea(c.stats.area, 0)} · 최근 실거래 중앙값 ${formatManwon(c.stats.price)}`,
    address: [c.sggName, c.umdNm, c.jibun].filter(Boolean).join(' '),
    lat: c.lat,
    lng: c.lng,
  }
}
