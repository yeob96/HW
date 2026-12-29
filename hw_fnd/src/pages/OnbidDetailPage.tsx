import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { ApiError, type OnbidBidResult, type OnbidItemDetail, type OnbidRound, fetchOnbidBidResults, fetchOnbidItem, fetchOnbidRounds } from '../api/client'
import { ApiProblem } from '../components/ApiProblem'
import { Bar, BidResultSection, CautionSection, ExternalIcon, Facts, LevelChips, OnbidCard, PriceCard, RoundsSection, UsbdBadge } from '../components/AuctionSections'
import { BidRateStatsChart } from '../components/BidRateStatsChart'
import { MarketComparePanel } from '../components/MarketComparePanel'
import { CommunityPanel } from '../components/CommunityPanel'
import { LocationPanel } from '../components/LocationPanel'
import { PanelActions, StickyActions } from '../components/journey/PanelActions'
import { BidPlanPanel } from '../components/platform/BidPlanPanel'
import { useRecordView } from '../utils/useRecordView'
import { formatBidTime } from '../utils/format'
import { daysLeft, dDay } from '../utils/onbidFormat'
import { type Load, ONBID_HOME, useList } from '../utils/useAuctionDetail'

/** 공매 물건 상세 — 가격·면적·주의사항·회차 이력·입찰 결과·위치, 관심 담기와 등기 분석으로 이어진다 */
export function OnbidDetailPage() {
  const { id = '' } = useParams()
  const [attempt, setAttempt] = useState(0)
  const [item, setItem] = useState<{ key: string; load: Load<OnbidItemDetail> } | null>(null)
  const key = `${id}#${attempt}`

  useEffect(() => {
    const controller = new AbortController()
    fetchOnbidItem(id, controller.signal)
      .then((data) => setItem({ key, load: { state: 'ok', data } }))
      .catch((error) => !controller.signal.aborted && setItem({ key, load: { state: 'error', error } }))
    return () => controller.abort()
  }, [id, key])

  const rounds = useList(id, fetchOnbidRounds)
  const results = useList(id, fetchOnbidBidResults)
  const load: Load<OnbidItemDetail> = item?.key === key ? item.load : { state: 'loading' }

  return (
    <div className="min-h-[calc(100vh-57px)] bg-white text-neutral-900 dark:bg-neutral-900 dark:text-neutral-100">
      <div className="mx-auto max-w-5xl px-4 py-5 sm:px-6 sm:py-6">
        <BackLink />
        {load.state === 'loading' && <DetailSkeleton />}
        {load.state === 'error' &&
          (isNotFound(load.error) ? (
            <NotFound id={id} />
          ) : (
            <div className="mt-6 space-y-3">
              <ApiProblem error={load.error} />
              <button
                type="button"
                onClick={() => setAttempt((n) => n + 1)}
                className="h-9 cursor-pointer rounded-lg border border-neutral-200 px-4 text-sm text-neutral-600 hover:border-neutral-400 dark:border-neutral-700 dark:text-neutral-300 dark:hover:border-neutral-500"
              >
                다시 시도
              </button>
            </div>
          ))}
        {load.state === 'ok' && <Detail item={load.data} rounds={rounds} results={results} />}
      </div>
    </div>
  )
}

function isNotFound(error: unknown): boolean {
  // 숫자가 아닌 번호(400)도 없는 물건으로 본다
  return error instanceof ApiError && (error.status === 404 || error.status === 400)
}

/** 목록에서 왔으면 뒤로 (검색 조건·스크롤 유지), 주소로 바로 들어왔으면 목록으로 */
function BackLink() {
  const navigate = useNavigate()
  const location = useLocation()
  return (
    <Link
      to="/auction"
      onClick={(e) => {
        if (location.key !== 'default') {
          e.preventDefault()
          navigate(-1)
        }
      }}
      className="inline-flex items-center gap-1 text-sm text-neutral-500 hover:text-neutral-800 dark:text-neutral-400 dark:hover:text-neutral-100"
    >
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
        <path d="m15 18-6-6 6-6" />
      </svg>
      공매 목록
    </Link>
  )
}

function Detail({ item: i, rounds, results }: { item: OnbidItemDetail; rounds: Load<OnbidRound[]>; results: Load<OnbidBidResult[]> }) {
  const currentRound = rounds.state === 'ok' ? rounds.data.find((r) => String(r.pbctCdtnNo) === i.pbctCdtnNo) : undefined
  return (
    <>
      <Header item={i} />
      <div className="mt-6 grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-4">
          <PriceCard item={i} feeRate={currentRound?.feeRate ?? null} />
          <MarketComparePanel onbidCltrno={i.onbidCltrno} />
          <Facts item={i} />
          <CautionSection item={i} />
          <BidPlanPanel item={i} />
          <RoundsSection item={i} rounds={rounds} results={results} />
          <BidResultSection results={results} />
          {/* 같은 시도 안 시군구별 낙찰가율 — 이 물건이 얼마에 팔릴지 가늠해 본다 */}
          <BidRateStatsChart sdNm={i.sdNm ?? undefined} />
        </div>
        <aside className="min-w-0 space-y-4">
          <LocationCard item={i} />
          <CommunityPanel type="AUCTION" targetId={String(i.onbidCltrno)} />
          <OnbidCard item={i} />
        </aside>
      </div>
      <StickyActions>
        <PanelActions favorite={{ type: 'AUCTION', id: String(i.onbidCltrno) }} next={{ label: '권리 확인하기', to: `/analysis?target=${encodeURIComponent(i.cltrMngNo ?? String(i.onbidCltrno))}` }} />
      </StickyActions>
    </>
  )
}

// ───────────────────────── 머리 ─────────────────────────

function Header({ item: i }: { item: OnbidItemDetail }) {
  const [photoFailed, setPhotoFailed] = useState(false)
  const id = String(i.onbidCltrno)
  useRecordView('AUCTION', id)
  const days = daysLeft(i.bidEndDt)
  const showPhoto = i.thumbnailUrl && !photoFailed

  return (
    <header className="mt-3 flex flex-col gap-4 sm:flex-row sm:items-start">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="rounded-md bg-neutral-100 px-2 py-0.5 font-medium text-neutral-700 dark:bg-neutral-700/60 dark:text-neutral-200">
            {i.usgSclsNm ?? i.usgMclsNm ?? '용도 미상'}
          </span>
          <UsbdBadge count={i.usbdNft} />
          <LevelChips item={i} />
          {i.pbctStatNm && <span className="text-neutral-500 dark:text-neutral-400">{i.pbctStatNm}</span>}
          {days != null && (
            <span
              className={[
                'ml-auto rounded-md px-2 py-0.5 font-semibold',
                days < 0
                  ? 'bg-neutral-100 text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400'
                  : days <= 3
                    ? 'bg-orange-600 text-white dark:bg-orange-500'
                    : 'bg-neutral-100 text-neutral-700 dark:bg-neutral-700/60 dark:text-neutral-200',
              ].join(' ')}
              title={`입찰 마감 ${formatBidTime(i.bidEndDt)}`}
            >
              {dDay(i.bidEndDt)}
            </span>
          )}
        </div>

        <p className="mt-3 text-xs text-neutral-500 dark:text-neutral-400">
          {i.orgNm ?? '처분기관 미상'}
          {i.prptDivNm && ` · ${i.prptDivNm}`}
          {i.dspsMthodNm && ` · ${i.dspsMthodNm}`}
        </p>
        <h1 className="mt-1 text-lg leading-snug font-bold break-keep sm:text-xl">{i.cltrNm ?? i.cltrMngNo ?? id}</h1>
        {i.displayAddress && i.displayAddress !== i.cltrNm && (
          <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-300">{i.displayAddress}</p>
        )}
        <p className="mt-1 text-xs text-neutral-400">물건관리번호 {i.cltrMngNo ?? '-'}</p>

        <div className="mt-4 flex flex-wrap gap-2">
          <a
            href={ONBID_HOME}
            target="_blank"
            rel="noopener noreferrer"
            title={i.cltrMngNo ? `온비드에서 물건관리번호 ${i.cltrMngNo} 로 찾아보세요` : undefined}
            className="flex h-10 items-center gap-1.5 rounded-lg border border-neutral-200 px-3 text-sm font-medium text-neutral-600 hover:border-neutral-400 dark:border-neutral-700 dark:text-neutral-300 dark:hover:border-neutral-500"
          >
            온비드에서 보기
            <ExternalIcon />
          </a>
        </div>
      </div>

      {showPhoto && (
        <img
          src={i.thumbnailUrl!}
          alt=""
          referrerPolicy="no-referrer"
          onError={() => setPhotoFailed(true)}
          className="h-44 w-full shrink-0 rounded-xl border border-neutral-200 object-cover sm:h-36 sm:w-52 dark:border-neutral-800"
        />
      )}
    </header>
  )
}

// ───────────────────────── 옆 칸 ─────────────────────────

function LocationCard({ item: i }: { item: OnbidItemDetail }) {
  const address = i.displayAddress ?? ([i.sdNm, i.sggNm, i.emdNm].filter(Boolean).join(' ') || null)
  const approx = i.geoStatus === 'APPROX'
  return (
    <LocationPanel
      name={i.cltrNm ?? i.cltrMngNo ?? '공매 물건'}
      address={address}
      lat={i.lat}
      lng={i.lng}
      approx={approx}
      note={approx ? '지번으로 찾지 못해 읍면동 중심에 표시했어요.' : null}
    />
  )
}

function NotFound({ id }: { id: string }) {
  return (
    <div className="mx-auto mt-12 max-w-md text-center">
      <p className="text-lg font-bold">물건을 찾을 수 없어요</p>
      <p className="mt-2 text-sm text-neutral-500 dark:text-neutral-400">
        온비드 물건번호 {id} 는 수집한 목록에 없어요. 번호가 잘못됐거나 공매가 끝나 목록에서 빠졌을 수 있어요.
      </p>
      <Link to="/auction" className="btn-accent mt-5 inline-flex h-10 items-center rounded-lg px-5 text-sm font-semibold">
        공매 목록으로
      </Link>
    </div>
  )
}

function DetailSkeleton() {
  return (
    <div role="status" aria-label="물건 정보를 불러오는 중">
      <div className="mt-3 flex flex-col gap-4 sm:flex-row">
        <div className="flex-1 space-y-3">
          <div className="flex gap-1.5">
            <Bar className="h-5 w-16" />
            <Bar className="h-5 w-14" />
            <Bar className="ml-auto h-5 w-12" />
          </div>
          <Bar className="h-3 w-48" />
          <Bar className="h-6 w-full max-w-lg" />
          <Bar className="h-4 w-64 max-w-full" />
          <div className="flex gap-2 pt-1">
            <Bar className="h-10 w-28" />
            <Bar className="h-10 w-32" />
          </div>
        </div>
        <Bar className="h-44 w-full sm:h-36 sm:w-52" />
      </div>
      <div className="mt-6 grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-4">
          <Bar className="h-32 w-full rounded-xl" />
          <Bar className="h-40 w-full rounded-xl" />
          <Bar className="h-24 w-full rounded-xl" />
        </div>
        <div className="space-y-4">
          <Bar className="h-72 w-full rounded-xl" />
          <Bar className="h-32 w-full rounded-xl" />
        </div>
      </div>
    </div>
  )
}
