import { useState } from 'react'
import { useParams } from 'react-router-dom'
import { type RentalNotice, type RentalNoticeDetail, fetchRentalNotice, fetchRentalNoticeDetail } from '../api/client'
import { DetailShell } from '../components/DetailParts'
import { ToneDot } from '../components/EventCalendar'
import { CommunityPanel } from '../components/CommunityPanel'
import { PanelActions, StickyActions } from '../components/journey/PanelActions'
import { LocationPanel } from '../components/LocationPanel'
import { NoticeImages } from '../components/NoticeImages'
import { NoticeFileButton } from '../components/NoticeFiles'
import { NoticeOffice } from '../components/NoticeOffice'
import { EligibilitySection, RentalComplexTable, RentalLinks, RentalSchedule, RentalTerms, StatusBadge } from '../components/RentalSections'
import { rentalTypeTone } from '../utils/rentalTone'
import { rentalFavorite } from '../utils/favoriteSnapshots'
import { useRecordView } from '../utils/useRecordView'
import { judgeRental } from '../utils/eligibility'
import { ApplyRecordButton } from '../components/ApplyRecordButton'
import { useLoad } from '../utils/useLoad'
import { todayKst } from '../utils/noticePlaces'

/**
 * 임대주택 공고 상세 — 갤러리·카드·목록에서 새 탭으로 연다 (공매 상세처럼).
 * 단지별 공급 내역·임대료(보증금 계약금/중도금/잔금)·일정, 공급기관 공고 원문과 마이홈 상세 링크.
 * LH 공고면 원문 상세(공고문 PDF·첨부파일·전용면적·총 세대수·입주 시기·접수처·평면도·조감도 같은 단지 이미지)를 따로 받아 더한다 — 못 받아도 화면은 그대로.
 * 신청 자격은 공고 유형·이름으로 '신청 가능한 공고만' 판정과 같은 규칙표에서 요약한다 (utils/eligibility.ts).
 */
export function RentalDetailPage() {
  const { id = '' } = useParams()
  return (
    <DetailShell key={id} backTo="/rental" backLabel="임대주택 목록" notFoundText="공고를 찾지 못했어요" load={(signal) => fetchRentalNotice(id, signal)}>
      {(n) => <RentalDetail n={n} />}
    </DetailShell>
  )
}

function RentalDetail({ n }: { n: RentalNotice }) {
  // 화면을 연 날(한국 시간) — 한 번만 잰다
  const [today] = useState(todayKst)
  const left = n.closeDate ? Math.round((Date.parse(n.closeDate) - Date.parse(today)) / 86_400_000) : null
  const tone = rentalTypeTone(n.type)
  const fav = rentalFavorite(n)
  useRecordView('RENTAL', fav?.id, fav?.snapshot.title, fav?.snapshot.subtitle)
  // 원문 상세 (LH 만) — 실패하면 없는 것으로
  const extra = useLoad(`detail:${n.id}`, (signal) => fetchRentalNoticeDetail(n.id, signal).catch(() => null))
  const d: RentalNoticeDetail | null = extra.data ?? null
  const noticeFile = d?.noticeFile ?? null
  return (
    <>
      <header className="mt-4">
        <div className="flex flex-wrap items-center gap-1.5">
          <ToneDot tone={tone}>공</ToneDot>
          {n.type && (
            <span className="inline-flex items-center gap-1 rounded-md bg-neutral-100 px-1.5 py-0.5 text-xs font-medium text-neutral-700 dark:bg-neutral-800 dark:text-neutral-200">
              <ToneDot tone={tone} />
              {n.type}
            </span>
          )}
          {n.status && <StatusBadge status={n.status} />}
          {left != null && left >= 0 && <span className="text-xs font-semibold text-orange-600 dark:text-orange-400">{left === 0 ? '오늘 마감' : `마감 D-${left}`}</span>}
          <span className="ml-auto text-xs text-neutral-500 dark:text-neutral-400">{[n.supplier, n.region].filter(Boolean).join(' · ')}</span>
        </div>
        <h1 className="mt-2 text-lg leading-snug font-bold break-keep sm:text-xl">{n.name}</h1>
        {n.address && <p className="mt-1 text-sm text-neutral-500 dark:text-neutral-400">{n.address}</p>}
        <div className="mt-4 flex flex-wrap items-start gap-2">
          {noticeFile && <NoticeFileButton file={noticeFile} />}
          {n.id && <ApplyRecordButton noticeType="RENTAL" noticeId={n.id} noticeTitle={n.name} judge={(prof) => judgeRental(n, prof)} />}
        </div>
      </header>

      <div className="mt-6 grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0 space-y-4">
          <RentalSchedule n={n} today={today} />
          <EligibilitySection n={n} noticeFile={noticeFile} />
          <RentalTerms n={n} d={d} />
          <RentalComplexTable n={n} />
          {/* 단지 이미지 (주택형별 평면도·조감도·배치도) — 그림이 하나도 없으면 칸째 안 보인다 */}
          {d && (d.images?.length > 0 || d.floorPlans?.length > 0) && <NoticeImages images={d.images ?? []} floorPlans={d.floorPlans ?? []} />}
          <NoticeOffice d={d} />
        </div>

        <aside className="min-w-0 space-y-4">
          <LocationPanel name={n.name} address={n.address ?? n.region} />
          <CommunityPanel type="RENTAL" targetId={n.id} />
          <RentalLinks n={n} d={d} />
        </aside>
      </div>
      {fav && (
        <StickyActions>
          <PanelActions
            favorite={{ type: 'RENTAL', id: fav.id, snapshot: fav.snapshot }}
            next={left != null && left < 0 ? { label: '다른 공고 찾아보기', to: '/find/rental' } : { label: '신청 준비하기', to: `/ready/rental?id=${encodeURIComponent(fav.id)}` }}
          />
        </StickyActions>
      )}
    </>
  )
}
