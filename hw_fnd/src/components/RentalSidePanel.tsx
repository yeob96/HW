import { useState } from 'react'
import { type RentalComplex, type RentalNotice, fetchRentalNotice, fetchRentalNoticeDetail } from '../api/client'
import { judgeRental } from '../utils/eligibility'
import { rentalFavorite } from '../utils/favoriteSnapshots'
import { complexOf, noticeIdOf, noticeTitle, periodText, rentText, rentalWhere, todayKst } from '../utils/noticePlaces'
import { isPrivateRental, rentalStage } from '../utils/rentalFilters'
import { rentalTypeTone } from '../utils/rentalTone'
import { useLoad } from '../utils/useLoad'
import { useRecordView } from '../utils/useRecordView'
import { ApplyRecordButton } from './ApplyRecordButton'
import { DetailSection } from './DetailParts'
import { ToneDot } from './EventCalendar'
import { NoticeFileButton } from './NoticeFiles'
import { NoticeImages } from './NoticeImages'
import { NoticeOffice } from './NoticeOffice'
import type { PlacePanelProps, Placed } from './PlaceMapScreen'
import { PanelChip, PanelChips, PanelCommute, PanelPrice, PlacePanel } from './PlacePanel'
import { EligibilitySection, RentalLinks, RentalSchedule, RentalTerms, StatusBadge } from './RentalSections'

/**
 * 지도에서 임대 공고를 누르면 뜨는 창 — 아파트 시세의 단지 창과 같은 틀.
 * 한 공고에 단지가 여럿이면 누른 단지(id 끝의 ~차례)를 이름·주소·임대료 자리에 놓고, 나머지는 아래 '단지별 공급'에서 본다.
 * 이야기(커뮤니티)는 전체 화면(상세)에 있다
 */
export function RentalSidePanel({ id, title, placed, savedAddress = null, ...panel }: PlacePanelProps & { id: string; /** 받기 전에 보일 이름 */ title: string | null; placed?: Placed; /** 관심에 담을 때 적어 둔 주소 — 끝나서 다시 못 받는 물건에 */ savedAddress?: string | null }) {
  const noticeId = noticeIdOf(id)
  const [today] = useState(todayKst)
  const loaded = useLoad(noticeId, (signal) => fetchRentalNotice(noticeId, signal))
  const n = loaded.loading ? null : (loaded.data ?? null)
  // 원문 상세 (LH 만) — 실패하면 없는 것으로
  const extra = useLoad(`detail:${noticeId}`, (signal) => fetchRentalNoticeDetail(noticeId, signal).catch(() => null))
  const d = extra.data ?? null
  const fav = n && rentalFavorite(n)
  useRecordView('RENTAL', fav?.id, fav?.snapshot.title, fav?.snapshot.subtitle)

  const complex = n && complexOf(n, id)
  const stage = n && rentalStage(n, today)
  const money = complex && rentText(complex) ? complex : n
  const households = complex?.households ?? n?.households

  return (
    <PlacePanel
      {...panel}
      noun="공고 창"
      placed={placed}
      name={complex?.name?.trim() || (n ? noticeTitle(n.name) : (title ?? '임대 공고'))}
      fullName={n?.name}
      favorite={{ type: 'RENTAL', id: noticeId, snapshot: fav?.snapshot }}
      next={stage?.stage === 'closed' ? { label: '다른 공고 찾아보기', to: '/find/rental' } : { label: '신청 준비하기', to: `/ready/rental?id=${encodeURIComponent(noticeId)}` }}
      address={complex?.address ?? n?.address ?? (n || loaded.loading ? null : savedAddress)}
      where={n && rentalWhere(n)}
      loading={loaded.loading}
      error={loaded.error}
      gone="공고를 찾지 못했어요"
      href={`/rental/${encodeURIComponent(noticeId)}`}
      hrefLabel="전체 화면으로 보기 — 단지 비교표·이야기"
    >
      {n && stage && (
        <>
          <PanelChips>
            <PanelChip>
              <ToneDot tone={rentalTypeTone(n.type)} />
              {n.type ?? '임대'}
            </PanelChip>
            {n.status && <StatusBadge status={n.status} />}
            {stage.stage !== 'closed' && <span className={`font-semibold ${stage.soon ? 'text-orange-600 dark:text-orange-400' : ''}`}>{stage.text}</span>}
          </PanelChips>
          <PanelPrice
            label={isPrivateRental(n) ? '임대료 · 민간 임대' : `임대료${complex && n.complexes.length > 1 ? ' · 이 단지에서 가장 낮은 금액' : ''}`}
            price={(money && rentText(money)) ?? '공고문에서 확인'}
            lines={[
              n.receiptStart ? `접수 ${periodText(n.receiptStart, n.receiptEnd)}` : n.closeDate && `접수 마감 ${periodText(n.closeDate, null)}`,
              households ? `공급 ${households.toLocaleString()}호` : null,
              complex || n.address ? null : '정해진 단지 없이 이 지역의 여러 집에서 고르는 공고예요',
            ]}
          />
          {/* 공고 이름은 머리에서 줄여 보였으니 온전한 이름을 한 번 */}
          <p className="text-xs leading-relaxed break-keep text-neutral-500 dark:text-neutral-400">{n.name}</p>
          <div className="flex flex-wrap items-start gap-2 empty:hidden">
            {d?.noticeFile && <NoticeFileButton file={d.noticeFile} />}
            <ApplyRecordButton noticeType="RENTAL" noticeId={noticeId} noticeTitle={n.name} judge={(prof) => judgeRental(n, prof)} />
          </div>
          <RentalSchedule n={n} today={today} />
          <PanelCommute name={complex?.name?.trim() || noticeTitle(n.name)} point={panel.point} approximate={placed === 'approx'} />
          <EligibilitySection n={n} noticeFile={d?.noticeFile ?? null} />
          <RentalTerms n={n} d={d} />
          <Complexes n={n} picked={complex} />
          {d && (d.images?.length > 0 || d.floorPlans?.length > 0) && <NoticeImages images={d.images ?? []} floorPlans={d.floorPlans ?? []} />}
          <NoticeOffice d={d} />
          <RentalLinks n={n} d={d} />
        </>
      )}
    </PlacePanel>
  )
}

const FIRST = 6

/** 단지별 공급 — 창이 좁아 표 대신 두 줄씩. 많으면 여섯 곳만 먼저 */
function Complexes({ n, picked }: { n: RentalNotice; picked: RentalComplex | null }) {
  const [all, setAll] = useState(false)
  if (n.complexes.length < 2) return null
  // 고른 단지가 맨 앞
  const list = [...n.complexes].sort((a, b) => Number(b.name === picked?.name) - Number(a.name === picked?.name))
  return (
    <DetailSection title="단지별 공급" aside={`${n.complexes.length}곳`}>
      <ul className="divide-y divide-neutral-100 dark:divide-neutral-800">
        {(all ? list : list.slice(0, FIRST)).map((c, i) => (
          <li key={i} className="py-2 first:pt-0 last:pb-0">
            <p className="flex items-baseline justify-between gap-3 text-sm">
              <span className={`min-w-0 truncate font-medium ${picked && c.name === picked.name ? 'text-orange-600 dark:text-orange-400' : ''}`}>{c.name ?? '-'}</span>
              <span className="shrink-0 text-xs font-semibold">{rentText(c) ?? '-'}</span>
            </p>
            <p className="mt-0.5 flex items-baseline justify-between gap-3 text-xs text-neutral-500 dark:text-neutral-400">
              <span className="min-w-0 truncate">{[c.houseType, c.address].filter(Boolean).join(' · ')}</span>
              {c.households != null && c.households > 0 && <span className="shrink-0">{c.households.toLocaleString()}호</span>}
            </p>
          </li>
        ))}
      </ul>
      {!all && list.length > FIRST && (
        <button type="button" onClick={() => setAll(true)} className="mt-2 h-9 w-full cursor-pointer rounded-lg border border-neutral-200 text-xs font-medium hover:border-neutral-400 dark:border-neutral-700 dark:hover:border-neutral-500">
          {list.length - FIRST}곳 더 보기
        </button>
      )}
    </DetailSection>
  )
}
