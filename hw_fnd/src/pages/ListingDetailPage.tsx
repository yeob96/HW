import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  type Broker,
  type ListingDetail,
  type ListingStatus,
  confirmListing,
  deleteListing,
  fetchBrokers,
  fetchListing,
  requestBrokerage,
  setListingStatus,
} from '../api/platform'
import { DetailSection, DetailShell, InfoList } from '../components/DetailParts'
import { PanelActions, StickyActions } from '../components/journey/PanelActions'
import { ListingAsk, ListingContact, ListingDescription, ListingFacts, ListingHistory, ListingMarket, ListingPhotos } from '../components/ListingSections'
import { LocationPanel } from '../components/LocationPanel'
import { MoneyField, TextAreaField } from '../components/platform/Fields'
import { Badge, ErrorLine } from '../components/platform/PageParts'
import { ListingMenu } from '../components/safety/ListingMenu'
import { mutedText, plainButton, primaryButton, smallButton } from '../components/platform/styles'
import { useAuthStore } from '../store/authStore'
import { PROPERTY_LABEL, STATUS_LABEL, listingFacts, priceText } from '../utils/platformText'
import { useAction } from '../utils/useAction'
import { useListingNext, useListingRoom } from '../utils/useListingRoom'
import { useLoad } from '../utils/useLoad'
import { useRecordView } from '../utils/useRecordView'
import { UserText } from '../components/UserText'

/** 매물 상세 — 보는 사람(구매자·집주인·맡은 중개사)에 따라 오른쪽 칸이 달라진다 */
export function ListingDetailPage() {
  const { id = '' } = useParams()
  const [version, setVersion] = useState(0)
  return (
    <DetailShell key={`${id}#${version}`} backTo="/listings" backLabel="매물 목록" load={(signal) => fetchListing(id, signal)} notFoundText="거래가 끝났거나 내려간 매물이에요.">
      {(d) => <Detail d={d} reload={() => setVersion((v) => v + 1)} />}
    </DetailShell>
  )
}

function Detail({ d, reload }: { d: ListingDetail; reload: () => void }) {
  const l = d.listing
  const navigate = useNavigate()
  useRecordView('LISTING', l.id)
  const room = useListingRoom(l.id)
  const ask = useListingNext(room, l.broker != null)
  return (
    <>
      <header className="mt-3 flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap gap-1.5">
            <Badge tone={l.status === 'ACTIVE' ? 'good' : l.status === 'RESERVED' ? 'accent' : 'plain'}>{STATUS_LABEL[l.status]}</Badge>
            <Badge>{PROPERTY_LABEL[l.propertyType]}</Badge>
            <Badge>{l.broker ? '중개사무소 매물' : '집주인 직접'}</Badge>
            {l.held && <Badge tone="bad">운영정책으로 내려감</Badge>}
          </div>
          <h1 className="mt-2 text-xl font-bold">
            <UserText text={l.title} />
          </h1>
          <p className="mt-1 text-2xl font-bold tabular-nums text-orange-600 dark:text-orange-400">{priceText(l)}</p>
          <p className={`mt-1 ${mutedText}`}>{listingFacts(l)}</p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {d.viewer === 'VISITOR' && <ListingMenu listing={l} onBlocked={() => navigate('/listings', { replace: true })} />}
        </div>
      </header>

      <div className="mt-6 grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-4">
          <ListingPhotos d={d} />
          <ListingMarket d={d} />
          <ListingFacts d={d} />
          <ListingDescription d={d} />
          <ListingHistory d={d} />
        </div>
        <aside className="min-w-0 space-y-4">
          {d.viewer === 'VISITOR' ? <ListingAsk d={d} room={room} /> : <SellerPanel d={d} reload={reload} />}
          {d.viewer === 'OWNER' && !l.broker && l.status !== 'DONE' && <FindBroker d={d} reload={reload} />}
          <ListingContact d={d} />
          <LocationPanel name={l.title} address={l.address} lat={l.lat} lng={l.lng} type={l.propertyType} />
        </aside>
      </div>
      {d.viewer === 'VISITOR' && (
        <StickyActions>
          <PanelActions favorite={{ type: 'LISTING', id: l.id }} next={ask} />
        </StickyActions>
      )}
    </>
  )
}

/** 파는 쪽 — 찾는 사람 수, 채울 것, 상태 바꾸기 */
function SellerPanel({ d, reload }: { d: ListingDetail; reload: () => void }) {
  const l = d.listing
  const navigate = useNavigate()
  const { busy, error, run } = useAction()
  const [closing, setClosing] = useState(false)
  const [closedPrice, setClosedPrice] = useState<number | null>(l.tradeType === 'SALE' ? l.price : l.deposit)
  const change = async (action: () => Promise<unknown>) => {
    if (await run(action)) reload()
  }
  const to = (status: ListingStatus) => change(() => setListingStatus(l.id, status))
  const owner = d.viewer === 'OWNER'
  const stopped = useAuthStore((s) => s.me?.stop != null)
  return (
    <DetailSection title={owner ? '내 매물 관리' : '맡은 매물'}>
      {l.held && (
        <p className="mb-4 rounded-lg bg-red-500/10 px-3 py-2.5 text-sm break-keep text-red-700">
          신고를 확인해 내린 매물이라 다른 사람에게 보이지 않아요.{' '}
          <Link to="/profile?tab=safety" className="font-semibold underline underline-offset-2">
            까닭 보기·이의신청
          </Link>
        </p>
      )}
      {owner && !l.held && stopped && (
        <p className="mb-4 rounded-lg bg-red-500/10 px-3 py-2.5 text-sm break-keep text-red-700">이용이 정지된 동안에는 다른 사람에게 보이지 않아요. 정지가 끝나면 다시 보여요.</p>
      )}
      {d.sellerOnly && (
        <InfoList
          rows={[
            ['찾는 사람', `조건이 맞는 ${d.sellerOnly.buyers}명`],
            ['관심', `${d.sellerOnly.favorites}명`],
            ['채우면 좋은 것', d.sellerOnly.missing.join(', ')],
          ]}
        />
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        <Link to="/inquiries" className={smallButton}>
          들어온 채팅
        </Link>
        {owner && l.status !== 'DONE' && (
          <>
            <Link to={`/listings/${l.id}/edit`} className={smallButton}>
              고치기·사진
            </Link>
            <button type="button" className={smallButton} disabled={busy} onClick={() => change(() => confirmListing(l.id))}>
              아직 팔아요 (확인)
            </button>
            {l.status === 'RESERVED' ? (
              <button type="button" className={smallButton} disabled={busy} onClick={() => to('ACTIVE')}>
                예약 풀기
              </button>
            ) : (
              <button type="button" className={smallButton} disabled={busy} onClick={() => to('RESERVED')}>
                예약 중으로
              </button>
            )}
            <button type="button" className={smallButton} disabled={busy} onClick={() => to(l.status === 'HIDDEN' ? 'ACTIVE' : 'HIDDEN')}>
              {l.status === 'HIDDEN' ? '다시 보이기' : '숨기기'}
            </button>
            <button type="button" className={smallButton} onClick={() => setClosing((v) => !v)}>
              거래 끝
            </button>
          </>
        )}
        {owner && (
          <button
            type="button"
            className={smallButton}
            disabled={busy}
            onClick={async () => {
              if (window.confirm('매물과 사진, 채팅 기록을 지울까요? 되돌릴 수 없어요.') && (await run(() => deleteListing(l.id)))) navigate('/sell', { replace: true })
            }}
          >
            지우기
          </button>
        )}
      </div>
      {closing && (
        <div className="mt-4 space-y-3 border-t border-neutral-100 pt-4 dark:border-neutral-800">
          <MoneyField label="거래한 가격 (선택)" value={closedPrice} onChange={setClosedPrice} hint="다른 사람에게 보이지 않아요." />
          <button type="button" className={`${primaryButton} w-full`} disabled={busy} onClick={() => change(() => setListingStatus(l.id, 'DONE', closedPrice))}>
            거래 끝으로 바꾸기
          </button>
          <p className={mutedText}>끝난 매물은 목록에서 내려가고 다시 바꿀 수 없어요.</p>
        </div>
      )}
      <div className="mt-2">
        <ErrorLine error={error} />
      </div>
    </DetailSection>
  )
}

/** 집주인 — 이 지역을 맡는 중개사무소에 의뢰 */
function FindBroker({ d, reload }: { d: ListingDetail; reload: () => void }) {
  const [open, setOpen] = useState(false)
  const [picked, setPicked] = useState<Broker | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [sent, setSent] = useState(false)
  const { busy, error, run } = useAction()
  const { data, loading } = useLoad(open ? (d.listing.lawdCd ?? 'all') : null, (signal) => fetchBrokers(d.listing.lawdCd, signal))
  return (
    <DetailSection title="중개사에게 맡기기">
      {sent ? (
        <p className="text-sm break-keep">
          의뢰를 보냈어요. 중개사무소가 받으면 알려 드릴게요.{' '}
          <button type="button" className="cursor-pointer underline" onClick={reload}>
            새로 고침
          </button>
        </p>
      ) : !open ? (
        <>
          <p className={`break-keep ${mutedText}`}>확인된 중개사무소에 의뢰하면, 받아들인 곳 한 군데가 동·호수를 보고 채팅에 함께 답해요.</p>
          <button type="button" className={`${plainButton} mt-3 w-full`} onClick={() => setOpen(true)}>
            중개사무소 찾기
          </button>
        </>
      ) : picked ? (
        <div className="space-y-3">
          <p className="text-sm font-semibold">{picked.officeName}</p>
          <TextAreaField label="부탁할 말 (선택)" value={message} onChange={setMessage} maxLength={300} rows={3} />
          <ErrorLine error={error} />
          <div className="flex gap-2">
            <button type="button" className={plainButton} onClick={() => setPicked(null)}>
              다시 고르기
            </button>
            <button
              type="button"
              className={`${primaryButton} flex-1`}
              disabled={busy}
              onClick={async () => {
                if (await run(() => requestBrokerage(d.listing.id, picked.id, message))) setSent(true)
              }}
            >
              의뢰 보내기
            </button>
          </div>
        </div>
      ) : (
        <ul className="space-y-2">
          {loading && <li className={mutedText}>찾는 중…</li>}
          {data?.length === 0 && <li className={mutedText}>이 지역을 맡는 확인된 중개사무소가 아직 없어요.</li>}
          {data?.map((b) => (
            <li key={b.id}>
              <button type="button" className="w-full cursor-pointer rounded-lg border border-neutral-200 p-3 text-left hover:border-neutral-400 dark:border-neutral-700 dark:hover:border-neutral-500" onClick={() => setPicked(b)}>
                <span className="text-sm font-semibold">{b.officeName}</span>
                <span className={`block ${mutedText}`}>
                  {b.officeAddress} · 매물 {b.openListings}건
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </DetailSection>
  )
}
