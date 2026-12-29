import { type ReactNode, useState } from 'react'
import { EMPTY_PRESALE, HH_LAST, HOUSEHOLD_STEPS, type PresaleFilters, STAGE_OPTIONS, presaleDetailCount } from '../utils/presaleFilters'
import { type PresaleOptions, defaultPresaleFilters } from '../utils/usePresales'
import { EligibilityFilter } from './EligibilityFilter'
import { CheckOption, Chip, ChipGroup, LabeledRange, LabeledSelect, SearchPanel } from './ListTemplate'
import { MultiSelectField } from './MultiSelectField'
import { PriceRangePicker } from './PriceRangePicker'
import { StepRangePicker } from './StepRangePicker'

/**
 * 분양 공고 검색 칸 — 달력·목록 위의 칸과, 지도 위에 떠 있는 창(floating)이 같이 쓴다.
 * 지도에서는 '신청 가능한 공고만'을 상세검색 안에 넣고, 민간·공공은 검색창 아래 단추로 고른다
 */
export function PresaleSearch({
  floating = false,
  region,
  filters,
  setFilters,
  options: { houseTypes, verdictCounts },
}: {
  floating?: boolean
  region: ReactNode
  filters: PresaleFilters
  setFilters: (next: (f: PresaleFilters) => PresaleFilters) => void
  options: PresaleOptions
}) {
  const [open, setOpen] = useState(false)
  const update = (patch: Partial<PresaleFilters>) => setFilters((f) => ({ ...f, ...patch }))
  const { kinds } = filters

  return (
    <SearchPanel
      floating={floating}
      label="분양 공고 검색"
      region={region}
      second={<MultiSelectField label="청약 상태" allLabel={floating ? '상태 전체' : '청약 상태 전체'} options={STAGE_OPTIONS} value={filters.stages} onChange={(stages) => update({ stages })} />}
      query={filters.q}
      onQuery={(q) => update({ q })}
      placeholder="단지명·주소·시공사"
      detailCount={presaleDetailCount(filters) + Number(!floating && !(kinds.private && kinds.public))}
      detailOpen={open}
      onDetailToggle={() => setOpen((v) => !v)}
      onReset={() => setFilters(() => (floating ? EMPTY_PRESALE : defaultPresaleFilters()))}
      always={floating ? undefined : <EligibilityFilter counts={verdictCounts} />}
      detail={
        <div className="space-y-3">
          {floating ? (
            <EligibilityFilter counts={verdictCounts} />
          ) : (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <span className="text-xs font-medium text-neutral-500 dark:text-neutral-400">공급 주체</span>
              <CheckOption checked={kinds.private} onChange={(v) => update({ kinds: { ...kinds, private: v } })}>
                민간 분양
              </CheckOption>
              <CheckOption checked={kinds.public} onChange={(v) => update({ kinds: { ...kinds, public: v } })}>
                공공 분양
              </CheckOption>
            </div>
          )}
          <ChipGroup label="주택 구분">
            <Chip active={filters.houseTypes.length === 0} onClick={() => update({ houseTypes: [] })}>
              전체
            </Chip>
            {houseTypes.map((t) => (
              <Chip
                key={t}
                active={filters.houseTypes.includes(t)}
                onClick={() => update({ houseTypes: filters.houseTypes.includes(t) ? filters.houseTypes.filter((x) => x !== t) : [...filters.houseTypes, t] })}
              >
                {t}
              </Chip>
            ))}
          </ChipGroup>
          <div className="grid grid-cols-2 gap-2 @xl:grid-cols-4">
            <LabeledRange label="분양가">
              <PriceRangePicker compact title="분양가 (주택형별 최고가)" min={filters.minPrice} max={filters.maxPrice} onChange={(range) => update(range)} />
            </LabeledRange>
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
  )
}

function householdLabel(lo: number, hi: number) {
  if (lo === 0 && hi >= HH_LAST) return '전체'
  const n = (i: number) => HOUSEHOLD_STEPS[i].toLocaleString()
  if (lo === 0) return `${n(hi)}세대 이하`
  if (hi >= HH_LAST) return `${n(lo)}세대 이상`
  return `${n(lo)}~${n(hi)}세대`
}
