import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { type InquiryRoom, type ListingDetail, openInquiry } from '../api/platform'
import { formatDate, formatWon } from '../utils/format'
import { STATUS_LABEL, areaText, diffText, floorText, priceText } from '../utils/platformText'
import { LISTING_ASK_ID } from '../utils/useListingRoom'
import { DetailSection, InfoList } from './DetailParts'
import { ChatComposer } from './platform/ChatComposer'
import { ListingPhoto } from './platform/ListingCardItem'
import { LoginGate } from './platform/PageParts'
import { mutedText, primaryButton, smallButton } from './platform/styles'
import { UserText } from './UserText'
import { isEnglish } from '../store/langStore'

/** 중개 매물의 내용 칸들 — 상세 화면과 지도 옆 창이 함께 쓴다 */

export function ListingPhotos({ d }: { d: ListingDetail }) {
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

export function ListingMarket({ d }: { d: ListingDetail }) {
  if (!d.market) return null
  return (
    <DetailSection title="실거래와 견주기" aside={`최근 1년 거래 ${d.market.tradeCount12m}건`}>
      <p className="font-semibold">{diffText(d.market.diffPct)}</p>
      <p className={`mt-1 break-keep ${mutedText}`}>
        같은 단지 비슷한 면적의 최근 실거래 중앙값은 {formatWon(d.market.price)}이에요 (마지막 거래 {formatDate(d.market.lastDealDate)}). 층·향·상태에 따라 차이가 나요.
      </p>
    </DetailSection>
  )
}

export function ListingFacts({ d }: { d: ListingDetail }) {
  const l = d.listing
  return (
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
  )
}

export function ListingDescription({ d }: { d: ListingDetail }) {
  if (!d.description) return null
  return (
    <DetailSection title="설명">
      <div className="text-sm leading-relaxed">
        <UserText text={d.description} />
      </div>
    </DetailSection>
  )
}

export function ListingHistory({ d }: { d: ListingDetail }) {
  if (d.history.length < 2) return null
  return (
    <DetailSection title="가격 기록">
      <ul className="space-y-1.5 text-sm">
        {d.history.map((h) => (
          <li key={h.changedAt} className="flex flex-wrap gap-x-3">
            <span className="text-neutral-500 tabular-nums dark:text-neutral-400">{formatDate(h.changedAt)}</span>
            <span className="tabular-nums">{priceText(h)}</span>
            <span className={mutedText}>{STATUS_LABEL[h.status]}</span>
          </li>
        ))}
      </ul>
    </DetailSection>
  )
}

/** 처음 묻는 말 — 누르면 바로 보낸다 */
const QUICK = ['아직 거래할 수 있나요?', '보러 가도 될까요?', '가격 조정이 되나요?'] as const
/** 외국인이 방을 구할 때 꼭 물어볼 것 — 영어로 보고 누르면 한국어로 간다 */
const QUICK_EN = [...QUICK, '외국인도 계약할 수 있나요?', '체류지 변경신고(전입신고)를 할 수 있나요?', '관리비에는 무엇이 들어 있나요?'] as const

/** 구매자 — 채팅·방문 신청·가격 제안 */
export function ListingAsk({ d, room }: { d: ListingDetail; /** 이미 물어본 매물이면 그 대화 (useListingRoom) */ room: InquiryRoom | null }) {
  const navigate = useNavigate()
  return (
    <DetailSection id={LISTING_ASK_ID} title={d.listing.broker ? '중개사와 채팅' : '집주인과 채팅'}>
      <LoginGate plain text="로그인하면 채팅하고, 방문 신청과 가격 제안을 할 수 있어요.">
        {room ? (
          <Link to={`/inquiries/${room.id}`} className={`${primaryButton} w-full`}>
            채팅 이어서 하기{room.unread > 0 ? ` (새 글 ${room.unread})` : ''}
          </Link>
        ) : (
          <ChatComposer quick={isEnglish() ? QUICK_EN : QUICK} send={(input) => openInquiry(d.listing.id, input)} onSent={(t) => navigate(`/inquiries/${t.room.id}`)} />
        )}
      </LoginGate>
    </DetailSection>
  )
}

export function ListingContact({ d }: { d: ListingDetail }) {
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
