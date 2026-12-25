import { type HouseDeals, fetchHouseDeals } from '../api/platform'
import type { Contract } from './contractPrice'
import { useLoad } from './useLoad'

/** 빌라·오피스텔 주소 주변의 실거래. 그 밖의 주거 형태거나 주소·계약을 모르면 부르지 않는다. delayMs 는 주소를 치는 동안 기다리기 */
export function useHouseDeals(type: string | undefined, address: string | null | undefined, contract: Contract | null, delayMs = 0): { data: HouseDeals | null; loading: boolean } {
  const word = address?.trim() ?? ''
  const house = type === 'VILLA' || type === 'OFFI' ? type : null
  const rent = contract !== 'trade'
  const key = house && contract && word.length >= 2 ? `${house}|${rent}|${word}` : null
  const load = useLoad(key, (signal) => fetchHouseDeals(house!, word, rent, signal), delayMs)
  // 조건을 바꾼 직후의 옛 결과는 쓰지 않는다
  return { data: key && !load.loading && !load.error ? (load.data ?? null) : null, loading: load.loading }
}
