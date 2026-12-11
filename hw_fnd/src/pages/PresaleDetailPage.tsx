import { useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { type Presale, fetchPresale } from '../api/client'
import { DetailSection, DetailShell, ExternalButton, InfoList, Schedule } from '../components/DetailParts'
import { ToneDot } from '../components/EventCalendar'
import { CommunityPanel } from '../components/CommunityPanel'
import { FavoriteButton } from '../components/FavoriteButton'
import { LocationPanel } from '../components/LocationPanel'
import { Models } from './PresalePage'
import { presaleFavorite } from '../utils/favoriteSnapshots'
import { useRecordView } from '../utils/useRecordView'

/**
 * 분양 공고 상세 — 갤러리·카드·목록에서 새 탭으로 연다 (공매 상세처럼).
 * 공급 개요·주택형별 분양가·청약 일정, 청약홈 공고 원문과 분양 홈페이지 링크.
 */
export function PresaleDetailPage() {
  const { id = '' } = useParams()
  const [params] = useSearchParams()
  const pblancNo = params.get('pblancNo')
  return (
    <DetailShell
      key={`${id}-${pblancNo}`}
      backTo="/presale"
      backLabel="분양 목록"
      notFoundText="분양 공고를 찾지 못했어요"
      load={(signal) => fetchPresale(id, pblancNo, signal)}
    >
      {(p) => <PresaleDetail p={p} />}
    </DetailShell>
  )
}

function PresaleDetail({ p }: { p: Presale }) {
  // 화면을 연 날(한국 시간) — 한 번만 잰다
  const [today] = useState(todayKst)
  const pub = p.supplyKind === '국민'
  const fav = presaleFavorite(p)
  useRecordView('PRESALE', fav?.id, fav?.snapshot.title, fav?.snapshot.subtitle)
  const stage =
    !p.receiptStart ? null : today < p.receiptStart ? '접수 예정' : p.receiptEnd && today > p.receiptEnd ? '접수 마감' : '청약 접수중'
  const moveIn = p.moveInMonth && p.moveInMonth.length >= 6 ? `${p.moveInMonth.slice(0, 4)}.${p.moveInMonth.slice(4, 6)}` : p.moveInMonth
  return (
    <>
      <header className="mt-4">
        <div className="flex flex-wrap items-center gap-1.5">
          <ToneDot tone={pub ? 'green' : 'blue'}>{pub ? '공' : '민'}</ToneDot>
          {p.houseType && <span className="rounded-md bg-neutral-100 px-1.5 py-0.5 text-xs font-medium text-neutral-700 dark:bg-neutral-800 dark:text-neutral-200">{p.houseType}</span>}
          {stage && (
            <span
              className={`rounded-md px-1.5 py-0.5 text-xs font-medium ${
                stage === '청약 접수중' ? 'bg-orange-600 text-white dark:bg-orange-500' : 'border border-neutral-300 text-neutral-600 dark:border-neutral-600 dark:text-neutral-300'
              }`}
            >
              {stage}
            </span>
          )}
          <span className="ml-auto text-xs text-neutral-500 dark:text-neutral-400">{p.area ?? ''}</span>
        </div>
        <h1 className="mt-2 text-lg leading-snug font-bold break-keep sm:text-xl">{p.houseName ?? '단지명 없음'}</h1>
        {p.address && <p className="mt-1 text-sm text-neutral-500 dark:text-neutral-400">{p.address}</p>}
        {fav && (
          <div className="mt-4 flex flex-wrap gap-2">
            <FavoriteButton type="PRESALE" id={fav.id} snapshot={fav.snapshot} variant="label" />
          </div>
        )}
      </header>

      <div className="mt-6 grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0 space-y-4">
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
          <DetailSection title="공급 개요">
            <InfoList
              rows={[
                ['공급 주체', pub ? '공공 분양 (국민)' : '민간 분양 (민영)'],
                ['주택 구분', p.houseType],
                ['공급 세대', p.totalHouseholds ? `${p.totalHouseholds.toLocaleString()}세대` : null],
                ['시공사', p.builder],
                ['입주 예정', moveIn],
              ]}
            />
          </DetailSection>
          {p.houseManageNo && p.category !== 'LH' && (
            <DetailSection title="주택형·분양가">
              <Models houseManageNo={p.houseManageNo} category={p.category} />
            </DetailSection>
          )}
        </div>

        <aside className="min-w-0 space-y-4">
          <LocationPanel name={p.houseName ?? '분양 단지'} address={p.address} hogangQuery={p.houseName ?? undefined} />
          {fav && <CommunityPanel type="PRESALE" targetId={fav.id} />}
          <DetailSection title="공고 원문">
            <div className="space-y-2">
              {p.pblancUrl && (
                <ExternalButton href={p.pblancUrl} primary>
                  청약홈 공고 보기
                </ExternalButton>
              )}
              {p.homepage && <ExternalButton href={p.homepage.startsWith('http') ? p.homepage : `https://${p.homepage}`}>분양 홈페이지</ExternalButton>}
              {!p.pblancUrl && !p.homepage && <p className="text-sm text-neutral-400">원문 링크가 없어요.</p>}
            </div>
          </DetailSection>
        </aside>
      </div>
    </>
  )
}

function todayKst(): string {
  return new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10)
}
