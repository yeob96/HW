import { useEffect, useMemo, useState } from 'react'
import { fetchStudioRents } from '../api/platform'
import { InfoTip } from '../components/InfoTip'
import { Chip, ChipGroup, SearchPanel } from '../components/ListTemplate'
import { MapKindSwitch } from '../components/MapStageParts'
import { PlaceMapScreen, type PlaceRow } from '../components/PlaceMapScreen'
import { StudioSidePanel } from '../components/StudioSidePanel'
import { StepRangePicker } from '../components/StepRangePicker'
import { AREA_CAPS, DEPOSIT_CAPS, NO_FILTER, RENT_STEPS, STUDIO_KIND, STUDIO_SORTS, type StudioFilter, type StudioPlace, studioDetailCount, studioNarrowed, studioPin, studioPlaces, studioPrice, typicalDeal } from '../utils/studio'
import { isEnglish } from '../store/langStore'
import { useLoad } from '../utils/useLoad'

const LAST = RENT_STEPS.length - 1
/** 건물 자리를 이어서 찾는 횟수 — 처음 여는 구는 한 번에 다 찾지 못한다 */
const ROUNDS = 8
const capText = (v: number) => (v >= 10_000 ? `${v / 10_000}억 이하` : `${v.toLocaleString('ko-KR')}만 이하`)

/** 원룸·오피스텔 월세 — 시군구를 고르면 그곳의 작은 집 전월세 실거래를 건물마다 지도에 올린다 */
export function StudioPage() {
  const [filter, setFilter] = useState<StudioFilter>(NO_FILTER)
  const [detail, setDetail] = useState(false)
  const [at, setAt] = useState<{ code: string | null; round: number }>({ code: null, round: 0 })
  const { code, round } = at
  const { data, loading, error } = useLoad(code && `${code}|${round}`, async (signal) => ({ code, rents: await fetchStudioRents(code!, signal) }))
  const rents = data && data.code === code ? data.rents : undefined
  const pending = loading ? 0 : (rents?.pending ?? 0)
  useEffect(() => {
    if (pending === 0 || round >= ROUNDS) return
    const timer = setTimeout(() => setAt((v) => ({ ...v, round: v.round + 1 })), 500)
    return () => clearTimeout(timer)
  }, [pending, round])

  const places = useMemo(() => rents && studioPlaces(rents.buildings, filter), [rents, filter])
  const set = (patch: Partial<StudioFilter>) => setFilter((f) => ({ ...f, ...patch }))
  const step = (v: number | null, none: number) => (v == null ? none : Math.max(0, (RENT_STEPS as readonly number[]).indexOf(v)))
  const monthly = filter.trade === 'MONTHLY'
  const rentText = (lo: number, hi: number) => (lo === 0 && hi === LAST ? '전체' : lo === 0 ? `${RENT_STEPS[hi]}만 이하` : hi === LAST ? `${RENT_STEPS[lo]}만 이상` : `${RENT_STEPS[lo]}~${RENT_STEPS[hi]}만`)

  const row = (p: StudioPlace): PlaceRow => ({
    price: studioPrice(p.typical),
    sub: [p.building.umdNm, STUDIO_KIND[p.building.kind], `${Number(p.typical.area.toFixed(1))}㎡`, p.building.buildYear && `${p.building.buildYear}년`].filter(Boolean).join(' · '),
    note: `${p.deals.length}건`,
    pin: studioPin(p.typical),
  })

  return (
    <PlaceMapScreen
      tab="studio"
      title="원룸·오피스텔 월세"
      kind="LISTING"
      unit="곳"
      places={places}
      loading={loading && !rents}
      error={error}
      onCity={(next) => setAt((v) => (v.code === next ? v : { code: next, round: 0 }))}
      summary="작은 집의 실제 월세"
      empty={studioNarrowed(filter) ? '조건에 맞는 계약이 없어요. 조건을 넓혀 보세요' : (rents?.message ?? '최근 6개월 안에 신고된 계약이 없어요')}
      search={(region) => (
        <SearchPanel
          floating
          label="원룸 검색"
          region={region}
          second={
            <StepRangePicker
              title={monthly ? '월세' : '월세 (전세는 월세가 없어요)'}
              prefix={isEnglish() ? 'Rent' : '월세'}
              lo={step(filter.rentMin, 0)}
              hi={step(filter.rentMax, LAST)}
              last={LAST}
              ticks={[0, 5, 9, LAST]}
              formatTick={(i) => (i === LAST ? '200만+' : i === 0 ? '0' : `${RENT_STEPS[i]}만`)}
              rangeLabel={rentText}
              minText={(lo) => (lo === 0 ? '최소 없음' : `최소 ${RENT_STEPS[lo]}만원`)}
              maxText={(hi) => (hi === LAST ? '최대 없음' : `최대 ${RENT_STEPS[hi]}만원`)}
              labelMin="최소 월세"
              labelMax="최대 월세"
              onApply={(lo, hi) => set({ rentMin: lo === 0 ? null : RENT_STEPS[lo], rentMax: hi === LAST ? null : RENT_STEPS[hi] })}
            />
          }
          query={filter.q}
          onQuery={(q) => set({ q })}
          placeholder="건물 이름, 동네"
          detailCount={studioDetailCount(filter)}
          detailOpen={detail}
          onDetailToggle={() => setDetail((v) => !v)}
          onReset={() => setFilter({ ...NO_FILTER, trade: filter.trade })}
          detail={
            <div className="space-y-3">
              <ChipGroup label="종류">
                <Chip active={filter.kind == null} onClick={() => set({ kind: null })}>
                  전체
                </Chip>
                {(Object.keys(STUDIO_KIND) as (keyof typeof STUDIO_KIND)[]).map((k) => (
                  <Chip key={k} active={filter.kind === k} onClick={() => set({ kind: k })}>
                    {STUDIO_KIND[k]}
                  </Chip>
                ))}
              </ChipGroup>
              <ChipGroup label="보증금">
                <Chip active={filter.depositMax == null} onClick={() => set({ depositMax: null })}>
                  전체
                </Chip>
                {DEPOSIT_CAPS.map((v) => (
                  <Chip key={v} active={filter.depositMax === v} onClick={() => set({ depositMax: v })}>
                    {capText(v)}
                  </Chip>
                ))}
              </ChipGroup>
              <ChipGroup label="전용면적">
                <Chip active={filter.areaMax == null} onClick={() => set({ areaMax: null })}>
                  40㎡ 이하
                </Chip>
                {AREA_CAPS.map((v) => (
                  <Chip key={v} active={filter.areaMax === v} onClick={() => set({ areaMax: v })}>
                    {`${v}㎡ 이하`}
                  </Chip>
                ))}
              </ChipGroup>
            </div>
          }
        />
      )}
      lead={(closeItem) => (
        <MapKindSwitch<StudioFilter['trade']>
          label="거래 방식"
          kinds={[
            ['MONTHLY', '월세'],
            ['JEONSE', '전세'],
          ]}
          value={filter.trade}
          onChange={(trade) => {
            closeItem()
            set({ trade, rentMin: null, rentMax: null, depositMax: null })
          }}
        />
      )}
      sorts={STUDIO_SORTS}
      row={row}
      head={(shown) => <Usual shown={shown} message={rents?.message ?? null} finding={rents?.pending ?? 0} />}
      panel={(item, props) => <StudioSidePanel key={item.id} place={places?.find((p) => p.id === item.id) ?? null} placed={item.placed} {...props} />}
    />
  )
}

/** 목록 맨 위 — 보고 있는 지역의 보통 값 */
function Usual({ shown, message, finding }: { shown: readonly StudioPlace[]; message: string | null; finding: number }) {
  const deals = shown.flatMap((p) => p.deals)
  const usual = typicalDeal(deals)
  if (!usual) return null
  return (
    <div className="border-b border-neutral-500/20 px-3 py-2">
      <p className="flex items-center gap-1.5 text-[11px] text-neutral-500 dark:text-neutral-400">
        이 지역의 보통 값
        <InfoTip label="어떤 자료인지" place="top-full left-1/2 mt-1.5 -translate-x-1/2">
          최근 6개월에 신고된 전용 40㎡ 이하 집의 계약 {deals.length.toLocaleString()}건이에요. 다가구 원룸은 지번이 공개되지 않아 빠져 있어요. 국토교통부 실거래가 자료예요.
        </InfoTip>
      </p>
      <p className="text-sm font-bold text-orange-600 tabular-nums dark:text-orange-400">{studioPrice(usual)}</p>
      {finding > 0 && <p className="text-[11px] text-neutral-500 dark:text-neutral-400">건물 자리를 찾는 중이에요. 지도에 차례로 떠요.</p>}
      {message && <p className="text-[11px] break-keep text-neutral-500 dark:text-neutral-400">{message}</p>}
    </div>
  )
}
