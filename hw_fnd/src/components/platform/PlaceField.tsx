import { useRef, useState } from 'react'
import { type ComplexAt, type Spot, complexesAt } from '../../api/platform'
import { ComplexField, FieldGroup } from './Fields'
import { MapPickModal } from './MapPickModal'
import { SpotSearch } from './SpotSearch'
import { mutedText, smallButton } from './styles'

export interface PlacePatch {
  complexId?: string | null
  complexName?: string | null
  address?: string | null
  buildYear?: number
}

/**
 * 집 자리 고르기 — 주거 형태와 상관없이 주소·건물 이름을 검색하거나 지도에서 누른다.
 * 아파트는 단지 이름으로도 찾고, 고른 자리의 지번에 단지가 하나면 바로 잇는다 (실거래 시세가 이어지게)
 */
export function PlaceField({
  apartment,
  complex,
  address,
  required,
  onChange,
}: {
  apartment: boolean
  complex: { id: string; name: string } | null
  address: string | null
  required?: boolean
  onChange: (patch: PlacePatch) => void
}) {
  const [mapOpen, setMapOpen] = useState(false)
  /** 지번이 달라 바로 잇지 못한 가까운 단지들 */
  const [near, setNear] = useState<ComplexAt[]>([])
  /** 늦게 온 답이 새로 고른 자리를 덮지 않게 */
  const turn = useRef(0)

  const link = (c: ComplexAt) => {
    setNear([])
    onChange({ complexId: c.id, complexName: c.aptNm, ...(c.buildYear ? { buildYear: c.buildYear } : {}) })
  }

  const pick = async (spot: Spot) => {
    const mine = ++turn.current
    setMapOpen(false)
    setNear([])
    onChange({ complexId: null, complexName: null, address: spot.road ?? spot.jibun })
    if (!apartment || !spot.jibun) return
    // 단지를 못 찾아도 주소는 골라졌다
    const found = await complexesAt(spot.jibun, spot.lat, spot.lng).catch(() => [])
    if (mine !== turn.current) return
    const same = found.filter((c) => c.sameLot)
    if (same.length === 1) link(same[0])
    else setNear(found)
  }

  return (
    <>
      {apartment && (
        <ComplexField
          picked={complex}
          onPick={(hit) => {
            turn.current++
            setNear([])
            // 앞서 적은 주소가 남으면 단지 주소 대신 저장된다 — 비운다
            onChange({ complexId: hit?.id ?? null, complexName: hit?.aptNm ?? null, address: null, ...(hit?.buildYear ? { buildYear: hit.buildYear } : {}) })
          }}
        />
      )}
      {!complex && (
        <FieldGroup label="주소" required={required} hint="검색해서 고르거나 지도에서 눌러 고를 수 있어요. 직접 적어도 돼요.">
          <div className="flex flex-wrap items-start gap-2">
            <div className="flex min-w-56 flex-1">
              <SpotSearch
                value={address}
                required={required}
                onType={(text) => {
                  turn.current++
                  setNear([])
                  onChange({ address: text })
                }}
                onPick={pick}
              />
            </div>
            <button type="button" className={`${smallButton} h-10 shrink-0`} onClick={() => setMapOpen(true)}>
              지도에서 고르기
            </button>
          </div>
          {apartment && near.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className={mutedText}>이 근처 단지:</span>
              {near.map((c) => (
                <button key={c.id} type="button" className={smallButton} onClick={() => link(c)}>
                  {c.aptNm}
                </button>
              ))}
            </div>
          )}
        </FieldGroup>
      )}
      {mapOpen && <MapPickModal start={address} onPick={pick} onClose={() => setMapOpen(false)} />}
    </>
  )
}
