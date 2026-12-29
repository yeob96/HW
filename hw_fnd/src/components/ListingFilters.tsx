import { type ReactNode, useState } from 'react'
import type { ListingQuery, PropertyType } from '../api/platform'
import { type ListingPatch, listingDetailCount } from '../utils/listingQuery'
import { PROPERTY_LABEL } from '../utils/platformText'
import { CheckOption, Chip, ChipGroup, SearchPanel } from './ListTemplate'
import { PriceRangePicker } from './PriceRangePicker'
import { MoneyField, NumberField } from './platform/Fields'

/** 중개 매물 검색 칸 — 목록 위의 칸과, 지도 위에 떠 있는 창(floating)이 같이 쓴다. 매매·전세·월세는 검색 칸 밖의 단추로 고른다 */
export function ListingSearch({ floating = false, region, query, update, onReset }: { floating?: boolean; region: ReactNode; query: ListingQuery; update: (patch: ListingPatch) => void; onReset: () => void }) {
  const [open, setOpen] = useState(false)
  const rent = query.tradeType === 'MONTHLY'
  return (
    <SearchPanel
      floating={floating}
      label="중개 매물 검색"
      region={region}
      second={
        <PriceRangePicker
          title={query.tradeType === 'SALE' ? '매매가' : query.tradeType ? '보증금' : '매매가 (보증금은 전세·월세를 고르면)'}
          min={query.priceMin == null ? '' : String(query.priceMin)}
          max={query.priceMax == null ? '' : String(query.priceMax)}
          onChange={({ minPrice, maxPrice }) => update({ priceMin: minPrice, priceMax: maxPrice })}
        />
      }
      query={query.q ?? ''}
      onQuery={(q) => update({ q })}
      placeholder="단지 이름, 동네"
      detailCount={listingDetailCount(query)}
      detailOpen={open}
      onDetailToggle={() => setOpen((v) => !v)}
      onReset={onReset}
      detail={
        <div className="space-y-3">
          <ChipGroup label="종류">
            <Chip active={!query.propertyType} onClick={() => update({ propertyType: null })}>
              전체
            </Chip>
            {(Object.keys(PROPERTY_LABEL) as PropertyType[]).map((t) => (
              <Chip key={t} active={query.propertyType === t} onClick={() => update({ propertyType: t })}>
                {PROPERTY_LABEL[t]}
              </Chip>
            ))}
          </ChipGroup>
          <div className="grid grid-cols-2 gap-2 @xl:grid-cols-4">
            <NumberField label="최소 면적" unit="㎡" value={query.areaMin ?? null} onChange={(v) => update({ areaMin: v })} />
            <NumberField label="최대 면적" unit="㎡" value={query.areaMax ?? null} onChange={(v) => update({ areaMax: v })} />
            <NumberField label="방 수" unit="개↑" integer value={query.roomsMin ?? null} onChange={(v) => update({ roomsMin: v })} />
            {rent && <MoneyField label="최대 월세" value={query.rentMax ?? null} onChange={(v) => update({ rentMax: v })} />}
          </div>
          <CheckOption checked={query.postedAs === 'OWNER'} onChange={(v) => update({ postedAs: v ? 'OWNER' : null })}>
            집주인이 직접 올린 매물만
          </CheckOption>
        </div>
      }
    />
  )
}
