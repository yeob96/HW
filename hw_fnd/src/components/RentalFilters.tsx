import { type ReactNode, useState } from 'react'
import { EMPTY_RENTAL, type RentalFilters, STATUS_OPTIONS, rentalDetailCount } from '../utils/rentalFilters'
import { rentalTypeTone } from '../utils/rentalTone'
import { type RentalOptions, defaultRentalFilters } from '../utils/useRentals'
import { EligibilityFilter } from './EligibilityFilter'
import { ToneChip } from './EventCalendar'
import { CheckOption, Chip, ChipGroup, LabeledSelect, SearchPanel } from './ListTemplate'
import { MultiSelectField } from './MultiSelectField'

/**
 * 임대 공고 검색 칸 — 달력·목록 위의 칸과, 지도 위에 떠 있는 창(floating)이 같이 쓴다.
 * 지도에서는 검색 칸이 지도를 덜 가리게 '신청 가능한 공고만'과 공급 유형을 상세검색 안에 넣고, 민간·공공은 검색창 아래 단추로 고른다
 */
export function RentalSearch({
  floating = false,
  region,
  filters,
  setFilters,
  options: { typeCounts, suppliers, verdictCounts },
}: {
  floating?: boolean
  region: ReactNode
  filters: RentalFilters
  setFilters: (next: (f: RentalFilters) => RentalFilters) => void
  options: RentalOptions
}) {
  const [open, setOpen] = useState(false)
  const update = (patch: Partial<RentalFilters>) => setFilters((f) => ({ ...f, ...patch }))
  const { kinds } = filters
  const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v])

  const main = (
    <div className="space-y-2.5">
      <EligibilityFilter counts={verdictCounts} />
      {(kinds.public || kinds.private) && (
        <ChipGroup label="공급 유형">
          <Chip active={filters.types.length === 0} onClick={() => update({ types: [] })}>
            전체
          </Chip>
          {typeCounts.map(([t, count]) => (
            <ToneChip
              key={t}
              tone={rentalTypeTone(t)}
              disabled={count === 0 && !filters.types.includes(t)}
              title={count === 0 ? '지금 받은 공고가 없어요' : `${count}건`}
              active={filters.types.includes(t)}
              onClick={() => update({ types: toggle(filters.types, t) })}
            >
              {t}
            </ToneChip>
          ))}
        </ChipGroup>
      )}
    </div>
  )

  return (
    <SearchPanel
      floating={floating}
      label="임대주택 공고 검색"
      region={region}
      second={<MultiSelectField label="공고 상태" allLabel={floating ? '상태 전체' : '공고 상태 전체'} options={STATUS_OPTIONS} value={filters.statuses} onChange={(statuses) => update({ statuses })} />}
      query={filters.q}
      onQuery={(q) => update({ q })}
      placeholder={floating ? '공고명·주소·단지' : '공고명·주소 (예: 행복주택, 하남)'}
      detailCount={rentalDetailCount(filters) + Number(floating ? filters.types.length > 0 : !(kinds.private && kinds.public))}
      detailOpen={open}
      onDetailToggle={() => setOpen((v) => !v)}
      onReset={() => setFilters(() => (floating ? EMPTY_RENTAL : defaultRentalFilters()))}
      always={floating ? undefined : main}
      detail={
        <div className="space-y-3">
          {floating ? (
            main
          ) : (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <span className="text-xs font-medium text-neutral-500 dark:text-neutral-400">공급 주체</span>
              <CheckOption checked={kinds.private} onChange={(v) => update({ kinds: { ...kinds, private: v } })}>
                민간 임대
              </CheckOption>
              <CheckOption checked={kinds.public} onChange={(v) => update({ kinds: { ...kinds, public: v } })}>
                공공 임대
              </CheckOption>
            </div>
          )}
          {suppliers.length > 1 && (
            <ChipGroup label="공급 기관">
              <Chip active={filters.suppliers.length === 0} onClick={() => update({ suppliers: [] })}>
                전체
              </Chip>
              {suppliers.map((t) => (
                <Chip key={t} active={filters.suppliers.includes(t)} onClick={() => update({ suppliers: toggle(filters.suppliers, t) })}>
                  {t}
                </Chip>
              ))}
            </ChipGroup>
          )}
          <div className="grid grid-cols-2 gap-2 @lg:grid-cols-3 @3xl:grid-cols-5">
            <LabeledSelect label="접수 마감일" value={filters.closeWithin} onChange={(v) => update({ closeWithin: v })}>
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
          <div className="flex flex-wrap gap-x-4 gap-y-2">
            <CheckOption checked={filters.hideClosed} onChange={(hideClosed) => update({ hideClosed })}>
              마감된 공고 빼기
            </CheckOption>
            <CheckOption checked={filters.hideOngoing} onChange={(hideOngoing) => update({ hideOngoing })}>
              상시·수시 모집 제외 <span className="text-xs text-neutral-400">(접수 기간 두 달 넘게)</span>
            </CheckOption>
          </div>
        </div>
      }
    />
  )
}
