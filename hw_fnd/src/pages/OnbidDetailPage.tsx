import { type ReactNode, useEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import {
  ApiError,
  type OnbidBidResult,
  type OnbidItemDetail,
  type OnbidRound,
  fetchOnbidBidResults,
  fetchOnbidItem,
  fetchOnbidRounds,
} from '../api/client'
import { ApiProblem } from '../components/ApiProblem'
import { CautionIcon, LevelHint, WarningIcon } from '../components/CautionBadges'
import { splitLevels } from '../utils/cautionLevels'
import { BidRateStatsChart } from '../components/BidRateStatsChart'
import { MarketComparePanel } from '../components/MarketComparePanel'
import { OnbidLocationMap } from '../components/OnbidLocationMap'
import { useAuthStore, useCurrentUser } from '../store/authStore'
import { AUTH_REQUIRED_MESSAGE, useUiStore } from '../store/uiStore'
import { formatBidTime, formatWon } from '../utils/format'
import {
  daysLeft,
  dDay,
  formatAge,
  formatArea,
  formatShort,
  formatYmdDot,
  isBuilding,
  isPast,
  ratioTone,
} from '../utils/onbidFormat'

const ONBID_HOME = 'https://www.onbid.co.kr'
const DISCLAIMER = '온비드 공개 자료로 본 1차 신호예요. 매각물건명세서·등기부로 꼭 확인하세요.'

type Load<T> = { state: 'loading' } | { state: 'error'; error: unknown } | { state: 'ok'; data: T }

/** 목록 하나를 따로 불러온다 — 회차 이력·입찰 결과는 실패해도 상세는 보인다 */
function useList<T>(id: string, load: (id: string, signal: AbortSignal) => Promise<T[]>): Load<T[]> {
  const [result, setResult] = useState<{ id: string; load: Load<T[]> }>({ id, load: { state: 'loading' } })
  useEffect(() => {
    const controller = new AbortController()
    load(id, controller.signal)
      .then((data) => setResult({ id, load: { state: 'ok', data } }))
      .catch((error) => !controller.signal.aborted && setResult({ id, load: { state: 'error', error } }))
    return () => controller.abort()
  }, [id, load])
  return result.id === id ? result.load : { state: 'loading' }
}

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
          <RoundsSection item={i} rounds={rounds} results={results} />
          <BidResultSection results={results} />
          {/* 같은 시도 안 시군구별 낙찰가율 — 이 물건이 얼마에 팔릴지 가늠해 본다 */}
          <BidRateStatsChart sdNm={i.sdNm ?? undefined} />
        </div>
        <aside className="min-w-0 space-y-4">
          <LocationCard item={i} />
          <OnbidCard item={i} />
          <AnalysisCard item={i} />
        </aside>
      </div>
    </>
  )
}

// ───────────────────────── 머리 ─────────────────────────

function Header({ item: i }: { item: OnbidItemDetail }) {
  const user = useCurrentUser()
  const toggleLikeAuction = useAuthStore((s) => s.toggleLikeAuction)
  const openAuthModal = useUiStore((s) => s.openAuthModal)
  const [photoFailed, setPhotoFailed] = useState(false)
  const id = String(i.onbidCltrno)
  const liked = !!user?.likedAuctionIds.includes(id)
  const like = () => (user ? toggleLikeAuction(id) : openAuthModal(AUTH_REQUIRED_MESSAGE))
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
          <button
            type="button"
            onClick={like}
            aria-pressed={liked}
            className={[
              'flex h-10 cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-sm font-medium transition-colors',
              liked
                ? 'border-orange-500 text-orange-600 dark:border-orange-400 dark:text-orange-400'
                : 'border-neutral-200 text-neutral-600 hover:border-neutral-400 dark:border-neutral-700 dark:text-neutral-300 dark:hover:border-neutral-500',
            ].join(' ')}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill={liked ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden>
              <path d="M12 20s-7-4.4-9.2-9A5 5 0 0 1 12 6a5 5 0 0 1 9.2 5c-2.2 4.6-9.2 9-9.2 9z" />
            </svg>
            {liked ? '관심 물건' : '관심 담기'}
          </button>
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

function UsbdBadge({ count }: { count: number | null }) {
  if (!count) {
    return (
      <span className="inline-block rounded-md border border-neutral-200 px-1.5 py-0.5 text-xs text-neutral-500 dark:border-neutral-700 dark:text-neutral-400">
        신건
      </span>
    )
  }
  return (
    <span className="inline-block rounded-md border border-orange-300 px-1.5 py-0.5 text-xs font-medium text-orange-700 dark:border-orange-500/50 dark:text-orange-300">
      유찰 {count}회
    </span>
  )
}

// ───────────────────────── 가격·면적 ─────────────────────────

function PriceCard({ item: i, feeRate }: { item: OnbidItemDetail; feeRate: number | null }) {
  const gap = i.apslEvlAmt != null && i.lowstBidPrc != null ? i.apslEvlAmt - i.lowstBidPrc : null
  return (
    <Section title="가격">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs text-neutral-500 dark:text-neutral-400">최저입찰가</p>
          <p className="mt-0.5 text-2xl font-bold tracking-tight">{i.lowstBidPrc == null ? '비공개' : formatWon(i.lowstBidPrc)}</p>
          <p className="mt-1 text-sm text-neutral-500 dark:text-neutral-400">
            감정가 <span className="text-neutral-700 dark:text-neutral-200">{formatWon(i.apslEvlAmt)}</span>
          </p>
        </div>
        {i.lowstRatio != null && (
          <div className="flex flex-col items-end gap-1" title="최저입찰가 ÷ 감정가">
            <span className="text-xs text-neutral-400">감정가 대비</span>
            <span
              className={[
                'rounded-lg px-2.5 py-1.5 text-lg leading-none font-bold',
                i.lowstRatio <= 70
                  ? 'bg-orange-600 text-white dark:bg-orange-500'
                  : 'bg-neutral-100 text-neutral-700 dark:bg-neutral-700 dark:text-neutral-200',
              ].join(' ')}
            >
              {i.lowstRatio}%
            </span>
          </div>
        )}
      </div>
      {(gap != null && gap !== 0) || (feeRate != null && i.lowstBidPrc != null) ? (
        <ul className="mt-4 space-y-1 border-t border-neutral-100 pt-3 text-sm text-neutral-600 dark:border-neutral-800 dark:text-neutral-300">
          {gap != null && gap > 0 && (
            <li>
              감정가보다 <span className="font-semibold text-orange-600 dark:text-orange-400">{formatWon(gap)}</span> 낮게 시작해요
            </li>
          )}
          {gap != null && gap < 0 && <li>감정가보다 {formatWon(-gap)} 높게 시작해요</li>}
          {feeRate != null && i.lowstBidPrc != null && (
            <li>
              입찰보증금 {feeRate}% — 약 {formatWon(Math.round((i.lowstBidPrc * feeRate) / 100))}
            </li>
          )}
        </ul>
      ) : null}
    </Section>
  )
}

function Facts({ item: i }: { item: OnbidItemDetail }) {
  const building = isBuilding(i)
  const age = formatAge(i.useAprDay)
  const rows: Array<[string, ReactNode]> = [['용도', [i.usgMclsNm, i.usgSclsNm].filter(Boolean).join(' · ') || '-']]
  if (building && i.bldSqms != null) rows.push(['건물면적', formatArea(i.bldSqms)])
  if (i.landSqms != null) rows.push(['토지면적', formatArea(i.landSqms)])
  if (building) {
    const ageCell = age ? (
      <span title={`사용승인일 ${formatYmdDot(i.useAprDay)}`}>{age}</span>
    ) : (
      <span className="text-neutral-400">{i.buildingChecked ? '건축물대장에 사용승인일 없음' : '건축물대장 확인 전'}</span>
    )
    rows.push(['연식', ageCell])
  }
  const period = (
    <>
      {formatBidTime(i.bidBgngDt)} ~ <span className="whitespace-nowrap">{formatBidTime(i.bidEndDt)}</span>
    </>
  )
  rows.push(
    ['입찰 기간', period],
    ['유찰', i.usbdNft ? `${i.usbdNft}회` : '없음 (신건)'],
    ['처분기관', i.orgNm ?? '-'],
    ['재산 종류', [i.prptDivNm, i.dspsMthodNm].filter(Boolean).join(' · ') || '-'],
  )
  return (
    <Section title="물건 정보">
      <dl className="grid gap-x-6 gap-y-2.5 text-sm sm:grid-cols-2">
        {rows.map(([k, v]) => (
          <div key={k} className="flex min-w-0 gap-3">
            <dt className="w-16 shrink-0 text-neutral-500 dark:text-neutral-400">{k}</dt>
            <dd className="min-w-0 break-words text-neutral-800 dark:text-neutral-100">{v}</dd>
          </div>
        ))}
      </dl>
    </Section>
  )
}

// ───────────────────────── 주의사항 ─────────────────────────

/** 머리의 "경고 N건 · 주의 N건" — 누르면 아래 칸으로 */
function LevelChips({ item: i }: { item: OnbidItemDetail }) {
  const { warnings, cautions } = splitLevels(i.cautions)
  return (
    <>
      {warnings.length > 0 && (
        <a
          href="#cautions"
          className="inline-flex items-center gap-1 rounded-md border border-red-300 px-1.5 py-0.5 font-bold text-red-700 hover:bg-red-50 dark:border-red-500/50 dark:text-red-300 dark:hover:bg-red-500/10"
        >
          <WarningIcon size={14} />
          경고 {warnings.length}건
        </a>
      )}
      {cautions.length > 0 && (
        <a
          href="#cautions"
          className="inline-flex items-center gap-1 rounded-md border border-orange-300 px-1.5 py-0.5 font-medium text-orange-700 hover:bg-orange-50 dark:border-orange-500/50 dark:text-orange-400 dark:hover:bg-orange-500/10"
        >
          <CautionIcon size={14} />
          주의 {cautions.length}건
        </a>
      )}
    </>
  )
}

function CautionSection({ item: i }: { item: OnbidItemDetail }) {
  const has = i.cautions.length > 0
  const { warnings, cautions } = splitLevels(i.cautions)
  return (
    <Section
      id="cautions"
      title="입찰 전에 확인할 것"
      tone={warnings.length > 0 ? 'danger' : undefined}
      aside={
        i.cautionCheckedAt ? (
          <span className="text-xs text-neutral-400">{formatDateTime(i.cautionCheckedAt)} 확인</span>
        ) : undefined
      }
    >
      {has ? (
        <>
          <div className="space-y-4 text-sm">
            {warnings.length > 0 && (
              <div>
                <p className="mb-1.5 flex items-center gap-1.5 text-xs font-bold text-red-700 dark:text-red-300">
                  경고 — 인수·추가 부담 위험 <LevelHint level="WARNING" />
                </p>
                <ul className="space-y-2">
                  {warnings.map((c) => (
                    <li key={c.code + c.message} className="flex gap-2">
                      <span className="mt-0.5">
                        <WarningIcon size={16} />
                      </span>
                      <span className="font-medium text-neutral-900 dark:text-neutral-50">{c.message}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {cautions.length > 0 && (
              <div>
                <p className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-orange-700 dark:text-orange-400">
                  주의 — 확인 필요 <LevelHint level="CAUTION" />
                </p>
                <ul className="space-y-2">
                  {cautions.map((c) => (
                    <li key={c.code + c.message} className="flex gap-2">
                      <span className="mt-0.5">
                        <CautionIcon size={16} />
                      </span>
                      <span className="text-neutral-800 dark:text-neutral-100">{c.message}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
          {!i.cautionChecked && (
            <p className="mt-3 text-xs text-neutral-500 dark:text-neutral-400">
              물건명·지분만 본 결과예요. 임대차·점유 정보는 아직 확인하지 않았어요.
            </p>
          )}
        </>
      ) : i.cautionChecked ? (
        <p className="flex items-center gap-2 text-sm text-neutral-700 dark:text-neutral-200">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="text-neutral-400" aria-hidden>
            <path d="m5 12 5 5L20 7" />
          </svg>
          확인된 주의 없음
        </p>
      ) : (
        <p className="text-sm text-neutral-600 dark:text-neutral-300">
          아직 확인 전이에요. 물건명·지분에서는 주의할 점을 찾지 못했고, 임대차·점유 정보는 아직 보지 않았어요.
        </p>
      )}
      <p className="mt-3 text-xs text-neutral-400">{DISCLAIMER}</p>
    </Section>
  )
}

// ───────────────────────── 회차 이력·입찰 결과 ─────────────────────────

function RoundsSection({ item, rounds, results }: { item: OnbidItemDetail; rounds: Load<OnbidRound[]>; results: Load<OnbidBidResult[]> }) {
  const byRound = new Map<number, OnbidBidResult>()
  if (results.state === 'ok') results.data.forEach((r) => byRound.set(r.pbctCdtnNo, r))

  return (
    <Section title="회차 이력" aside={rounds.state === 'ok' && rounds.data.length > 0 ? <Count n={rounds.data.length} unit="회차" /> : undefined}>
      {rounds.state === 'loading' && <RowsSkeleton rows={3} />}
      {rounds.state === 'error' && <ApiProblem error={rounds.error} />}
      {rounds.state === 'ok' && rounds.data.length === 0 && (
        <Empty>회차 이력을 아직 받지 못했어요. 공고 상세를 수집하면 유찰될 때마다 최저가가 내려간 기록이 보여요.</Empty>
      )}
      {rounds.state === 'ok' && rounds.data.length > 0 && (
        <div className="-mx-4 overflow-x-auto sm:mx-0">
          <table className="w-full text-sm">
            <thead className="text-xs text-neutral-500 dark:text-neutral-400">
              <tr className="border-b border-neutral-100 dark:border-neutral-800">
                <th className="py-2 pr-3 pl-4 text-left font-semibold sm:pl-0">회차</th>
                <th className="hidden px-3 py-2 text-left font-semibold sm:table-cell">입찰 기간</th>
                <th className="px-3 py-2 text-right font-semibold">최저입찰가</th>
                <th className="py-2 pr-4 pl-3 text-left font-semibold sm:pr-0">결과</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
              {rounds.data.map((r) => {
                const current = String(r.pbctCdtnNo) === item.pbctCdtnNo
                const result = roundResult(r, byRound.get(r.pbctCdtnNo))
                return (
                  <tr key={r.pbctCdtnNo} className={current ? 'bg-orange-50/70 dark:bg-orange-500/10' : undefined}>
                    <td className="py-2.5 pr-3 pl-4 align-top whitespace-nowrap sm:pl-0">
                      <span className="font-medium">{roundLabel(r)}</span>
                      {current && <span className="ml-1.5 rounded bg-orange-600 px-1 py-0.5 text-[10px] font-semibold text-white dark:bg-orange-500">지금</span>}
                      <p className="mt-0.5 text-xs text-neutral-400 sm:hidden">
                        {formatShort(r.bidBgngDt)} ~ {formatShort(r.bidEndDt)}
                      </p>
                    </td>
                    <td className="hidden px-3 py-2.5 align-top whitespace-nowrap text-neutral-600 sm:table-cell dark:text-neutral-300">
                      {formatShort(r.bidBgngDt)} ~ {formatShort(r.bidEndDt)}
                    </td>
                    <td className="px-3 py-2.5 text-right align-top whitespace-nowrap">
                      <p className="font-medium">{formatWon(r.lowstBidPrc)}</p>
                      {r.lowstRatio != null && <p className={`text-xs ${ratioTone(r.lowstRatio)}`}>{r.lowstRatio}%</p>}
                    </td>
                    <td className="py-2.5 pr-4 pl-3 align-top sm:pr-0">
                      <p className={result.tone}>{result.label}</p>
                      {result.detail && <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">{result.detail}</p>}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </Section>
  )
}

function roundLabel(r: OnbidRound): string {
  const nsq = r.pbctNsq && /^\d+$/.test(r.pbctNsq) ? `${Number(r.pbctNsq)}회차` : (r.pbctNsq ?? '-')
  return r.pbctsn && /^\d+$/.test(r.pbctsn) ? `${nsq} ${Number(r.pbctsn)}차` : nsq
}

/** 회차 결과 — 입찰 결과가 있으면 그것, 없으면 날짜로 진행 중·예정을 가린다 */
function roundResult(r: OnbidRound, result: OnbidBidResult | undefined): { label: string; detail?: string; tone: string } {
  if (result?.sold) {
    return {
      label: '낙찰',
      detail: `${formatWon(result.scfbAmt)}${result.apslScfbRatio != null ? ` (${result.apslScfbRatio}%)` : ''}`,
      tone: 'font-semibold text-orange-600 dark:text-orange-400',
    }
  }
  if (result) {
    return { label: result.pbctStatNm ?? '유찰', detail: result.rtrcnRsn ?? undefined, tone: 'text-neutral-700 dark:text-neutral-200' }
  }
  if (!isPast(r.bidEndDt)) {
    return isPast(r.bidBgngDt)
      ? { label: '입찰 중', tone: 'font-medium text-neutral-900 dark:text-neutral-50' }
      : { label: '예정', tone: 'text-neutral-500 dark:text-neutral-400' }
  }
  return { label: r.pbctStatNm ?? '결과 대기', tone: 'text-neutral-500 dark:text-neutral-400' }
}

function BidResultSection({ results }: { results: Load<OnbidBidResult[]> }) {
  // 최근 개찰이 위로
  const list = results.state === 'ok' ? [...results.data].reverse() : []
  return (
    <Section title="입찰 결과">
      {results.state === 'loading' && <RowsSkeleton rows={2} />}
      {results.state === 'error' && <ApiProblem error={results.error} />}
      {results.state === 'ok' && list.length === 0 && (
        <Empty>아직 입찰 결과가 없어요. 개찰이 끝나면 낙찰가·낙찰가율·입찰자 수를 받아 와요.</Empty>
      )}
      {list.length > 0 && (
        <ul className="space-y-2">
          {list.map((r) => (
            <li key={r.pbctCdtnNo} className="rounded-lg border border-neutral-100 p-3 dark:border-neutral-800">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                <span
                  className={[
                    'rounded-md px-1.5 py-0.5 font-semibold',
                    r.sold
                      ? 'bg-orange-600 text-white dark:bg-orange-500'
                      : 'bg-neutral-100 text-neutral-600 dark:bg-neutral-700/60 dark:text-neutral-300',
                  ].join(' ')}
                >
                  {r.sold ? '낙찰' : (r.pbctStatNm ?? '유찰')}
                </span>
                <span className="text-neutral-500 dark:text-neutral-400">
                  {formatBidTime(r.opbdDt)} 개찰
                  {r.pbctNsq && /^\d+$/.test(r.pbctNsq) && ` · ${Number(r.pbctNsq)}회차`}
                </span>
              </div>
              {r.sold ? (
                <dl className="mt-2 grid grid-cols-3 gap-2 text-sm">
                  <Stat label="낙찰가" value={formatWon(r.scfbAmt)} strong />
                  <Stat label="낙찰가율" value={r.apslScfbRatio != null ? `${r.apslScfbRatio}%` : '-'} />
                  <Stat label="입찰자" value={r.vldBddrNope != null ? `${r.vldBddrNope}명` : '-'} />
                </dl>
              ) : (
                <p className="mt-1.5 text-sm text-neutral-600 dark:text-neutral-300">
                  {r.rtrcnRsn ?? '낙찰되지 않았어요'}
                  {r.vldBddrNope != null && <span className="text-neutral-400"> · 입찰자 {r.vldBddrNope}명</span>}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </Section>
  )
}

function Stat({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-neutral-400">{label}</dt>
      <dd className={strong ? 'font-bold' : 'font-medium text-neutral-700 dark:text-neutral-200'}>{value}</dd>
    </div>
  )
}

// ───────────────────────── 옆 칸 ─────────────────────────

function LocationCard({ item: i }: { item: OnbidItemDetail }) {
  const hasPoint = i.lat != null && i.lng != null
  const approx = i.geoStatus === 'APPROX'
  return (
    <Section title="위치">
      {hasPoint ? (
        <div className="-mx-4 -mt-1 mb-3 h-56 overflow-hidden border-y border-neutral-200 sm:mx-0 sm:rounded-lg sm:border dark:border-neutral-800">
          <OnbidLocationMap lat={i.lat!} lng={i.lng!} approx={approx} />
        </div>
      ) : null}
      <p className="text-sm text-neutral-700 dark:text-neutral-200">{i.displayAddress ?? ([i.sdNm, i.sggNm, i.emdNm].filter(Boolean).join(' ') || '주소 미상')}</p>
      {approx && <p className="mt-1 text-xs text-neutral-400">지번으로 찾지 못해 읍면동 중심에 표시했어요.</p>}
      {!hasPoint && (
        <p className="mt-1 text-xs text-neutral-400">
          {i.geoStatus === 'FAILED' ? '지도에서 위치를 찾지 못했어요.' : '아직 지도 위치를 찾는 중이에요.'}
        </p>
      )}
      {hasPoint && (
        <a
          href={`https://map.kakao.com/link/map/${encodeURIComponent(i.displayAddress ?? i.cltrMngNo ?? '공매 물건')},${i.lat},${i.lng}`}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-2 inline-flex items-center gap-1 text-xs text-neutral-500 hover:text-neutral-800 dark:text-neutral-400 dark:hover:text-neutral-100"
        >
          카카오맵에서 크게 보기
          <ExternalIcon />
        </a>
      )}
    </Section>
  )
}

/** 온비드 원문 — 물건 페이지로 바로 가는 주소는 API 에 없어 물건관리번호로 찾게 한다 */
function OnbidCard({ item: i }: { item: OnbidItemDetail }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    if (!i.cltrMngNo) return
    try {
      await navigator.clipboard.writeText(i.cltrMngNo)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      // 복사가 막혀 있으면 번호를 직접 고르면 된다
    }
  }
  return (
    <Section title="온비드 원문">
      <p className="text-xs text-neutral-500 dark:text-neutral-400">
        매각물건명세서·감정평가서·사진은 온비드에서 물건관리번호로 찾아보세요.
      </p>
      <div className="mt-2 flex items-center gap-2">
        <code className="min-w-0 flex-1 truncate rounded-md bg-neutral-100 px-2 py-1.5 text-sm select-all dark:bg-neutral-800">
          {i.cltrMngNo ?? '-'}
        </code>
        {i.cltrMngNo && (
          <button
            type="button"
            onClick={copy}
            className="h-8 shrink-0 cursor-pointer rounded-md border border-neutral-200 px-2.5 text-xs text-neutral-600 hover:border-neutral-400 dark:border-neutral-700 dark:text-neutral-300 dark:hover:border-neutral-500"
          >
            {copied ? '복사됨' : '복사'}
          </button>
        )}
      </div>
      <a
        href={ONBID_HOME}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-3 flex h-9 items-center justify-center gap-1.5 rounded-lg border border-neutral-200 text-sm font-medium text-neutral-700 hover:border-neutral-400 dark:border-neutral-700 dark:text-neutral-200 dark:hover:border-neutral-500"
      >
        온비드 열기
        <ExternalIcon />
      </a>
    </Section>
  )
}

function AnalysisCard({ item: i }: { item: OnbidItemDetail }) {
  const targetKey = i.cltrMngNo ?? String(i.onbidCltrno)
  return (
    <Section title="등기부 분석">
      <p className="text-xs leading-relaxed text-neutral-500 dark:text-neutral-400">
        인터넷등기소에서 등기부등본 PDF 를 받아 올리면 말소기준권리와 인수 권리를 판정하고, JEV 가 쉬운 말로 풀어줘요.
      </p>
      <Link
        to={`/analysis?target=${encodeURIComponent(targetKey)}`}
        className="btn-accent mt-3 flex h-10 items-center justify-center rounded-lg text-sm font-semibold"
      >
        AI 등기분석으로 이동
      </Link>
    </Section>
  )
}

// ───────────────────────── 공통 조각 ─────────────────────────

function Section({
  id,
  title,
  aside,
  tone,
  children,
}: {
  id?: string
  title: string
  aside?: ReactNode
  tone?: 'danger'
  children: ReactNode
}) {
  return (
    <section
      id={id}
      aria-label={title}
      className={[
        'scroll-mt-20 rounded-xl border p-4 sm:p-5',
        tone === 'danger'
          ? 'border-red-200 bg-red-50/40 dark:border-red-500/30 dark:bg-red-500/5'
          : 'border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-800/40',
      ].join(' ')}
    >
      <div className="mb-3 flex items-baseline justify-between gap-2">
        <h2 className={['text-sm font-bold', tone === 'danger' ? 'text-red-700 dark:text-red-300' : ''].join(' ')}>{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  )
}

function Count({ n, unit }: { n: number; unit: string }) {
  return (
    <span className="text-xs text-neutral-400">
      {n}
      {unit}
    </span>
  )
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="py-2 text-sm text-neutral-500 dark:text-neutral-400">{children}</p>
}

function ExternalIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
    </svg>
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

function Bar({ className }: { className: string }) {
  return <div className={`animate-pulse rounded-md bg-neutral-100 dark:bg-neutral-800 ${className}`} />
}

function RowsSkeleton({ rows }: { rows: number }) {
  return (
    <div className="space-y-2" aria-hidden>
      {Array.from({ length: rows }, (_, n) => (
        <Bar key={n} className="h-9 w-full" />
      ))}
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

/** ISO 시각 → "12.01 14:05" */
function formatDateTime(iso: string): string {
  const d = new Date(iso)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${p(d.getMonth() + 1)}.${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}
