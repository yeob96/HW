import { useMemo } from 'react'
import { fetchComplex } from '../api/client'
import type { AssetProperty } from '../api/platform'
import { type HomeCompare, compareHome, compareHouse, contractOf, myPrice } from './contractPrice'
import { useHouseDeals } from './useHouseDeals'
import { useLoad } from './useLoad'

/**
 * 현거주지를 최근 실거래와 견준다. 아파트는 그 단지, 빌라·오피스텔은 주소 주변.
 * 평형·계약 금액을 모르거나 받는 중이면 null
 */
export function useHomeCompare(home: AssetProperty | null): HomeCompare | null {
  const contract = home ? contractOf(home.tenure) : null
  const known = !!home && home.areaM2 != null && contract != null && myPrice(home) != null
  const complexId = known && home.propertyType === 'APT' ? home.complexId : null
  const { data, loading } = useLoad(complexId, (signal) => fetchComplex(complexId!, signal))
  const house = useHouseDeals(known ? home.propertyType : undefined, home?.address, contract)
  return useMemo(() => {
    if (!known) return null
    if (house.data) return compareHouse(home, house.data)
    return complexId && !loading && data && data.complex.id === complexId ? compareHome(home, data) : null
  }, [known, home, house.data, complexId, loading, data])
}
