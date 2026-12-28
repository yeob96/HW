import { useState } from 'react'
import { Link } from 'react-router-dom'
import { type OnbidItemDetail, fetchOnbidBidResults, fetchOnbidItem, fetchOnbidRounds } from '../api/client'
import { formatBidTime, formatWon } from '../utils/format'
import { dDay, daysLeft } from '../utils/onbidFormat'
import { pointOf } from '../utils/myPlaces'
import { placeName } from '../utils/placeList'
import { nameSize, useToast } from '../utils/sidePanel'
import { useList } from '../utils/useAuctionDetail'
import { useLoad } from '../utils/useLoad'
import { useRecordView } from '../utils/useRecordView'
import { ApiProblem } from './ApiProblem'
import { AnalysisCard, Bar, BidResultSection, CautionSection, Facts, LevelChips, OnbidCard, RoundsSection, UsbdBadge } from './AuctionSections'
import { FavoriteButton } from './FavoriteButton'
import { MarketComparePanel } from './MarketComparePanel'
import { PanelAddress } from './PanelAddress'
import { PanelCommute } from './PlacePanel'
import type { PlacePanelProps } from './PlaceMapScreen'
import { PanelClose, PanelToast, SidePanelFrame } from './SidePanelFrame'

/**
 * 지도에서 공매 물건을 누르면 뜨는 창 — 아파트 시세의 단지 창과 같은 틀.
 * 위에서부터: 이름·관심·닫기 / 도로명주소 / 최저입찰가와 마감 / 입찰 전에 확인할 것 / 시세 비교 / 물건 정보 / 회차 이력 / 입찰 결과 / 원문·등기 분석.
 * 입찰 계획·낙찰가율 통계·이야기는 전체 화면(상세)에 있다
 */
export function AuctionSidePanel({ id, title, savedAddress = null, ...panel }: PlacePanelProps & { id: string; /** 받기 전에 보일 이름 */ title: string | null; /** 관심에 담을 때 적어 둔 주소 — 끝나서 다시 못 받는 물건에 */ savedAddress?: string | null }) {
  useRecordView('AUCTION', id)
  const loaded = useLoad(id, (signal) => fetchOnbidItem(id, signal))
  const i = loaded.loading ? null : (loaded.data ?? null)
  const rounds = useList(id, fetchOnbidRounds)
  const results = useList(id, fetchOnbidBidResults)
  const [toast, setToast] = useToast()
  const name = i?.cltrNm ? placeName(i.cltrNm, i.sggNm, i.usgSclsNm).title : (title ?? '공매 물건')
  const address = i ? (i.displayAddress ?? ([i.sdNm, i.sggNm, i.emdNm].filter(Boolean).join(' ') || null)) : loaded.loading ? null : savedAddress
  const feeRate = rounds.state === 'ok' ? (rounds.data.find((r) => String(r.pbctCdtnNo) === i?.pbctCdtnNo)?.feeRate ?? null) : null

  return (
    <SidePanelFrame
      label={name}
      noun="물건 창"
      {...panel}
      header={
        <>
          <div className="flex items-start gap-2">
            <div className="@container flex h-8 min-w-0 flex-1 items-center">
              <h2 title={i?.cltrNm ?? name} className={`min-w-0 font-bold ${nameSize(name)}`}>
                {name}
              </h2>
            </div>
            {panel.swipe?.menu}
            {!panel.swipe && (
              <>
                <FavoriteButton type="AUCTION" id={id} small />
                <PanelClose onClose={panel.onClose} label="물건 창 닫기" />
              </>
            )}
          </div>
          {address ? (
            <PanelAddress address={address} place={{ kind: 'AUCTION', id }} onToast={setToast} folded={panel.narrow && panel.pos === 'down'} onUnfold={() => panel.onMove('half')} />
          ) : (
            <p className="mt-0.5 py-0.5 text-sm text-neutral-400">{loaded.loading ? '불러오는 중…' : '주소를 몰라요'}</p>
          )}
        </>
      }
      overlay={<PanelToast text={toast} />}
    >
      {loaded.error != null && <ApiProblem error={loaded.error} />}
      {loaded.loading && (
        <div className="space-y-3" role="status" aria-label="물건 정보를 불러오는 중">
          <Bar className="h-5 w-40" />
          <Bar className="h-9 w-56" />
          <Bar className="h-28 w-full rounded-xl" />
        </div>
      )}
      {i && (
        <div className="space-y-3">
          <Price item={i} feeRate={feeRate} />
          <CautionSection item={i} />
          <MarketComparePanel onbidCltrno={i.onbidCltrno} />
          <Facts item={i} />
          <PanelCommute name={name} point={pointOf(i)} approximate={i.geoStatus === 'APPROX'} />
          <RoundsSection item={i} rounds={rounds} results={results} />
          <BidResultSection results={results} />
          <div className="grid gap-3 sm:grid-cols-2">
            <OnbidCard item={i} />
            <AnalysisCard item={i} />
          </div>
          <Link
            to={`/auction/${id}`}
            className="flex h-11 items-center justify-center rounded-xl border border-neutral-500/30 bg-white/60 text-sm font-semibold transition-colors hover:bg-white/90 dark:bg-neutral-900/60 dark:hover:bg-neutral-900/90"
          >
            전체 화면으로 보기 — 입찰 계획·낙찰가율·이야기
          </Link>
        </div>
      )}
    </SidePanelFrame>
  )
}

/** 용도·유찰·경고와 마감, 최저입찰가 — 사진이 있으면 오른쪽에 */
function Price({ item: i, feeRate }: { item: OnbidItemDetail; feeRate: number | null }) {
  const [photoFailed, setPhotoFailed] = useState(false)
  const days = daysLeft(i.bidEndDt)
  const gap = i.apslEvlAmt != null && i.lowstBidPrc != null ? i.apslEvlAmt - i.lowstBidPrc : 0
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0 break-keep">
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="rounded-md bg-neutral-500/15 px-2 py-0.5 font-medium">{i.usgSclsNm ?? i.usgMclsNm ?? '용도 미상'}</span>
          <UsbdBadge count={i.usbdNft} />
          <LevelChips item={i} />
          {i.dspsMthodNm === '임대' && <span className="rounded-md bg-neutral-500/15 px-2 py-0.5 font-medium">빌리는 물건</span>}
        </div>
        <p className="mt-2 text-xs text-neutral-500 dark:text-neutral-400">
          최저입찰가
          {i.apslEvlAmt != null && ` · 감정가 ${formatWon(i.apslEvlAmt)}`}
        </p>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-2">
          <span className="text-xl font-bold text-orange-600 sm:text-2xl dark:text-orange-400">{i.lowstBidPrc == null ? '비공개' : formatWon(i.lowstBidPrc)}</span>
          {i.lowstRatio != null && (
            <span title="최저입찰가 ÷ 감정가" className={`rounded-md px-1.5 py-0.5 text-sm leading-none font-bold ${i.lowstRatio <= 70 ? 'bg-orange-600 text-white dark:bg-orange-500' : 'bg-neutral-500/20'}`}>
              감정가의 {i.lowstRatio}%
            </span>
          )}
        </p>
        <ul className="mt-1.5 space-y-0.5 text-sm text-neutral-600 dark:text-neutral-300">
          <li>
            입찰 마감 {formatBidTime(i.bidEndDt)}
            {days != null && <span className={`ml-1.5 font-semibold ${days < 0 ? 'text-neutral-400' : days <= 3 ? 'text-orange-600 dark:text-orange-400' : ''}`}>{dDay(i.bidEndDt)}</span>}
          </li>
          {gap > 0 && <li>감정가보다 {formatWon(gap)} 낮게 시작해요</li>}
          {feeRate != null && i.lowstBidPrc != null && (
            <li>
              입찰보증금 {feeRate}% — 약 {formatWon(Math.round((i.lowstBidPrc * feeRate) / 100))}
            </li>
          )}
        </ul>
        {(i.lat == null || i.geoStatus === 'APPROX') && (
          <p className="mt-1.5 text-xs text-neutral-500 dark:text-neutral-400">{i.lat == null ? '위치를 몰라 지도에는 표시하지 못했어요.' : '지번으로 찾지 못해 지도에는 읍면동 가운데로 표시했어요.'}</p>
        )}
      </div>
      {i.thumbnailUrl && !photoFailed && (
        <img src={i.thumbnailUrl} alt="" referrerPolicy="no-referrer" onError={() => setPhotoFailed(true)} className="h-24 w-28 shrink-0 rounded-xl object-cover sm:h-28 sm:w-40" />
      )}
    </div>
  )
}
