import { useEffect, useState } from 'react'
import { type Presale, type PresaleCategory, type PresaleModel, type RentalNoticeDetail, fetchPresaleModels } from '../api/client'
import { formatAreaText } from '../utils/area'
import { formatManwon } from '../utils/format'
import type { Stage } from '../utils/noticePlaces'
import type { PresaleFacts } from '../utils/presaleFacts'
import { STAGE_LABEL, isPublicPresale } from '../utils/presaleFilters'
import { DetailSection, ExternalButton, InfoList, Schedule } from './DetailParts'
import { NoticeFileList } from './NoticeFiles'

/** 분양 공고의 칸들 — 상세 화면(PresaleDetailPage)과 지도 옆 창(PresaleSidePanel)이 같이 쓴다 */

export function StageBadge({ stage }: { stage: Stage }) {
  const tone =
    stage === 'open'
      ? 'bg-orange-600 text-white dark:bg-orange-500'
      : stage === 'upcoming'
        ? 'border border-orange-300 text-orange-700 dark:border-orange-500/50 dark:text-orange-400'
        : 'bg-neutral-100 text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400'
  return <span className={`rounded-md px-1.5 py-0.5 text-xs font-medium ${tone}`}>{STAGE_LABEL[stage]}</span>
}

export function PresaleSchedule({ p, moveIn, today }: { p: Presale; moveIn: string | null; today: string }) {
  return (
    <DetailSection title="청약 일정">
      <Schedule
        today={today}
        steps={[
          { label: '모집 공고', from: p.announceDate },
          { label: '청약 접수', from: p.receiptStart, to: p.receiptEnd, note: p.houseType === 'APT' ? '특별공급 · 1순위 · 2순위 순' : undefined },
          { label: '당첨자 발표', from: p.winnerDate },
          { label: '입주 예정', from: null, text: moveIn ?? undefined, offAxis: true },
        ]}
      />
    </DetailSection>
  )
}

export function PresaleOverview({ p, facts }: { p: Presale; facts: PresaleFacts }) {
  return (
    <DetailSection title="공급 개요">
      <InfoList
        rows={[
          ['공급 주체', isPublicPresale(p) ? '공공 분양 (국민)' : '민간 분양 (민영)'],
          ['주택 구분', p.houseType],
          ['공급 세대', facts.households ? `${facts.households.toLocaleString()}세대` : null],
          ['전용면적', facts.area],
          ['시공사', p.builder],
          ['입주 예정', facts.moveIn],
        ]}
      />
    </DetailSection>
  )
}

/** 주택형·분양가 — LH 공고는 청약홈에 주택형이 없다 */
export function PresaleModels({ p }: { p: Presale }) {
  if (!p.houseManageNo || p.category === 'LH') return null
  return (
    <DetailSection title="주택형·분양가">
      <Models houseManageNo={p.houseManageNo} category={p.category} />
    </DetailSection>
  )
}

/** 주택형별 공급 세대·최고 분양가 — 펼칠 때 한 번 부른다 */
export function Models({ houseManageNo, category }: { houseManageNo: string; category: PresaleCategory }) {
  const [models, setModels] = useState<PresaleModel[] | 'loading' | 'error'>('loading')
  useEffect(() => {
    let alive = true
    fetchPresaleModels(houseManageNo, category)
      .then((list) => alive && setModels(list))
      .catch(() => alive && setModels('error'))
    return () => {
      alive = false
    }
  }, [houseManageNo, category])
  if (models === 'loading') return <p className="mt-2 text-xs text-neutral-400">주택형 불러오는 중…</p>
  if (models === 'error') return <p className="mt-2 text-xs text-red-500">주택형 정보를 불러오지 못했어요.</p>
  // 무순위·임의공급은 공급면적을 주지 않는다
  const hasArea = models.some((m) => m.supplyArea)
  return (
    <table className="mt-2 w-full border-t border-neutral-100 pt-2 text-xs dark:border-neutral-800">
      <thead className="text-left text-neutral-400">
        <tr>
          <th className="py-1 font-medium">주택형</th>
          {hasArea && <th className="font-medium">공급면적</th>}
          <th className="font-medium">일반/특별</th>
          <th className="text-right font-medium">최고 분양가</th>
        </tr>
      </thead>
      <tbody>
        {models.map((row, i) => (
          <tr key={i} className="border-t border-neutral-50 dark:border-neutral-800/60">
            <td className="py-1.5">
              <ModelName type={row.houseType} />
            </td>
            {hasArea && <td>{row.supplyArea ? formatAreaText(row.supplyArea) : '-'}</td>}
            <td>
              {row.households ?? '-'} / {row.specialHouseholds ?? '-'}
            </td>
            <td className="text-right">{row.topAmount != null ? formatManwon(row.topAmount) : '-'}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

/** 주택형 — "084.9109A" 를 흔히 부르는 "84A" 와 전용면적으로 */
function ModelName({ type }: { type: string | null }) {
  const [, whole, rest, tail] = type?.trim().match(/^0*(\d+)\.(\d+)\s*(.*)$/) ?? []
  if (!whole) return type ?? '-'
  return (
    <span title={type ?? undefined} className="whitespace-nowrap">
      <span className="font-medium">
        {whole}
        {tail}
      </span>
      <span className="ml-1.5 text-neutral-400">{Number(`${whole}.${rest}`).toLocaleString('ko-KR', { maximumFractionDigits: 2 })}㎡</span>
    </span>
  )
}

/** LH 공고의 단지들 */
export function PresaleComplexes({ complexes }: { complexes: PresaleFacts['complexes'] }) {
  if (complexes.length === 0) return null
  return (
    <DetailSection title="단지" aside={complexes.length > 1 ? `${complexes.length}곳` : undefined}>
      <ul className="divide-y divide-neutral-100 dark:divide-neutral-800">
        {complexes.map((c, i) => (
          <li key={i} className="py-2 first:pt-0 last:pb-0">
            <p className="text-sm font-medium">{c.name ?? '-'}</p>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              {[c.address, c.totalHouseholds ? `${c.totalHouseholds.toLocaleString()}세대` : null, c.exclusiveArea ? `전용 ${formatAreaText(c.exclusiveArea)}` : null, c.moveIn ? `${c.moveIn} 입주` : null]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </li>
        ))}
      </ul>
    </DetailSection>
  )
}

/** 공고 원문·분양 홈페이지·첨부파일 */
export function PresaleLinks({ p, d }: { p: Presale; d: RentalNoticeDetail | null }) {
  return (
    <DetailSection title="공고 원문">
      <div className="space-y-2">
        {p.pblancUrl && (
          <ExternalButton href={p.pblancUrl} primary>
            {p.category === 'LH' ? 'LH 청약플러스 공고 보기' : '청약홈 공고 보기'}
          </ExternalButton>
        )}
        {p.homepage && <ExternalButton href={p.homepage.startsWith('http') ? p.homepage : `https://${p.homepage}`}>분양 홈페이지</ExternalButton>}
        {!p.pblancUrl && !p.homepage && <p className="text-sm text-neutral-400">원문 링크가 없어요.</p>}
      </div>
      {d && <NoticeFileList files={d.files} />}
    </DetailSection>
  )
}
