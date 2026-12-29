import { useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { type Presale, type RentalNoticeDetail, fetchPresale, fetchPresaleDetail } from '../api/client'
import { DetailSection, DetailShell } from '../components/DetailParts'
import { ToneDot } from '../components/EventCalendar'
import { CommunityPanel } from '../components/CommunityPanel'
import { PanelActions, StickyActions } from '../components/journey/PanelActions'
import { LocationPanel } from '../components/LocationPanel'
import { NoticeFileButton } from '../components/NoticeFiles'
import { NoticeImages } from '../components/NoticeImages'
import { NoticeOffice } from '../components/NoticeOffice'
import { PresaleComplexes, PresaleLinks, PresaleModels, PresaleOverview, PresaleSchedule, StageBadge } from '../components/PresaleSections'
import { presaleFavorite } from '../utils/favoriteSnapshots'
import { judgePresale } from '../utils/eligibility'
import { ApplyRecordButton } from '../components/ApplyRecordButton'
import { useRecordView } from '../utils/useRecordView'
import { useLoad } from '../utils/useLoad'
import { todayKst } from '../utils/noticePlaces'
import { presaleFacts } from '../utils/presaleFacts'
import { isPublicPresale, presaleStage } from '../utils/presaleFilters'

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
  const pub = isPublicPresale(p)
  const fav = presaleFavorite(p)
  useRecordView('PRESALE', fav?.id, fav?.snapshot.title, fav?.snapshot.subtitle)
  const stage = presaleStage(p, today)
  // LH 공고는 목록에 주소·세대수가 없어 공고 원문(단지·첨부파일·이미지)으로 채운다. 실패하면 없는 것으로
  const lh = p.category === 'LH' && !!p.houseManageNo
  const extra = useLoad(lh ? `presale-detail:${p.houseManageNo}:${p.pblancNo}` : null, (signal) =>
    fetchPresaleDetail(p.houseManageNo!, p.pblancNo, signal).catch(() => null),
  )
  const d: RentalNoticeDetail | null = extra.data ?? null
  const facts = presaleFacts(p, d)
  const { complexes, located, address } = facts
  const addressLine = !p.address && located && complexes.length > 1 ? `${located.address} 외 ${complexes.length - 1}곳` : address
  return (
    <>
      <header className="mt-4">
        <div className="flex flex-wrap items-center gap-1.5">
          <ToneDot tone={pub ? 'green' : 'blue'}>{pub ? '공' : '민'}</ToneDot>
          {p.houseType && <span className="rounded-md bg-neutral-100 px-1.5 py-0.5 text-xs font-medium text-neutral-700 dark:bg-neutral-800 dark:text-neutral-200">{p.houseType}</span>}
          <StageBadge stage={stage} />
          <span className="ml-auto text-xs text-neutral-500 dark:text-neutral-400">{p.area ?? ''}</span>
        </div>
        <h1 className="mt-2 text-lg leading-snug font-bold break-keep sm:text-xl">{p.houseName ?? '단지명 없음'}</h1>
        {addressLine && <p className="mt-1 text-sm text-neutral-500 dark:text-neutral-400">{addressLine}</p>}
        {(fav || d?.noticeFile) && (
          <div className="mt-4 flex flex-wrap items-start gap-2">
            {d?.noticeFile && <NoticeFileButton file={d.noticeFile} />}
            {/* 관심과 같은 id(단지 관리번호:공고번호) — 신청 기록에서 이 상세로 돌아온다 */}
            {fav && <ApplyRecordButton noticeType="PRESALE" noticeId={fav.id} noticeTitle={p.houseName} judge={(prof) => judgePresale(p, prof)} />}
          </div>
        )}
      </header>

      <div className="mt-6 grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0 space-y-4">
          <PresaleSchedule p={p} moveIn={facts.moveIn} today={today} />
          <PresaleOverview p={p} facts={facts} />
          <PresaleModels p={p} />
          <PresaleComplexes complexes={complexes} />
          {/* 단지 이미지 (평면도·조감도·배치도) — 그림이 하나도 없으면 칸째 안 보인다 */}
          {d && (d.images?.length > 0 || d.floorPlans?.length > 0) && <NoticeImages images={d.images ?? []} floorPlans={d.floorPlans ?? []} />}
          <NoticeOffice d={d} />
        </div>

        <aside className="min-w-0 space-y-4">
          {/* LH 공고는 원문에서 단지 주소를 받은 뒤에 찾는다 — 공고 제목으로 먼저 찾으면 못 찾는다 */}
          {lh && extra.data === undefined ? (
            <DetailSection title="위치">
              <p className="text-sm text-neutral-400">위치를 불러오는 중…</p>
            </DetailSection>
          ) : (
            <LocationPanel name={located?.name ?? p.houseName ?? '분양 단지'} address={address} hogangQuery={p.houseName ?? undefined} />
          )}
          {fav && <CommunityPanel type="PRESALE" targetId={fav.id} />}
          <PresaleLinks p={p} d={d} />
        </aside>
      </div>
      {fav && (
        <StickyActions>
          <PanelActions
            favorite={{ type: 'PRESALE', id: fav.id, snapshot: fav.snapshot }}
            next={stage === 'closed' ? { label: '다른 공고 찾아보기', to: '/find/presale' } : { label: '신청 준비하기', to: `/ready/presale?id=${encodeURIComponent(fav.id)}` }}
          />
        </StickyActions>
      )}
    </>
  )
}
