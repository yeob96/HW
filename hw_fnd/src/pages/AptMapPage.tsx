import type { LngLat } from 'maplibre-gl'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { type ComplexSummary, type FavoriteSnapshot, type Sigungu, fetchComplexPoints, fetchComplexes, fetchRegions } from '../api/client'
import { ApiProblem } from '../components/ApiProblem'
import { ComplexMap, type ComplexMapControls } from '../components/ComplexMap'
import { FavoriteButton } from '../components/FavoriteButton'
import { Chip, ChipGroup, LabeledSelect, SearchPanel } from '../components/ListTemplate'
import { MapToolsMenu } from '../components/MapToolsMenu'
import { fieldClass } from '../components/RegionMultiPicker'
import { ISO_MAP_BG } from '../components/createIsoMap'
import type { IsoPick } from '../components/isoMap'
import { formatManwon } from '../utils/format'
import { formatArea } from '../utils/area'
import { useLoad } from '../utils/useLoad'
import { useRecordView } from '../utils/useRecordView'

/**
 * 아파트 시세 — 지도가 화면을 가득 채우고, 그 위 가운데에 반투명 검색창(시군구·가격대·단지명 + 상세검색·초기화·지도 설정)을 띄운다.
 * 상세검색은 검색창 아래로 스르륵 펼쳐지고, 지도 설정(톱니)은 확대·축소·2D/3D·철도 노선도 버튼을 아래로 내린다.
 * 데이터는 국토교통부 실거래가 API 에서 시군구 단위로 받는다 (받아 둔 시군구는 바로, 처음 여는 시군구만 기다림).
 */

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
  const mapControls = useRef<ComplexMapControls>(null)
  // 화면 가득 — 위 메뉴 줄 높이(글꼴·버튼에 따라 57~61px)를 재서 나머지를 모두 지도로. 창 크기가 바뀌면 다시 잰다
  const pageRef = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = pageRef.current
    if (!el) return
    const fit = () => {
      el.style.height = `calc(100dvh - ${Math.max(0, el.getBoundingClientRect().top + window.scrollY)}px)`
    }
    fit()
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [])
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
    return list
  }, [complexes, filters])

  const detailCount = [filters.area, filters.age, filters.minTrades, filters.trend].filter(Boolean).length
  const selected = complexes.find((c) => c.id === selectedId) ?? null
  // 손으로 지도를 움직이면 고른 단지를 풀어 요약 카드를 닫는다 (공매 지도처럼)
  const deselect = useCallback(() => setSelectedId(null), [])

  // 전국 히트맵 — 목록은 고른 시군구뿐이라 받아 둔 시군구 전부의 단지 좌표를 따로 받는다.
  // 고른 시군구는 지금 받은 목록으로 칠한다 (막 처음 받은 시군구도 바로 보이게). 못 받으면 고른 시군구만
  const allPoints = useLoad('all', (signal) => fetchComplexPoints(signal))
  const heatPoints = useMemo(() => {
    const others = Object.entries(allPoints.data?.byRegion ?? {}).flatMap(([lawd, pts]) => (lawd === code ? [] : pts))
    const mine = complexes.flatMap((c) => (c.lat != null && c.lng != null ? [[c.lng, c.lat] as [number, number]] : []))
    return [...others, ...mine]
  }, [allPoints.data, code, complexes])

  // 검색창 아래 한 줄 안내 — 받는 중·결과 없음·건수
  const status = loading
    ? '실거래가를 불러오는 중… 처음 여는 지역은 10초쯤 걸려요'
    : error == null && complexes.length > 0 && items.length === 0
      ? '조건에 맞는 단지가 없어요'
      : error == null && complexes.length > 0
        ? `${region?.name ?? ''} 단지 ${items.length.toLocaleString()}개 · 가격은 최근 6개월 실거래 중앙값`
        : null

  return (
    // 화면 가득 — 위 메뉴 줄을 뺀 나머지가 모두 지도 (높이는 위에서 잰다. 재기 전에는 57px 로)
    <div ref={pageRef} className={`relative h-[calc(100dvh-57px)] overflow-hidden text-neutral-900 dark:text-neutral-100 ${ISO_MAP_BG}`}>
      <h1 className="sr-only">아파트 시세</h1>
      {region && (
        <ComplexMap
          ref={mapControls}
          externalControls
          complexes={items}
          heatPoints={heatPoints}
          center={selected?.lat != null && selected.lng != null ? { lat: selected.lat, lng: selected.lng } : (viewRegion ?? region)}
          selectedId={selectedId}
          onSelect={setSelectedId}
          startWide
          onRegionClick={pickRegion}
          centerZoom={selected ? 16 : 13}
          onUserMove={deselect}
          // 왼쪽 위는 검색창·요약 카드 자리 — 구역 이름표는 왼쪽 아래 축척 위로
          hoverTagClassName="absolute bottom-12 left-3 z-40"
        />
      )}

      {/* 지도 위 — 가운데 검색창, 그 아래 안내 한 줄, 왼쪽에 고른 단지 요약. 빈 자리는 지도를 그대로 누르고 끌 수 있게 */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-50 flex flex-col gap-2 p-3 sm:p-4">
        <div className="pointer-events-auto mx-auto w-full max-w-4xl">
          <SearchPanel
            floating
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
            tools={<MapToolsMenu controls={mapControls} />}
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
          {status && (
            <p className="mx-auto mt-2 w-fit max-w-full truncate rounded-full bg-white/70 px-3 py-1 text-xs text-neutral-600 shadow-sm backdrop-blur-md dark:bg-neutral-900/70 dark:text-neutral-300" role="status">
              {status}
            </p>
          )}
          {error != null && (
            <div className="mt-2">
              <ApiProblem error={error} />
            </div>
          )}
        </div>
        {selected && <SelectedCard c={selected} />}
      </div>
    </div>
  )
}

/** 지도에서 고른 단지 — 지도 위 요약. 검색창 아래 왼쪽 (검색창이 펼쳐져 높아지면 그만큼 아래로) */
function SelectedCard({ c }: { c: ComplexSummary }) {
  return (
    <div className="pointer-events-auto w-full max-w-sm rounded-xl bg-white/70 p-4 shadow-lg ring-1 ring-neutral-200/60 backdrop-blur-md dark:bg-neutral-900/70 dark:ring-neutral-700/60">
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
