import type { AssetItem, AssetProperty } from '../api/platform'
import { BASIS_LABEL, PROPERTY_LABEL, areaText, signedWon } from './platformText'

/** 부동산 관리 화면의 글 */

/** 종류 · 주소 · 면적 — 이름이 곧 주소면 한 번만 */
export const placeLine = (p: AssetProperty): string => [PROPERTY_LABEL[p.propertyType], p.address === p.name ? null : p.address, areaText(p.areaM2)].filter(Boolean).join(' · ')

/** '한 달에 나가는 돈' — 받는 월세가 더 많으면 '들어오는 돈' */
export const monthlyLabel = (net: number): string => (net < 0 ? '한 달에 들어오는 돈' : '한 달에 나가는 돈')

/** 시세를 어떻게 알았는지, 모르면 무엇을 하면 되는지 */
export const basisNote = (i: AssetItem): string =>
  i.value != null ? BASIS_LABEL[i.valueBasis] : i.property.propertyType === 'APT' ? '단지와 면적을 고르면 실거래로 어림해요' : '시세를 직접 적으면 순자산에 들어가요'

/** 순자산 한 줄 — 값에서 갚고 돌려줄 돈을 뺀 것 */
export function equityText(i: AssetItem): string | null {
  return i.equity == null || i.liability === 0 ? null : signedWon(i.equity)
}
