import type { SellerStatus } from '../api/client'

/** 광고를 켜는 스위치 — 아직 광고를 싣지 않아 꺼 둔다. 켤 때 .env 에 VITE_ADS=on */
export const ADS_ON = import.meta.env?.VITE_ADS === 'on'

/** 이 사람에게 광고를 보일지 — 사무소와 사업자등록번호가 모두 확인된 중개사에게는 보이지 않는다 */
export function showsAds(seller: SellerStatus | null | undefined, on: boolean = ADS_ON): boolean {
  return on && !seller?.adFree
}
