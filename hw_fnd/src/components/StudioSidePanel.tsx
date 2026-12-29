import { formatDate } from '../utils/format'
import { outsideLinks } from '../utils/outsideLinks'
import { STUDIO_KIND, type StudioPlace, buildingName, studioPrice } from '../utils/studio'
import { BrandMark } from './BrandMark'
import { DetailSection } from './DetailParts'
import { InfoTip } from './InfoTip'
import { PanelChip, PanelChips, PanelCommute, PanelPrice, PlacePanel } from './PlacePanel'
import type { PlacePanelProps, Placed } from './PlaceMapScreen'

/** 창에 보일 최근 계약 수 */
const SHOWN = 8

/** 원룸 지도에서 건물을 누르면 뜨는 창 — 그 건물의 최근 계약과, 지금 나온 방을 찾을 곳 */
export function StudioSidePanel({ place, placed, ...panel }: PlacePanelProps & { place: StudioPlace | null; placed?: Placed }) {
  const b = place?.building
  const at = panel.point
  return (
    <PlacePanel
      {...panel}
      noun="건물 창"
      placed={placed}
      name={b ? buildingName(b) : '건물'}
      favorite={null}
      next={{ label: '계약 전에 확인할 것', to: '/ready/home?trade=MONTHLY' }}
      address={b?.address ?? null}
      loading={false}
      error={null}
      gone="지금 조건에는 없는 건물이에요"
      {...(b?.kind === 'APT' && { href: `/apt/${encodeURIComponent(b.id.slice(4))}`, hrefLabel: '단지 자세히 보기' })}
    >
      {place && b && (
        <>
          <PanelChips>
            <PanelChip>{STUDIO_KIND[b.kind]}</PanelChip>
            {b.buildYear && <PanelChip>{b.buildYear}년 준공</PanelChip>}
            <PanelChip>최근 6개월 계약 {place.deals.length}건</PanelChip>
          </PanelChips>
          <PanelPrice
            label="보통 이 값에 계약해요"
            price={studioPrice(place.typical)}
            lines={[
              <span key="area" className="inline-flex items-center gap-1.5">
                전용 {Number(place.typical.area.toFixed(1))}㎡
                <InfoTip label="보통 값을 고른 방법" place="top-full left-1/2 mt-1.5 -translate-x-1/2">
                  보증금을 월세로 바꿔 견줬을 때 가운데인 실제 계약이에요. 국토교통부 실거래가 자료예요.
                </InfoTip>
              </span>,
            ]}
          />
          {at && (
            <DetailSection title="지금 나온 방 찾기">
              <ul className="grid grid-cols-2 gap-2">
                {outsideLinks({ query: `${b.umdNm} ${buildingName(b)}`, address: b.address, lat: at.lat, lng: at.lng, type: b.kind === 'RH' ? 'VILLA' : b.kind })
                  .filter((l) => l.brand !== 'hogang')
                  .map((l) => (
                    <li key={l.brand}>
                      <a href={l.href} target="_blank" rel="noopener noreferrer" aria-label={`${l.name}에서 보기`} className="flex h-10 items-center justify-center gap-1.5 rounded-lg border border-neutral-200 text-xs font-medium transition-colors hover:border-neutral-400 dark:border-neutral-700 dark:hover:border-neutral-500">
                        <BrandMark brand={l.brand} />
                        <span>{l.name}</span>
                      </a>
                    </li>
                  ))}
              </ul>
            </DetailSection>
          )}
          <DetailSection title="최근 계약">
            <ul className="divide-y divide-neutral-500/15 text-sm">
              {place.deals.slice(0, SHOWN).map((d, i) => (
                <li key={i} className="flex flex-wrap items-baseline justify-between gap-x-3 py-2">
                  <span className="font-semibold tabular-nums">{studioPrice(d)}</span>
                  <span className="text-xs text-neutral-500 tabular-nums dark:text-neutral-400">{[`${Number(d.area.toFixed(1))}㎡`, d.floor != null && `${d.floor}층`, formatDate(d.dealDate)].filter(Boolean).join(' · ')}</span>
                </li>
              ))}
            </ul>
          </DetailSection>
          <PanelCommute name={buildingName(b)} point={at} />
        </>
      )}
    </PlacePanel>
  )
}
