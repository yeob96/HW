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
  openInquiry,
  requestBrokerage,
  setListingStatus,
} from '../api/platform'
import { DetailSection, DetailShell, InfoList } from '../components/DetailParts'
import { FavoriteButton } from '../components/FavoriteButton'
import { LocationPanel } from '../components/LocationPanel'
import { MoneyField, TextAreaField } from '../components/platform/Fields'
import { InquiryComposer } from '../components/platform/InquiryComposer'
import { ListingPhoto } from '../components/platform/ListingCardItem'
import { Badge, ErrorLine, LoginGate } from '../components/platform/PageParts'
import { mutedText, plainButton, primaryButton, smallButton } from '../components/platform/styles'
import { formatDate, formatWon } from '../utils/format'
import { PROPERTY_LABEL, STATUS_LABEL, areaText, diffText, floorText, listingFacts, priceText } from '../utils/platformText'
import { useAction } from '../utils/useAction'
import { useLoad } from '../utils/useLoad'
import { useRecordView } from '../utils/useRecordView'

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
  useRecordView('LISTING', l.id)
  return (
    <>
      <header className="mt-3 flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap gap-1.5">
            <Badge tone={l.status === 'ACTIVE' ? 'good' : l.status === 'RESERVED' ? 'accent' : 'plain'}>{STATUS_LABEL[l.status]}</Badge>
            <Badge>{PROPERTY_LABEL[l.propertyType]}</Badge>
            <Badge>{l.broker ? '중개사무소 매물' : '집주인 직접'}</Badge>
          </div>
          <h1 className="mt-2 text-xl font-bold break-keep">{l.title}</h1>
          <p className="mt-1 text-2xl font-bold tabular-nums text-orange-600 dark:text-orange-400">{priceText(l)}</p>
          <p className={`mt-1 ${mutedText}`}>{listingFacts(l)}</p>
        </div>
        <FavoriteButton type="LISTING" id={l.id} variant="label" />
      </header>

      <div className="mt-6 grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-4">
          <Photos d={d} />
          {d.market && (
            <DetailSection title="실거래와 견주기" aside={`최근 1년 거래 ${d.market.tradeCount12m}건`}>
              <p className="font-semibold">{diffText(d.market.diffPct)}</p>
              <p className={`mt-1 break-keep ${mutedText}`}>
                같은 단지 비슷한 면적의 최근 실거래 중앙값은 {formatWon(d.market.price)}이에요 (마지막 거래 {formatDate(d.market.lastDealDate)}). 층·향·상태에 따라 차이가 나요.
              </p>
            </DetailSection>
          )}
          <DetailSection title="집 정보">
            <InfoList
              rows={[
                ['주소', l.address],
                ['동·호수', d.sellerOnly?.addressDetail ? `${d.sellerOnly.addressDetail} (나와 맡은 중개사에게만 보여요)` : null],
                ['전용면적', areaText(l.areaM2)],
                ['층', floorText(l.floorNo, l.totalFloors)],
                ['방·욕실', l.rooms != null || l.baths != null ? `방 ${l.rooms ?? '-'} · 욕실 ${l.baths ?? '-'}` : null],
                ['향', d.direction],
                ['준공', l.buildYear ? `${l.buildYear}년` : null],
                ['관리비', l.maintenanceFee != null ? `한 달 ${formatWon(l.maintenanceFee)}` : null],
                ['입주 가능', l.moveInOn ? formatDate(l.moveInOn) : '협의'],
                ['마지막 확인', formatDate(l.confirmedAt)],
              ]}
            />
            {l.complexId && (
              <Link to={`/apt/${encodeURIComponent(l.complexId)}`} className={`${smallButton} mt-4`}>
                단지 시세·관리비 보기
              </Link>
            )}
          </DetailSection>
          {d.description && (
            <DetailSection title="설명">
              <p className="text-sm leading-relaxed whitespace-pre-line">{d.description}</p>
            </DetailSection>
          )}
          {d.history.length > 1 && (
            <DetailSection title="가격 기록">
              <ul className="space-y-1.5 text-sm">
                {d.history.map((h) => (
                  <li key={h.changedAt} className="flex gap-3">
                    <span className="text-neutral-500 tabular-nums dark:text-neutral-400">{formatDate(h.changedAt)}</span>
                    <span className="tabular-nums">{priceText(h)}</span>
                    <span className={mutedText}>{STATUS_LABEL[h.status]}</span>
                  </li>
                ))}
              </ul>
            </DetailSection>
          )}
        </div>
        <aside className="min-w-0 space-y-4">
          {d.viewer === 'VISITOR' ? <Ask d={d} /> : <SellerPanel d={d} reload={reload} />}
          {d.viewer === 'OWNER' && !l.broker && l.status !== 'DONE' && <FindBroker d={d} reload={reload} />}
          <Contact d={d} />
          <LocationPanel name={l.title} address={l.address} lat={l.lat} lng={l.lng} />
        </aside>
      </div>
    </>
  )
}

function Photos({ d }: { d: ListingDetail }) {
  const [at, setAt] = useState(0)
  const image = d.images[Math.min(at, d.images.length - 1)]
  if (!image) return null
  return (
    <div>
      <img src={image.url} alt={`매물 사진 ${at + 1}`} className="max-h-[480px] w-full rounded-xl bg-neutral-100 object-contain dark:bg-neutral-800" />
      {d.images.length > 1 && (
        <div className="mt-2 flex gap-2 overflow-x-auto pb-1">
          {d.images.map((i, n) => (
            <button key={i.id} type="button" onClick={() => setAt(n)} aria-label={`${n + 1}번째 사진`} aria-pressed={n === at} className={`shrink-0 cursor-pointer overflow-hidden rounded-lg border-2 ${n === at ? 'border-orange-500' : 'border-transparent'}`}>
              <ListingPhoto url={i.url} className="h-16 w-20" />
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

/** 구매자 — 묻기·방문 신청·가격 제안 */
function Ask({ d }: { d: ListingDetail }) {
  const navigate = useNavigate()
  return (
    <DetailSection title="문의하기">
      <LoginGate text="로그인하면 문의와 방문 신청, 가격 제안을 할 수 있어요.">
        <InquiryComposer send={(input) => openInquiry(d.listing.id, input)} onSent={(t) => navigate(`/inquiries/${t.room.id}`)} />
      </LoginGate>
    </DetailSection>
  )
}

function Contact({ d }: { d: ListingDetail }) {
  const b = d.listing.broker
  if (!b) {
    return d.ownerName ? (
      <DetailSection title="올린 사람">
        <p className="text-sm">{d.ownerName} (집주인 직접)</p>
        <p className={`mt-2 break-keep ${mutedText}`}>계약 전에 등기부등본으로 소유자와 신분증이 같은지 꼭 확인하세요.</p>
      </DetailSection>
    ) : null
  }
  return (
    <DetailSection title="중개사무소">
      <p className="font-semibold">{b.officeName}</p>
      <div className="mt-2">
        <InfoList
          rows={[
            ['대표', b.representative],
            ['등록번호', b.registrationNo],
            ['주소', b.officeAddress],
            ['전화', <a key="tel" href={`tel:${b.phone}`} className="underline">{b.phone}</a>],
          ]}
        />
      </div>
      <Link to={`/listings?brokerId=${b.id}`} className={`${smallButton} mt-3`}>
        이 사무소의 다른 매물
      </Link>
    </DetailSection>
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
  return (
    <DetailSection title={owner ? '내 매물 관리' : '맡은 매물'}>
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
          들어온 문의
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
              if (window.confirm('매물과 사진, 문의 기록을 지울까요? 되돌릴 수 없어요.') && (await run(() => deleteListing(l.id)))) navigate('/sell', { replace: true })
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
          <p className={`break-keep ${mutedText}`}>확인된 중개사무소에 의뢰하면, 받아들인 곳 한 군데가 동·호수를 보고 문의에 함께 답해요.</p>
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
