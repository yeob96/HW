import type { ReactNode } from 'react'
import type { NoticeFile, RentalNotice, RentalNoticeDetail } from '../api/client'
import { formatAreaText } from '../utils/area'
import { rentalCriteria } from '../utils/eligibility'
import { formatWon } from '../utils/format'
import { DetailSection, ExternalButton, InfoList, Schedule } from './DetailParts'
import { NoticeFileList } from './NoticeFiles'

/** 임대 공고의 칸들 — 상세 화면(RentalDetailPage)과 지도 옆 창(RentalSidePanel)이 같이 쓴다 */

export function StatusBadge({ status }: { status: string }) {
  const tone =
    status === '접수중'
      ? 'bg-orange-600 text-white dark:bg-orange-500'
      : status === '공고중' || status === '정정공고중'
        ? 'border border-orange-300 text-orange-700 dark:border-orange-500/50 dark:text-orange-400'
        : 'bg-neutral-100 text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400'
  return <span className={`rounded-md px-1.5 py-0.5 text-xs font-medium ${tone}`}>{status}</span>
}

/** 모집 공고 → 접수 → 발표 */
export function RentalSchedule({ n, today }: { n: RentalNotice; today: string }) {
  return (
    <DetailSection title="일정">
      <Schedule
        today={today}
        steps={[
          { label: '모집 공고', from: n.postedDate },
          n.receiptStart ? { label: '청약 접수', from: n.receiptStart, to: n.receiptEnd } : { label: '접수 마감일', from: n.closeDate },
          { label: '당첨자 발표', from: n.winnerDate },
        ]}
      />
    </DetailSection>
  )
}

export function RentalTerms({ n, d }: { n: RentalNotice; d: RentalNoticeDetail | null }) {
  return (
    <DetailSection title="임대 조건">
      <InfoList rows={termRows(n, d)} />
      {!n.deposit && !n.monthlyRent && <p className="mt-2 text-xs text-neutral-400">임대료는 공고문에서 확인해 주세요 (매입·전세임대는 주택마다 달라요).</p>}
    </DetailSection>
  )
}

/** 임대 조건 줄 — 마이홈 목록 값에 LH 원문(전용면적·총 세대수·입주 시기)을 더한다. 값 없는 줄은 InfoList 가 뺀다 */
function termRows(n: RentalNotice, d: RentalNoticeDetail | null): [string, ReactNode][] {
  // 보증금이 가장 낮은 단지의 계약금·잔금 (보증금 '…부터'와 같은 단지)
  const cheapest = n.complexes.filter((c) => c.deposit).sort((a, b) => a.deposit! - b.deposit!)[0]
  const split = cheapest && (cheapest.contractPay || cheapest.balance)
    ? [cheapest.contractPay && `계약금 ${formatWon(cheapest.contractPay)}`, cheapest.middlePay && `중도금 ${formatWon(cheapest.middlePay)}`, cheapest.balance && `잔금 ${formatWon(cheapest.balance)}`].filter(Boolean).join(' · ')
    : null
  const distinct = (xs: (string | null | undefined)[]) => [...new Set(xs.filter((x): x is string => !!x))]
  const houseTypes = distinct(n.complexes.map((c) => c.houseType))
  const heating = distinct([...n.complexes.map((c) => c.heating), ...(d?.complexes ?? []).map((c) => c.heating)])
  const areas = distinct((d?.complexes ?? []).map((c) => c.exclusiveArea))
  const total = (d?.complexes ?? []).reduce((sum, c) => sum + (c.totalHouseholds ?? 0), 0)
  const moveIns = distinct((d?.complexes ?? []).map((c) => c.moveIn))
  const thisMonth = new Date().toISOString().slice(0, 7).replace('-', '.')
  return [
    [
      '임대보증금',
      n.deposit ? (
        <>
          {formatWon(n.deposit)}부터
          {split && <span className="ml-2 text-xs text-neutral-500 dark:text-neutral-400">{split}</span>}
        </>
      ) : null,
    ],
    ['월 임대료', n.monthlyRent ? `${formatWon(n.monthlyRent)}부터` : null],
    ['주택 유형', houseTypes.join(' · ') || null],
    ['전용면적', areas.length ? areas.map(formatAreaText).join(' · ') : null],
    ['공급 호수', n.households ? `${n.households.toLocaleString()}호` : null],
    ['총 세대수', total > 0 ? `${total.toLocaleString()}세대` : null],
    ['난방', heating.join(' · ') || null],
    // 이미 지은 단지(입주 시기가 지남)는 '입주', 아니면 '입주 예정'
    [moveIns.length && moveIns.every((m) => m <= thisMonth) ? '입주' : '입주 예정', moveIns.length ? moveIns.join(' · ') + (moveIns.every((m) => m <= thisMonth) ? ' (입주 완료 단지)' : '') : null],
    ['단지', n.complexes.length > 1 ? `${n.complexes.length}곳` : null],
    ['공급 유형', n.type],
    ['공급 기관', n.supplier],
  ]
}

/** 단지마다의 공급 호수·임대료 표 */
export function RentalComplexTable({ n }: { n: RentalNotice }) {
  if (n.complexes.length === 0) return null
  return (
    <DetailSection title="단지별 공급" aside={`${n.complexes.length}곳`}>
      <div className="-mx-1 overflow-x-auto">
        <table className="w-full min-w-[560px] text-sm">
          <thead className="text-left text-xs text-neutral-500 dark:text-neutral-400">
            <tr>
              <th className="px-1 py-1.5 font-medium">단지</th>
              <th className="px-1 font-medium">공급</th>
              <th className="px-1 text-right font-medium">보증금</th>
              <th className="px-1 text-right font-medium">월 임대료</th>
              <th className="px-1 font-medium">난방</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
            {n.complexes.map((c, i) => (
              <tr key={i}>
                <td className="max-w-72 px-1 py-2">
                  <p className="font-medium">{c.name ?? '-'}</p>
                  <p className="truncate text-xs text-neutral-500 dark:text-neutral-400">{[c.houseType, c.address].filter(Boolean).join(' · ')}</p>
                </td>
                <td className="px-1 text-xs whitespace-nowrap">{c.households ? `${c.households.toLocaleString()}호` : '-'}</td>
                <td
                  className="px-1 text-right text-xs whitespace-nowrap"
                  title={c.deposit ? `계약금 ${formatWon(c.contractPay)} · 중도금 ${formatWon(c.middlePay)} · 잔금 ${formatWon(c.balance)}` : undefined}
                >
                  {c.deposit ? formatWon(c.deposit) : '-'}
                </td>
                <td className="px-1 text-right text-xs whitespace-nowrap">{c.monthlyRent ? formatWon(c.monthlyRent) : '-'}</td>
                <td className="px-1 text-xs whitespace-nowrap">{c.heating ?? '-'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </DetailSection>
  )
}

/** 공고 원문·첨부파일·문의 */
export function RentalLinks({ n, d }: { n: RentalNotice; d: RentalNoticeDetail | null }) {
  return (
    <DetailSection title="공고 원문">
      <div className="space-y-2">
        {n.url && (
          <ExternalButton href={n.url} primary>
            {n.supplier ?? '공급기관'} 공고 보기
          </ExternalButton>
        )}
        {n.myhomeUrl && n.myhomeUrl !== n.url && <ExternalButton href={n.myhomeUrl}>마이홈포털에서 보기</ExternalButton>}
        {!n.url && !n.myhomeUrl && <p className="text-sm text-neutral-400">원문 링크가 없어요.</p>}
      </div>
      {d && <NoticeFileList files={d.files} />}
      {n.contact && <p className="mt-3 text-xs break-keep text-neutral-500 dark:text-neutral-400">문의 · {n.contact}</p>}
    </DetailSection>
  )
}

/**
 * 신청 자격 — 공통(무주택) + 계층별(청년·신혼부부 …) 해당 조건·소득 기준. 규칙표가 없는 유형은 공고문으로 안내.
 * 자산·자동차, 거주지·가구원수별 가산 같은 세부 기준은 공고문에만 있어 끝에 공고문 링크
 */
export function EligibilitySection({ n, noticeFile }: { n: RentalNotice; noticeFile: NoticeFile | null }) {
  const { crowds, common } = rentalCriteria(n)
  return (
    <DetailSection title="신청 자격" aside={crowds.length > 1 ? `${crowds.length}개 계층` : undefined}>
      <ul className="space-y-1 text-sm">
        {common.map((c) => (
          <li key={c} className="flex items-center gap-2 text-neutral-700 dark:text-neutral-200">
            <CheckIcon />
            {c}
          </li>
        ))}
      </ul>
      {crowds.length > 0 ? (
        <div className="mt-3 overflow-hidden rounded-lg border border-neutral-200 dark:border-neutral-800">
          <table className="w-full text-sm">
            <thead className="bg-neutral-50 text-left text-xs text-neutral-500 dark:bg-neutral-800/60 dark:text-neutral-400">
              <tr>
                <th className="px-2 py-2 sm:px-3 font-medium">대상</th>
                <th className="px-2 py-2 sm:px-3 font-medium break-keep">해당 조건</th>
                <th className="px-2 py-2 sm:px-3 font-medium break-keep">소득 <span className="font-normal">(도시근로자 기준)</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
              {crowds.map((c) => (
                <tr key={c.crowd}>
                  <td className="px-2 py-2 sm:px-3 font-semibold whitespace-nowrap">{c.crowd === '일반' ? '일반 공급' : c.crowd}</td>
                  <td className="px-2 py-2 sm:px-3 break-keep text-neutral-700 dark:text-neutral-200">{c.who ?? '—'}</td>
                  <td className="px-2 py-2 sm:px-3 break-keep text-neutral-700 dark:text-neutral-200">{c.income}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="mt-3 text-sm text-neutral-500 dark:text-neutral-400">{n.type ?? '이 유형'}은 계층별 기준을 아직 정리하지 못했어요 — 공고문에서 확인해 주세요.</p>
      )}
      <p className="mt-3 text-xs break-keep text-neutral-500 dark:text-neutral-400">
        자산·자동차 기준, 가구원 수·맞벌이 소득 가산, 거주지 우선순위는 공고마다 달라요 — 정확한 기준은{' '}
        {noticeFile ? (
          <a href={noticeFile.url} target="_blank" rel="noopener noreferrer" className="font-semibold text-orange-600 underline-offset-2 hover:underline dark:text-orange-400">
            공고문
          </a>
        ) : n.url ? (
          <a href={n.url} target="_blank" rel="noopener noreferrer" className="font-semibold text-orange-600 underline-offset-2 hover:underline dark:text-orange-400">
            공고 원문
          </a>
        ) : (
          '공고문'
        )}
        에서 확인해 주세요.
      </p>
    </DetailSection>
  )
}

function CheckIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="shrink-0 text-orange-500">
      <path d="m5 12 5 5L20 7" />
    </svg>
  )
}
