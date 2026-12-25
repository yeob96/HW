import { useMemo } from 'react'
import { fetchComplex } from '../api/client'
import type { AssetProperty } from '../api/platform'
import { type HomeCompare, compareHome, contractOf, myPrice } from './contractPrice'
import { useLoad } from './useLoad'

/** 현거주지를 그 단지의 최근 실거래와 견준다. 아파트 단지·평형·계약 금액을 모두 알 때만 — 받는 중이거나 모르면 null */
export function useHomeCompare(home: AssetProperty | null): HomeCompare | null {
  const comparable = !!home?.complexId && home.areaM2 != null && contractOf(home.tenure) != null && myPrice(home) != null
  const { data, loading } = useLoad(comparable ? home.complexId : null, (signal) => fetchComplex(home!.complexId!, signal))
  return useMemo(() => (comparable && !loading && data && data.complex.id === home.complexId ? compareHome(home, data) : null), [comparable, loading, data, home])
}
