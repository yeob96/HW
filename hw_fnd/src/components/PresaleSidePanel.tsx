import { useState } from 'react'
import { fetchPresale, fetchPresaleDetail, favoriteHref } from '../api/client'
import { formatAreaRange } from '../utils/area'
import { judgePresale } from '../utils/eligibility'
import { presaleFavorite } from '../utils/favoriteSnapshots'
import { noticeIdOf, noticeTitle, periodText, salePriceText, todayKst, whereOf } from '../utils/noticePlaces'
import { presaleFacts } from '../utils/presaleFacts'
import { isPublicPresale, presaleStage, presaleStageText } from '../utils/presaleFilters'
import { useLoad } from '../utils/useLoad'
import { useRecordView } from '../utils/useRecordView'
import { ApplyRecordButton } from './ApplyRecordButton'
import { ToneDot } from './EventCalendar'
import { NoticeFileButton } from './NoticeFiles'
import { NoticeImages } from './NoticeImages'
import { NoticeOffice } from './NoticeOffice'
import type { PlacePanelProps, Placed } from './PlaceMapScreen'
import { PanelChip, PanelChips, PanelCommute, PanelPrice, PlacePanel } from './PlacePanel'
import { PresaleComplexes, PresaleLinks, PresaleModels, PresaleOverview, PresaleSchedule, StageBadge } from './PresaleSections'

/**
 * 지도에서 분양 공고를 누르면 뜨는 창 — 아파트 시세의 단지 창과 같은 틀. id 는 관심과 같은 "주택관리번호:공고번호" (LH 는 끝에 ~단지 차례).
 * 이야기(커뮤니티)와 둘레 지도는 전체 화면(상세)에 있다
 */
export function PresaleSidePanel({ id, title, placed, savedAddress = null, ...panel }: PlacePanelProps & { id: string; /** 목록의 이름 — LH 는 누른 단지 */ title: string | null; placed?: Placed; /** 관심에 담을 때 적어 둔 주소 — 끝나서 다시 못 받는 물건에 */ savedAddress?: string | null }) {
  const noticeId = noticeIdOf(id)
  const [houseManageNo, pblancNo = null] = noticeId.split(':')
  const [today] = useState(todayKst)
  const loaded = useLoad(noticeId, (signal) => fetchPresale(houseManageNo, pblancNo, signal))
  const p = loaded.loading ? null : (loaded.data ?? null)
  // LH 공고는 목록에 주소·세대수가 없어 공고 원문으로 채운다. 실패하면 없는 것으로
  const extra = useLoad(p?.category === 'LH' ? `detail:${noticeId}` : null, (signal) => fetchPresaleDetail(houseManageNo, pblancNo, signal).catch(() => null))
  const d = p?.category === 'LH' ? (extra.data ?? null) : null
  const fav = p && presaleFavorite(p)
  useRecordView('PRESALE', fav?.id, fav?.snapshot.title, fav?.snapshot.subtitle)

  const facts = p && presaleFacts(p, d)
  const name = title ?? (p?.houseName ? noticeTitle(p.houseName) : '분양 공고')
  /** LH 공고에서 누른 단지 — 그 주소를 앞에 */
  const picked = facts?.complexes.find((c) => c.name === name && c.address)
  const stage = p && presaleStageText(p, today)
  const price = salePriceText(p?.range)

  return (
    <PlacePanel
      {...panel}
      noun="공고 창"
      placed={placed}
      name={name}
      fullName={p?.houseName}
      favorite={{ type: 'PRESALE', id: noticeId, snapshot: fav?.snapshot }}
      next={stage?.stage === 'closed' ? { label: '다른 공고 찾아보기', to: '/find/presale' } : { label: '신청 준비하기', to: `/ready/presale?id=${encodeURIComponent(noticeId)}` }}
      address={picked?.address ?? facts?.address ?? (p || loaded.loading ? null : savedAddress)}
      where={p && (extra.loading ? '주소를 찾는 중…' : whereOf(p.area))}
      loading={loaded.loading}
      error={loaded.error}
      gone="분양 공고를 찾지 못했어요"
      href={favoriteHref('PRESALE', noticeId)}
      hrefLabel="전체 화면으로 보기 — 둘레 지도·이야기"
    >
      {p && facts && stage && (
        <>
          <PanelChips>
            <PanelChip>
              <ToneDot tone={isPublicPresale(p) ? 'green' : 'blue'} />
              {isPublicPresale(p) ? '공공' : '민간'}
            </PanelChip>
            {p.houseType && <PanelChip>{p.houseType}</PanelChip>}
            <StageBadge stage={presaleStage(p, today)} />
            {(stage.stage !== 'closed' && p.receiptEnd) && <span className={`font-semibold ${stage.soon ? 'text-orange-600 dark:text-orange-400' : ''}`}>{stage.text}</span>}
          </PanelChips>
          <PanelPrice
            label="분양가 · 주택형마다 가장 높은 금액"
            price={price ?? '공고문에서 확인'}
            lines={[
              p.receiptStart ? `청약 접수 ${periodText(p.receiptStart, p.receiptEnd)}` : p.receiptEnd && `마감 ${periodText(p.receiptEnd, null)}`,
              [facts.households && `공급 ${facts.households.toLocaleString()}세대`, p.range?.areaMin && p.range.areaMax && `전용 ${formatAreaRange(p.range.areaMin, p.range.areaMax)}`].filter(Boolean).join(' · '),
              facts.moveIn && `입주 예정 ${facts.moveIn}`,
            ]}
          />
          {p.houseName && p.houseName !== name && <p className="text-xs leading-relaxed break-keep text-neutral-500 dark:text-neutral-400">{p.houseName}</p>}
          <div className="flex flex-wrap items-start gap-2 empty:hidden">
            {d?.noticeFile && <NoticeFileButton file={d.noticeFile} />}
            <ApplyRecordButton noticeType="PRESALE" noticeId={noticeId} noticeTitle={p.houseName} judge={(prof) => judgePresale(p, prof)} />
          </div>
          <PresaleSchedule p={p} moveIn={facts.moveIn} today={today} />
          <PanelCommute name={name} point={panel.point} approximate={placed === 'approx'} />
          <PresaleModels p={p} />
          <PresaleOverview p={p} facts={facts} />
          <PresaleComplexes complexes={facts.complexes} />
          {d && (d.images?.length > 0 || d.floorPlans?.length > 0) && <NoticeImages images={d.images ?? []} floorPlans={d.floorPlans ?? []} />}
          <NoticeOffice d={d} />
          <PresaleLinks p={p} d={d} />
        </>
      )}
    </PlacePanel>
  )
}
