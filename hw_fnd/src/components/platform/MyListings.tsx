import { Link } from 'react-router-dom'
import { type MyListing, confirmListing } from '../../api/platform'
import { useAction } from '../../utils/useAction'
import { ListingCardItem } from './ListingCardItem'
import { ErrorLine } from './PageParts'
import { mutedText, primaryButton, smallButton } from './styles'

/** 내가 올린 매물 — 문의·관심·찾는 사람 수와 다음에 할 일 */
export function MyListings({ list, reload }: { list: MyListing[]; reload: () => void }) {
  return (
    <ul className="grid gap-3 lg:grid-cols-2">
      {list.map((m) => (
        <MyListingItem key={m.listing.id} m={m} reload={reload} />
      ))}
    </ul>
  )
}

function MyListingItem({ m, reload }: { m: MyListing; reload: () => void }) {
  const { busy, error, run } = useAction()
  return (
    <ListingCardItem listing={m.listing} favorite={false}>
      <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm tabular-nums">
        <span>문의 {m.inquiries}건</span>
        <span>관심 {m.favorites}명</span>
        <span>찾는 사람 {m.buyers}명</span>
      </p>
      {m.needsConfirm && (
        <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg bg-orange-500/10 p-2 text-sm">
          <span className="min-w-0 flex-1 break-keep">30일 동안 확인하지 않아 목록에서 내려갔어요. 아직 거래할 수 있나요?</span>
          <button
            type="button"
            className={`${primaryButton} h-8 px-3 text-xs`}
            disabled={busy}
            onClick={async () => {
              if (await run(() => confirmListing(m.listing.id))) reload()
            }}
          >
            네, 다시 올리기
          </button>
        </div>
      )}
      {!m.needsConfirm && m.missing.length > 0 && m.listing.status !== 'DONE' && (
        <p className={`mt-2 ${mutedText}`}>
          채우면 좋아요: {m.missing.join(', ')}{' '}
          <Link to={`/listings/${m.listing.id}/edit`} className="underline">
            채우기
          </Link>
        </p>
      )}
      <div className="mt-2">
        <Link to={`/listings/${m.listing.id}`} className={smallButton}>
          관리하기
        </Link>
      </div>
      <ErrorLine error={error} />
    </ListingCardItem>
  )
}
