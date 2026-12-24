import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { favoriteHref, fetchOnbidItem } from '../api/client'
import { fetchListing } from '../api/platform'
import { formatWon } from '../utils/format'
import { kindLabel } from '../utils/favoriteStyle'
import { type MyItem, dueText } from '../utils/myPlaces'
import { BASIS_LABEL, areaText, listingFacts, priceText, signedWon } from '../utils/platformText'
import { type PanelPager, type SheetPos, nameSize, useToast } from '../utils/sidePanel'
import { useLoad } from '../utils/useLoad'
import { ApiProblem } from './ApiProblem'
import { FavoriteButton } from './FavoriteButton'
import { MyItemIcon } from './MyItemIcon'
import { PanelAddress } from './PanelAddress'
import { PanelClose, PanelToast, SidePanelFrame } from './SidePanelFrame'

type Fact = [name: string, value: ReactNode]

/**
 * 내 목록에서 시세를 아는 아파트가 아닌 것을 골랐을 때의 창 — 매물·경공매·임대·분양, 단지를 모르는 내 집.
 * 이름·주소·금액·마감만 보여 주고 나머지는 그 상세 화면으로 잇는다. 각 탭을 시세 지도와 같은 모습으로 바꾸면 그 창으로 갈아 끼운다
 */
export function MyItemPanel({
  item,
  top,
  narrow,
  leaving,
  pos,
  onMove,
  onClose,
  pager,
}: {
  item: MyItem
  top: number
  narrow: boolean
  leaving: boolean
  pos: SheetPos
  onMove: (pos: SheetPos) => void
  onClose: () => void
  pager?: PanelPager
}) {
  const [toast, setToast] = useToast()
  // 금액은 담을 때 적어 두지 않는다 (매물 가격·최저입찰가는 바뀐다) — 열 때 받는다
  const listing = useLoad(item.kind === 'LISTING' ? item.id : null, (signal) => fetchListing(item.id, signal))
  const auction = useLoad(item.kind === 'AUCTION' ? item.id : null, (signal) => fetchOnbidItem(item.id, signal))
  const l = listing.data?.listing
  const a = auction.data
  const loading = listing.loading || auction.loading
  const error = listing.error ?? auction.error

  const home = item.asset
  const price = l ? priceText(l) : a?.lowstBidPrc != null ? formatWon(a.lowstBidPrc) : item.price
  const priceName = a ? '최저입찰가' : home ? '평가액' : l ? '올린 금액' : null
  const facts: Fact[] = []
  if (l) facts.push(['매물', listingFacts(l)])
  if (a?.apslEvlAmt) facts.push(['감정가', `${formatWon(a.apslEvlAmt)}${a.lowstRatio != null ? ` (최저가 ${Math.round(a.lowstRatio)}%)` : ''}`])
  if (a?.usbdNft != null) facts.push(['유찰', `${a.usbdNft}번`])
  if (a) facts.push(['면적', [a.bldSqms && `건물 ${areaText(a.bldSqms)}`, a.landSqms && `토지 ${areaText(a.landSqms)}`].filter(Boolean).join(' · ') || null])
  if (home) {
    facts.push(['금액 근거', BASIS_LABEL[home.valueBasis]])
    facts.push(['면적', areaText(home.property.areaM2)])
    if (home.gain != null) facts.push(['산 뒤로', `${signedWon(home.gain)}${home.gainPct != null ? ` (${home.gainPct > 0 ? '+' : ''}${home.gainPct}%)` : ''}`])
    if (home.liability > 0) facts.push(['대출·보증금', formatWon(home.liability)])
  }
  if (item.dueDate) facts.push(['마감', `${item.dueDate.replaceAll('-', '.')} · ${dueText(item.dueDate)}`])

  return (
    <SidePanelFrame
      label={item.title}
      top={top}
      narrow={narrow}
      leaving={leaving}
      pos={pos}
      onMove={onMove}
      onClose={onClose}
      pager={pager}
      header={
        <>
          <div className="flex items-start gap-2">
            <div className="@container flex h-8 min-w-0 flex-1 items-center">
              <h2 title={item.title} className={`min-w-0 font-bold ${nameSize(item.title)}`}>
                {item.title}
              </h2>
            </div>
            {item.kind !== 'HOME' && <FavoriteButton type={item.kind} id={item.id} snapshot={{ title: item.title, subtitle: item.sub, address: item.address, lat: item.lat, lng: item.lng, dueDate: item.dueDate }} small />}
            <PanelClose onClose={onClose} label="닫기 — 목록으로" />
          </div>
          {item.address ? (
            <PanelAddress
              address={item.address}
              place={item.kind === 'AUCTION' || item.kind === 'COMPLEX' ? { kind: item.kind, id: item.id } : undefined}
              onToast={setToast}
              folded={narrow && pos === 'down'}
              onUnfold={() => onMove('half')}
            />
          ) : (
            <p className="mt-0.5 text-sm text-neutral-400">주소를 몰라요</p>
          )}
        </>
      }
      overlay={<PanelToast text={toast} />}
    >
      <p className="flex items-center gap-2 text-sm text-neutral-600 dark:text-neutral-300">
        <MyItemIcon kind={item.kind} size={24} />
        <span className="font-semibold">{kindLabel(item.kind)}</span>
        <span className="min-w-0 truncate text-neutral-500 dark:text-neutral-400">{item.sub}</span>
      </p>
      {priceName && <p className="mt-3 text-xs text-neutral-500 dark:text-neutral-400">{priceName}</p>}
      {(price || loading) && <p className="text-xl font-bold text-orange-600 sm:text-2xl dark:text-orange-400">{price ?? '…'}</p>}
      {error != null && (
        <div className="mt-3">
          <ApiProblem error={error} />
        </div>
      )}
      {item.kind === 'COMPLEX' && <p className="mt-3 text-sm text-neutral-500 dark:text-neutral-400">최근 실거래가 없어 시세를 보여 드리지 못해요.</p>}
      {facts.some(([, v]) => v) && (
        <dl className="mt-3 divide-y divide-neutral-500/15 rounded-xl bg-white/80 px-3 text-sm dark:bg-neutral-900/80">
          {facts.map(
            ([name, value]) =>
              value && (
                <div key={name} className="flex justify-between gap-4 py-2">
                  <dt className="shrink-0 text-neutral-500 dark:text-neutral-400">{name}</dt>
                  <dd className="min-w-0 text-right font-medium break-keep">{value}</dd>
                </div>
              ),
          )}
        </dl>
      )}
      {item.lat == null && <p className="mt-3 text-xs text-neutral-500 dark:text-neutral-400">위치를 몰라 지도에는 표시하지 못했어요.</p>}
      <Link
        to={item.kind === 'HOME' ? '/asset' : favoriteHref(item.kind, item.id)}
        className="mt-4 flex h-11 items-center justify-center rounded-xl bg-orange-500 text-sm font-semibold text-white transition-colors hover:bg-orange-600"
      >
        {item.kind === 'HOME' ? '내 집·자산에서 보기' : '자세히 보기'}
      </Link>
    </SidePanelFrame>
  )
}
