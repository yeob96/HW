import type { PropertyType } from '../api/platform'
import { regionOf } from './noticePlaces.ts'

/** 같은 자리를 다른 부동산·지도 서비스에서 보기 — 호갱노노·네이버지도는 이름으로 찾고, 직방·다방은 좌표로, 당근은 동네 이름으로 연다 */

export type OutsideBrand = 'hogang' | 'naver' | 'daangn' | 'zigbang' | 'dabang'

export interface OutsidePlace {
  /** 검색어 — 아파트는 "가락동 헬리오시티" 처럼 동과 단지명 */
  query: string
  address: string | null
  lat: number
  lng: number
  /** 물건 종류 — 직방·다방은 종류마다 지도가 따로다. 모르면 아파트 */
  type?: PropertyType
}

const ZIGBANG: Partial<Record<PropertyType, string>> = { OFFI: 'officetel', VILLA: 'villa', HOUSE: 'villa' }
const DABANG: Partial<Record<PropertyType, string>> = { OFFI: 'officetel', VILLA: 'house', HOUSE: 'house' }

export function outsideLinks({ query, address, lat, lng, type = 'APT' }: OutsidePlace): { brand: OutsideBrand; name: string; href: string }[] {
  const q = encodeURIComponent(query)
  const [y, x] = [lat.toFixed(6), lng.toFixed(6)]
  return [
    { brand: 'hogang', name: '호갱노노', href: `https://hogangnono.com/search?q=${q}` },
    { brand: 'naver', name: '네이버지도', href: `https://map.naver.com/p/search/${q}` },
    { brand: 'daangn', name: '당근마켓', href: daangnLink(address) },
    // 직방의 배율은 카카오지도처럼 작을수록 가깝다
    { brand: 'zigbang', name: '직방', href: `https://www.zigbang.com/home/${ZIGBANG[type] ?? 'apt'}/map?latitude=${y}&longitude=${x}&zoom=4` },
    { brand: 'dabang', name: '다방', href: `https://www.dabangapp.com/map/${DABANG[type] ?? 'apt'}?m_lat=${y}&m_lng=${x}&m_zoom=16` },
  ]
}

/** 당근부동산의 그 동네 — 시도/시군구/동(읍·면). 동을 모르면 시군구까지, 지역을 모르면 첫 화면 */
function daangnLink(address: string | null): string {
  const { sido, sgg } = regionOf(address)
  if (!sido) return 'https://realty.daangn.com/'
  // "(가락동, 헬리오시티)" 처럼 도로명 주소 뒤 괄호에 있기도 하다
  const dong = address
    ?.split(/[\s,()]+/)
    .slice(1)
    .find((w) => /^[가-힣]+(\d*[동가]|읍|면)$/.test(w))
    // 행정동(가락1동)은 없는 이름이라 한다 — 법정동으로
    ?.replace(/\d+동$/, '동')
  // 세종은 시군구가 없다. 다른 곳에서 시군구를 모르면 동만으로는 못 찾는다
  const place = [sido, sgg, sgg || sido.startsWith('세종') ? dong : null]
  return `https://realty.daangn.com/map/${place.filter((v) => v != null).map(encodeURIComponent).join('/')}`
}
