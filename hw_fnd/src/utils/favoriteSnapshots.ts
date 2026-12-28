import { type ComplexSummary, type FavoriteSnapshot, type Presale, type RentalNotice, presaleFavoriteId } from '../api/client'
import { formatArea } from './area'
import { formatManwon } from './format'

/** 관심(하트)에 쓸 id 와, 관심 탭 지도·목록에 보일 정보 */
export interface FavoriteTarget {
  id: string
  snapshot: FavoriteSnapshot
}

/** 관심 탭 지도·목록에 쓸 단지 이름·주소·좌표 */
export function complexSnapshot(c: ComplexSummary): FavoriteSnapshot {
  return {
    title: c.aptNm,
    subtitle: `전용 ${formatArea(c.stats.area, 0)} · 최근 실거래 중앙값 ${formatManwon(c.stats.price)}`,
    address: [c.sggName, c.umdNm, c.jibun].filter(Boolean).join(' '),
    lat: c.lat,
    lng: c.lng,
  }
}

/** 분양 공고 — id 는 "주택관리번호:공고번호" */
export function presaleFavorite(p: Presale): FavoriteTarget | null {
  if (!p.houseManageNo) return null
  const kind = p.supplyKind === '국민' ? '공공' : p.supplyKind === '민영' ? '민간' : null
  return {
    id: presaleFavoriteId(p.houseManageNo, p.pblancNo),
    snapshot: {
      title: p.houseName,
      subtitle: ['분양', kind, p.houseType].filter(Boolean).join(' · '),
      address: p.address,
      dueDate: p.receiptEnd ?? p.receiptStart,
    },
  }
}

/** 임대 공고 — 공고 id 가 없으면(상세 화면이 없는 공고) 담지 않는다 */
export function rentalFavorite(n: RentalNotice): FavoriteTarget | null {
  if (!n.id) return null
  return {
    id: n.id,
    snapshot: {
      title: n.name,
      subtitle: ['임대', n.type, n.supplier].filter(Boolean).join(' · '),
      address: n.address ?? n.region,
      dueDate: n.receiptEnd ?? n.closeDate,
    },
  }
}
