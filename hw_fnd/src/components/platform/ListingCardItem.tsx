import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import type { ListingCard } from '../../api/platform'
import { STATUS_LABEL, listingFacts, priceText } from '../../utils/platformText'
import { FavoriteButton } from '../FavoriteButton'
import { NavIcon } from '../NavIcon'
import { Badge } from './PageParts'
import { mutedText } from './styles'

/** 매물 사진 — 없으면 집 그림 */
export function ListingPhoto({ url, className }: { url: string | null; className: string }) {
  if (url) return <img src={url} alt="" loading="lazy" className={`${className} object-cover`} />
  return (
    <span className={`${className} flex items-center justify-center bg-neutral-100 text-neutral-300 dark:bg-neutral-800 dark:text-neutral-600`} aria-hidden>
      <NavIcon name="listings" size={32} />
    </span>
  )
}

/** 매물 한 줄 — 목록 어디서나 같은 모양. children 은 아래에 덧붙일 것(버튼·숫자) */
export function ListingCardItem({ listing: l, favorite = true, children }: { listing: ListingCard; favorite?: boolean; children?: ReactNode }) {
  return (
    <li className="overflow-hidden rounded-xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-800/40">
      <div className="flex">
        <Link to={`/listings/${l.id}`} tabIndex={-1} aria-hidden className="shrink-0">
          <ListingPhoto url={l.imageUrl} className="h-full min-h-28 w-28 sm:w-36" />
        </Link>
        <div className="min-w-0 flex-1 p-3 sm:p-4">
          <div className="flex items-start gap-2">
            <div className="min-w-0 flex-1">
              <p className="font-bold break-keep tabular-nums">{priceText(l)}</p>
              <Link to={`/listings/${l.id}`} className="mt-0.5 block truncate text-sm font-medium hover:underline">
                {l.title}
              </Link>
            </div>
            {favorite && <FavoriteButton type="LISTING" id={l.id} small />}
          </div>
          <p className={`mt-1 ${mutedText}`}>{listingFacts(l)}</p>
          <p className={`truncate ${mutedText}`}>{l.address}</p>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            {l.status !== 'ACTIVE' && <Badge tone={l.status === 'RESERVED' ? 'accent' : 'plain'}>{STATUS_LABEL[l.status]}</Badge>}
            {l.held && <Badge tone="bad">운영정책으로 내려감</Badge>}
            <Badge>{l.broker ? l.broker.officeName : '집주인 직접'}</Badge>
          </div>
        </div>
      </div>
      {children && <div className="border-t border-neutral-100 px-4 py-3 dark:border-neutral-800">{children}</div>}
    </li>
  )
}
