import { kindColor } from '../utils/favoriteStyle'
import type { MyItem } from '../utils/myPlaces'
import { NavIcon, type NavIconName } from './NavIcon'

const ICON: Record<MyItem['kind'], NavIconName> = { COMPLEX: 'apt', LISTING: 'listings', AUCTION: 'auction', RENTAL: 'rental', PRESALE: 'presale', HOME: 'asset' }

/** 동그란 종류 그림 — 은행 앱의 계좌 목록처럼 줄 맨 앞에 */
export function MyItemIcon({ kind, size = 36 }: { kind: MyItem['kind']; size?: number }) {
  return (
    <span aria-hidden className="flex shrink-0 items-center justify-center rounded-full text-white" style={{ width: size, height: size, background: kindColor(kind) }}>
      <NavIcon name={ICON[kind]} size={Math.round(size * 0.55)} />
    </span>
  )
}
