import { type MouseEvent, type ReactNode, useState } from 'react'
import { Link } from 'react-router-dom'
import type { OnbidBidResult, OnbidItemDetail, OnbidRound } from '../api/client'
import { splitLevels } from '../utils/cautionLevels'
import { formatBidTime, formatWon } from '../utils/format'
import { formatAge, formatArea, formatShort, formatYmdDot, isBuilding, isPast, ratioTone } from '../utils/onbidFormat'
import { ONBID_HOME, type Load } from '../utils/useAuctionDetail'
import { ApiProblem } from './ApiProblem'
import { CautionIcon, LevelHint, WarningIcon } from './CautionBadges'

/** 공매 물건의 칸들 — 상세 화면(OnbidDetailPage)과 지도 옆 창(AuctionSidePanel)이 같이 쓴다 */

const DISCLAIMER = '온비드 공개 자료로 본 1차 신호예요. 매각물건명세서·등기부로 꼭 확인하세요.'

export function UsbdBadge({ count }: { count: number | null }) {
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

export function PriceCard({ item: i, feeRate }: { item: OnbidItemDetail; feeRate: number | null }) {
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

export function Facts({ item: i }: { item: OnbidItemDetail }) {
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

/** 머리의 "경고 N건 · 주의 N건" — 누르면 아래 칸(#cautions)으로. 주소는 그대로 둔다 (지도 옆 창에서도 쓰므로) */
export function LevelChips({ item: i }: { item: OnbidItemDetail }) {
  const { warnings, cautions } = splitLevels(i.cautions)
  const jump = (e: MouseEvent) => {
    e.preventDefault()
    document.getElementById('cautions')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }
  return (
    <>
      {warnings.length > 0 && (
        <a
          href="#cautions"
          onClick={jump}
          className="inline-flex items-center gap-1 rounded-md border border-red-300 px-1.5 py-0.5 font-bold text-red-700 hover:bg-red-50 dark:border-red-500/50 dark:text-red-300 dark:hover:bg-red-500/10"
        >
          <WarningIcon size={14} />
          경고 {warnings.length}건
        </a>
      )}
      {cautions.length > 0 && (
        <a
          href="#cautions"
          onClick={jump}
          className="inline-flex items-center gap-1 rounded-md border border-orange-300 px-1.5 py-0.5 font-medium text-orange-700 hover:bg-orange-50 dark:border-orange-500/50 dark:text-orange-400 dark:hover:bg-orange-500/10"
        >
          <CautionIcon size={14} />
          주의 {cautions.length}건
        </a>
      )}
    </>
  )
}

export function CautionSection({ item: i }: { item: OnbidItemDetail }) {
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

export function RoundsSection({ item, rounds, results }: { item: OnbidItemDetail; rounds: Load<OnbidRound[]>; results: Load<OnbidBidResult[]> }) {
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

export function BidResultSection({ results }: { results: Load<OnbidBidResult[]> }) {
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

/** 온비드 원문 — 물건 페이지로 바로 가는 주소는 API 에 없어 물건관리번호로 찾게 한다 */
export function OnbidCard({ item: i }: { item: OnbidItemDetail }) {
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

export function AnalysisCard({ item: i }: { item: OnbidItemDetail }) {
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

export function ExternalIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
    </svg>
  )
}

export function Bar({ className }: { className: string }) {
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

/** ISO 시각 → "12.01 14:05" */
function formatDateTime(iso: string): string {
  const d = new Date(iso)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${p(d.getMonth() + 1)}.${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}
