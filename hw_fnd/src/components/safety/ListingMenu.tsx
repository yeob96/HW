import type { ListingCard } from '../../api/platform'
import { hide, unhide, useHidden } from '../../store/findStore'
import { HIDE_LABEL, hideNote, sellerItems } from '../../utils/listingMenu'
import { MoreMenu } from '../MoreMenu'

/** 매물의 ⋯ — 올린 사람 자신에게는 보이지 않는다 */
export function ListingMenu({ listing: l, onBlocked, onOpen }: { listing: ListingCard; onBlocked?: () => void; onOpen?: () => void }) {
  const hidden = useHidden('LISTING', l.id)
  return (
    <MoreMenu
      label="매물 메뉴"
      onOpen={onOpen}
      items={[
        hidden
          ? { label: '다시 추천받기', note: '추천에서 안 보기로 한 매물이에요', run: () => unhide('LISTING', l.id) }
          : { label: HIDE_LABEL, note: hideNote('LISTING'), run: () => hide({ type: 'LISTING', id: l.id, title: l.title }) },
        ...sellerItems(l, onBlocked),
      ]}
    />
  )
}
