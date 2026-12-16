import type { LngLat } from 'maplibre-gl'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { type ComplexSummary, type FavoriteSnapshot, type Sigungu, fetchComplexPoints, fetchComplexes, fetchRegions } from '../api/client'
import { ApiProblem } from '../components/ApiProblem'
import { ComplexMap, type ComplexMapControls, type MapViewport } from '../components/ComplexMap'
import { FavoriteButton } from '../components/FavoriteButton'
import { Chip, ChipGroup, LabeledSelect, SearchPanel } from '../components/ListTemplate'
import { MapToolsMenu } from '../components/MapToolsMenu'
import { PriceRangePicker } from '../components/PriceRangePicker'
import { RegionMultiPicker } from '../components/RegionMultiPicker'
import { ISO_MAP_BG } from '../components/createIsoMap'
import type { IsoPick } from '../components/isoMap'
import { formatManwon } from '../utils/format'
import { formatArea } from '../utils/area'
import { describeRegions } from '../utils/defaultRegions'
import { useLoad } from '../utils/useLoad'
import { useRecordView } from '../utils/useRecordView'

/**
 * 아파트 시세 — 지도가 화면을 가득 채우고, 그 위 가운데에 반투명 검색창(지역·가격 슬라이더·단지명 + 상세검색·초기화·지도 설정)을 띄운다.
 * 상세검색은 검색창 아래로 스르륵 펼쳐지고, 지도 설정(톱니)은 확대·축소·2D/3D·철도 노선도 버튼을 아래로 내린다.
 * 데이터는 국토교통부 실거래가 API 에서 시군구 단위로 받는다 (받아 둔 시군구는 바로, 처음 여는 시군구만 기다림).
 */

/** 전용면적 (㎡) — 대표 면적(가장 많이 거래된) 기준 */
const AREA_BANDS: Record<string, [number, number]> = { u60: [0, 60], '60-85': [60, 85.0001], '85-135': [85.0001, 135.0001], '135+': [135.0001, Infinity] }

interface Filters {
  q: string
  /** 시세(최근 6개월 실거래 중앙값) 범위 — 원 단위 문자열, 빈 값이면 제한 없음 (공매 가격 슬라이더와 같은 값) */
  minPrice: string
  maxPrice: string
  area: string
  /** 준공 n년 이내 ('30+' 는 30년 넘음) */
  age: string
  minTrades: string
  trend: '' | 'up' | 'down'
}
const EMPTY: Filters = { q: '', minPrice: '', maxPrice: '', area: '', age: '', minTrades: '', trend: '' }

/** 고른 지역 — "시도", "시도>시군구" 경로 목록 (임대·공매 지역 창과 같은 값) */
const AREAS_KEY = 'hw-apt-areas'
/** 예전(시군구 하나만 고르던 때)에 기억한 시군구코드 — 처음 한 번 경로로 옮긴다 */
const LAST_REGION_KEY = 'hw-last-sigungu'
const DEFAULT_CODE = '41135'
/** 처음 여는 시군구를 한꺼번에 몇 곳씩 받을지 — 서버·국토부 API 가 한꺼번에 몰리지 않게 */
const PARALLEL = 4
/** 한 화면에서 받을 시군구 수 상한 — 화면 가운데에서 가까운 순으로 (확대한 화면에는 보통 몇 곳뿐) */
const MAX_VISIBLE = 12
/** 화면 안에 시군구 중심이 하나도 없을 때(구 안쪽을 크게 확대) 화면 가운데에서 이 거리(도) 안의 가장 가까운 시군구를 쓴다 — 약 20km */
const NEAREST_DEG = 0.2

function readAreas(): string[] | null {
  try {
    const saved = JSON.parse(localStorage.getItem(AREAS_KEY) ?? 'null') as unknown
    return Array.isArray(saved) ? saved.filter((p): p is string => typeof p === 'string') : null
  } catch {
    return null
  }
}

function readLastCode(): string {
  try {
    return localStorage.getItem(LAST_REGION_KEY) ?? DEFAULT_CODE
  } catch {
    return DEFAULT_CODE
  }
}

const pathOf = (r: Sigungu) => `${r.sido}>${r.name}`
/** 그 경로가 고른 지역에 들어가는지 — 시도를 고르면 그 안 시군구 전부 */
const covers = (areas: readonly string[], r: Sigungu) => areas.some((p) => p === r.sido || p === pathOf(r))

/** 지도를 옮길 자리 — 시군구는 동네가 보이게(13), 시도는 시도가 다 보이게(9) */
interface ViewTarget {
  lat: number
  lng: number
  zoom: number
}

function targetOf(path: string, regions: Sigungu[]): ViewTarget | null {
  const inside = regions.filter((r) => r.sido === path || pathOf(r) === path)
  if (inside.length === 0) return null
  if (inside.length === 1 && path.includes('>')) return { lat: inside[0].lat, lng: inside[0].lng, zoom: 13 }
  const lat = inside.reduce((s, r) => s + r.lat, 0) / inside.length
  const lng = inside.reduce((s, r) => s + r.lng, 0) / inside.length
  return { lat, lng, zoom: 9 }
}

export function AptMapPage() {
  const [regions, setRegions] = useState<Sigungu[]>([])
  const [regionsError, setRegionsError] = useState<unknown>(null)
  /** 고른 지역 — 시군구 목록을 받기 전(예전 기억을 옮기기 전)에는 null */
  const [areas, setAreas] = useState<string[] | null>(readAreas)
  /**
   * 지도를 옮길 자리 — 검색 칸에서 지역을 더할 때만 바뀐다. 지도에서 시군구를 눌러 고르면 지도는 이미 그 시군구에 맞춰 옮겼으므로
   * (공매 지도처럼 시군구가 꽉 차게) 다시 가까이 날아가지 않는다
   */
  const [viewTarget, setViewTarget] = useState<ViewTarget | null>(null)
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
  /** 지금 보이는 지도 범위 — 확대했을 때만 그 안의 시군구 단지를 받는다 */
  const [viewport, setViewport] = useState<MapViewport | null>(null)
  /**
   * 시도를 눌러 시도에 맞춘 화면 — 서울처럼 작은 시도는 시도에 맞춰도 꽤 확대되지만 그때는 받지 않는다.
   * 시군구를 누르거나 손으로 지도를 움직이면 푼다
   */
  const [sidoHold, setSidoHold] = useState(false)
  // 단지를 고르면 그 단지 상세를 본 것으로 — 인기 TOP 10 의 조회 1점
  useRecordView('COMPLEX', selectedId)

  useEffect(() => {
    fetchRegions()
      .then((list) => {
        setRegions(list)
        // 처음 여는 화면 — 기억한 지역이 없으면 예전에 보던 시군구(없으면 성남시 분당구)로. 지도는 그 자리에서 시작한다
        const start = readAreas() ?? [list.find((r) => r.code === readLastCode()) ?? list.find((r) => r.code === DEFAULT_CODE)].flatMap((r) => (r ? [pathOf(r)] : []))
        setAreas(start)
        setViewTarget(start[0] ? targetOf(start[0], list) : null)
      })
      .catch(setRegionsError)
  }, [])

  /** 시도 → 그 안 시군구 이름 (지역 창의 두 칸) */
  const tree = useMemo(() => {
    const out: Record<string, string[]> = {}
    for (const r of regions) (out[r.sido] ??= []).push(r.name)
    return out
  }, [regions])

  /** 지역을 바꾼다 — 고른 단지는 풀고, 새로 더한 지역이 있으면 지도를 그쪽으로 (fly: 검색 칸에서 고를 때만) */
  const changeAreas = (next: string[], fly: boolean) => {
    // 이 화면에 없는 지역(다른 탭에서 정해 둔 기본 지역의 비수도권 등)은 뺀다
    const valid = next.filter((p) => p in tree || regions.some((r) => pathOf(r) === p))
    const added = valid.filter((p) => !(areas ?? []).includes(p))
    setAreas(valid)
    setSelectedId(null)
    try {
      localStorage.setItem(AREAS_KEY, JSON.stringify(valid))
    } catch {
      /* 저장이 막힌 브라우저 */
    }
    if (fly && added.length > 0) {
      const last = added.at(-1)!
      setViewTarget(targetOf(last, regions))
      // 시도로 날아가면 시도를 누른 것처럼 — 아직 받지 않는다
      setSidoHold(!last.includes('>'))
    }
  }

  /**
   * 받을 시군구 — 지도를 확대했을 때(축척 2.5km/5km 이하, 시도를 눌러 맞춘 화면이 아닐 때)만, 화면에 보이는 시군구.
   * 지역 창에서 고른 지역이 있으면 그 안에서만. 넓게 볼 때는 아무것도 받지 않는다 (시도 → 시군구를 눌러 확대하면 그때부터)
   */
  const active = viewport != null && viewport.near && !sidoHold
  const codesKey = useMemo(() => {
    if (!active || !viewport || !areas) return ''
    const pool = areas.length > 0 ? regions.filter((r) => covers(areas, r)) : regions
    const [w, s, e, n] = viewport.bounds
    const { lat, lng } = viewport.center
    const dist = (r: Sigungu) => (r.lat - lat) ** 2 + (r.lng - lng) ** 2
    let visible = pool.filter((r) => r.lng >= w && r.lng <= e && r.lat >= s && r.lat <= n)
    if (visible.length === 0) {
      const nearest = [...pool].sort((a, b) => dist(a) - dist(b))[0]
      if (nearest && dist(nearest) <= NEAREST_DEG ** 2) visible = [nearest]
    }
    return [...visible]
      .sort((a, b) => dist(a) - dist(b))
      .slice(0, MAX_VISIBLE)
      .map((r) => r.code)
      .sort()
      .join(',')
  }, [active, viewport, areas, regions])
  /** 지금 받을 시군구코드 — 같은 범위면 같은 배열 (지도를 조금 움직일 때마다 다시 받지 않게) */
  const codes = useMemo(() => (codesKey ? codesKey.split(',') : []), [codesKey])

  /**
   * 시군구마다 단지를 받아 둔다 — 한 번 받은 시군구는 다시 고르면 바로. 처음 여는 시군구는 PARALLEL 곳씩 받고 받은 곳부터 지도에 띄운다.
   * 지역을 바꾸면 앞서 남은 줄은 멈춘다 (이미 받는 중인 것은 끝까지 받아 둔다)
   */
  const [byCode, setByCode] = useState<Record<string, ComplexSummary[]>>({})
  const [failed, setFailed] = useState<Record<string, unknown>>({})
  const haveRef = useRef(new Set<string>())
  const inflightRef = useRef(new Set<string>())
  const runRef = useRef(0)
  useEffect(() => {
    const run = ++runRef.current
    const queue = codes.filter((c) => !haveRef.current.has(c) && !inflightRef.current.has(c))
    const worker = async () => {
      while (run === runRef.current && queue.length > 0) {
        const code = queue.shift()!
        inflightRef.current.add(code)
        try {
          const list = await fetchComplexes(code)
          haveRef.current.add(code)
          setByCode((m) => ({ ...m, [code]: list }))
          setFailed((m) => {
            if (!(code in m)) return m
            const rest = { ...m }
            delete rest[code]
            return rest
          })
        } catch (e) {
          setFailed((m) => ({ ...m, [code]: e }))
        } finally {
          inflightRef.current.delete(code)
        }
      }
    }
    for (let i = 0; i < PARALLEL; i++) void worker()
  }, [codes])

  const complexes = useMemo(() => codes.flatMap((c) => byCode[c] ?? []), [codes, byCode])
  const doneCount = codes.filter((c) => c in byCode).length
  const failedCodes = codes.filter((c) => !(c in byCode) && c in failed)
  const loading = codes.some((c) => !(c in byCode) && !(c in failed))
  // 고른 시군구를 하나도 못 받았을 때만 오류 화면 (몇 곳만 못 받았으면 안내 줄에)
  const error = regionsError ?? (codes.length > 0 && failedCodes.length === codes.length ? failed[failedCodes[0]] : null)

  /**
   * 지도에서 시군구를 누르면 그 시군구 단지로 — 지도 판은 시(수원시) 단위라, 구가 나뉜 시는 누른 자리에서 가장 가까운 구.
   * 이미 고른 지역 안이면 그대로 (지도만 옮긴다). 시도를 누르면 지도만 그 시도로 (공매 지도처럼)
   */
  const pickRegion = (pick: IsoPick, at: LngLat) => {
    // 시도를 누르면 지도만 시도로 — 아직 받지 않는다. 시군구를 누르면 그때부터
    setSidoHold(pick.kind === 'sido')
    if (pick.kind !== 'city') return
    const exact = regions.find((r) => r.code === pick.code)
    const parts = regions.filter((r) => r.code.slice(0, 4) === pick.code.slice(0, 4) && r.name.startsWith(`${pick.name} `))
    const near = (r: Sigungu) => (r.lat - at.lat) ** 2 + (r.lng - at.lng) ** 2
    const next = exact ?? [...parts].sort((a, b) => near(a) - near(b))[0]
    if (next && !covers(areas ?? [], next)) changeAreas([pathOf(next)], false)
  }

  const items = useMemo(() => {
    const q = filters.q.trim()
    const thisYear = new Date().getFullYear()
    // 시세는 만 원, 슬라이더는 원
    const minWon = filters.minPrice ? Number(filters.minPrice) : null
    const maxWon = filters.maxPrice ? Number(filters.maxPrice) : null
    return complexes.filter((c) => {
      if (q && !c.aptNm.includes(q) && !c.umdNm.includes(q)) return false
      if (minWon != null && c.stats.price * 10_000 < minWon) return false
      if (maxWon != null && c.stats.price * 10_000 > maxWon) return false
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
  }, [complexes, filters])

  const detailCount = [filters.area, filters.age, filters.minTrades, filters.trend].filter(Boolean).length
  const selected = complexes.find((c) => c.id === selectedId) ?? null
  // 손으로 지도를 움직이면 고른 단지를 풀어 요약 카드를 닫는다 (공매 지도처럼)
  const onUserMove = useCallback(() => {
    setSelectedId(null)
    setSidoHold(false)
  }, [])

  // 구역에 마우스를 올리면 뜨는 단지 수 — 받아 둔 시군구 전부의 단지 좌표를 따로 받는다 (판을 칠하는 히트맵은 끈다: heat={false}).
  // 고른 시군구 중 받은 곳은 지금 받은 목록으로 센다 (막 처음 받은 시군구도 바로)
  const allPoints = useLoad('all', (signal) => fetchComplexPoints(signal))
  const heatPoints = useMemo(() => {
    const mineCodes = new Set(codes.filter((c) => c in byCode))
    const others = Object.entries(allPoints.data?.byRegion ?? {}).flatMap(([lawd, pts]) => (mineCodes.has(lawd) ? [] : pts))
    const mine = complexes.flatMap((c) => (c.lat != null && c.lng != null ? [[c.lng, c.lat] as [number, number]] : []))
    return [...others, ...mine]
  }, [allPoints.data, codes, byCode, complexes])

  // 검색창 아래 한 줄 안내 — 받는 중·결과 없음·건수
  // 지금 받은 시군구 이름 — "강남구", "강남구 외 3곳"
  const shown = codes.flatMap((c) => regions.filter((r) => r.code === c).map((r) => pathOf(r)))
  const where = describeRegions(shown)
  const status =
    !active
      ? '시도 → 시군구를 눌러 지도를 확대하면 그 지역 단지가 떠요'
      : codes.length === 0
        ? areas != null && areas.length > 0
          ? '이 근처에는 고른 지역이 없어요 — 지역 창에서 지역을 바꾸거나 고른 지역으로 옮겨 보세요'
          : '이 근처는 아직 실거래 단지를 보여 주지 않아요 (서울·경기·인천만)'
        : loading
        ? `실거래가를 불러오는 중…${codes.length > 1 ? ` (${doneCount}/${codes.length} 시군구)` : ''} 처음 여는 지역은 한 곳에 10초쯤 걸려요`
        : error != null
          ? null
          : [
              complexes.length > 0 && items.length === 0
                ? '조건에 맞는 단지가 없어요'
                : `${where} 단지 ${items.length.toLocaleString()}개 · 가격은 최근 6개월 실거래 중앙값`,
              failedCodes.length > 0 ? `${failedCodes.length}곳은 못 받았어요` : '',
            ]
              .filter(Boolean)
              .join(' · ')

  // 지도 중심 — 고른 단지가 있으면 그 단지, 아니면 검색 칸에서 마지막으로 더한 지역 (처음에는 수도권 가운데)
  const fallback = regions.length > 0 ? { lat: regions.reduce((s, r) => s + r.lat, 0) / regions.length, lng: regions.reduce((s, r) => s + r.lng, 0) / regions.length, zoom: 9 } : null
  const view = viewTarget ?? fallback

  return (
    // 화면 가득 — 위 메뉴 줄을 뺀 나머지가 모두 지도 (높이는 위에서 잰다. 재기 전에는 57px 로)
    <div ref={pageRef} className={`relative h-[calc(100dvh-57px)] overflow-hidden text-neutral-900 dark:text-neutral-100 ${ISO_MAP_BG}`}>
      <h1 className="sr-only">아파트 시세</h1>
      {view && (
        <ComplexMap
          ref={mapControls}
          externalControls
          nearDetail
          complexes={items}
          heatPoints={heatPoints}
          heat={false}
          center={selected?.lat != null && selected.lng != null ? { lat: selected.lat, lng: selected.lng } : view}
          selectedId={selectedId}
          onSelect={setSelectedId}
          startWide
          onRegionClick={pickRegion}
          centerZoom={selected ? 16 : view.zoom}
          onUserMove={onUserMove}
          onViewport={setViewport}
          // 왼쪽 위는 검색창·요약 카드 자리 — 구역 이름표는 왼쪽 아래 축척 위로
          hoverTagClassName="absolute bottom-12 left-3 z-40"
        />
      )}

      {/* 지도 위 — 가운데 검색창, 그 아래 안내 한 줄, 왼쪽에 고른 단지 요약. 빈 자리는 지도를 그대로 누르고 끌 수 있게 */}
      {/* 오른쪽 위 — 화면이 좁아 검색창이 오른쪽 끝까지 오면 검색창이 이 자리(오른쪽 여백)를 비운다 */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-50 flex flex-col gap-2 p-3 pr-16 sm:p-4 sm:pr-[72px] min-[1040px]:pr-4">
        <div className="pointer-events-auto mx-auto w-full max-w-4xl">
          <SearchPanel
            floating
            label="아파트 단지 검색"
            region={
              // 임대·공매와 같은 지역 창 — 시도 통째 또는 시군구 여러 곳 (실거래는 시군구 단위라 읍면동 칸은 없다)
              <RegionMultiPicker
                regions={tree}
                depth={2}
                value={areas ?? []}
                onChange={(next) => changeAreas(next, true)}
                emptyHint="지역을 고르면 그 지역 단지가 지도에 떠요"
              />
            }
            second={
              // 공매와 같은 가격 슬라이더 — 최근 6개월 실거래 중앙값
              <PriceRangePicker
                title="시세 (최근 6개월 실거래 중앙값)"
                min={filters.minPrice}
                max={filters.maxPrice}
                onChange={(range) => update(range)}
              />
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
      {/* 지도 설정 — 검색창 밖 오른쪽 위, 검색창 버튼과 같은 높이 (검색창 안쪽 여백 10px 만큼 내린다). 누르면 확대·축소·2D·노선도가 아래로 */}
      <div className="absolute top-[22px] right-3 z-50 rounded-lg shadow-lg sm:top-[26px] sm:right-4">
        <MapToolsMenu controls={mapControls} />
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
