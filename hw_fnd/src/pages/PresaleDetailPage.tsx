import { useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { type Presale, type RentalNoticeDetail, fetchPresale, fetchPresaleDetail } from '../api/client'
import { DetailSection, DetailShell, ExternalButton, InfoList, Schedule } from '../components/DetailParts'
import { ToneDot } from '../components/EventCalendar'
import { CommunityPanel } from '../components/CommunityPanel'
import { FavoriteButton } from '../components/FavoriteButton'
import { LocationPanel } from '../components/LocationPanel'
import { NoticeFileButton, NoticeFileList } from '../components/NoticeFiles'
import { NoticeImages } from '../components/NoticeImages'
import { Models } from './PresalePage'
import { presaleFavorite } from '../utils/favoriteSnapshots'
import { judgePresale } from '../utils/eligibility'
import { ApplyRecordButton } from '../components/ApplyRecordButton'
import { useRecordView } from '../utils/useRecordView'
import { useLoad } from '../utils/useLoad'
import { formatAreaText } from '../utils/area'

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
  // LH 공고는 목록에 주소·세대수가 없어 공고 원문(단지·첨부파일·이미지)으로 채운다. 실패하면 없는 것으로
  const lh = p.category === 'LH' && !!p.houseManageNo
  const extra = useLoad(lh ? `presale-detail:${p.houseManageNo}:${p.pblancNo}` : null, (signal) =>
    fetchPresaleDetail(p.houseManageNo!, p.pblancNo, signal).catch(() => null),
  )
  const d: RentalNoticeDetail | null = extra.data ?? null
  const complexes = (d?.complexes ?? []).filter((c) => c.name || c.address)
  const located = complexes.find((c) => c.address)
  const address = p.address ?? located?.address ?? null
  const addressLine = !p.address && located && complexes.length > 1 ? `${located.address} 외 ${complexes.length - 1}곳` : address
  const households = p.totalHouseholds ?? (complexes.reduce((sum, c) => sum + (c.totalHouseholds ?? 0), 0) || null)
  const moveIn =
    p.moveInMonth && p.moveInMonth.length >= 6 ? `${p.moveInMonth.slice(0, 4)}.${p.moveInMonth.slice(4, 6)}` : (p.moveInMonth ?? distinct(complexes.map((c) => c.moveIn)))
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
        {addressLine && <p className="mt-1 text-sm text-neutral-500 dark:text-neutral-400">{addressLine}</p>}
        {(fav || d?.noticeFile) && (
          <div className="mt-4 flex flex-wrap items-start gap-2">
            {fav && <FavoriteButton type="PRESALE" id={fav.id} snapshot={fav.snapshot} variant="label" />}
            {d?.noticeFile && <NoticeFileButton file={d.noticeFile} />}
            {/* 관심과 같은 id(단지 관리번호:공고번호) — 신청 기록에서 이 상세로 돌아온다 */}
            {fav && <ApplyRecordButton noticeType="PRESALE" noticeId={fav.id} noticeTitle={p.houseName} judge={(prof) => judgePresale(p, prof)} />}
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
                ['공급 세대', households ? `${households.toLocaleString()}세대` : null],
                ['전용면적', distinct(complexes.map((c) => c.exclusiveArea && formatAreaText(c.exclusiveArea)))],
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
          {complexes.length > 0 && (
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
          )}
          {/* 단지 이미지 (평면도·조감도·배치도) — 그림이 하나도 없으면 칸째 안 보인다 */}
          {d && (d.images?.length > 0 || d.floorPlans?.length > 0) && <NoticeImages images={d.images ?? []} floorPlans={d.floorPlans ?? []} />}
          {d && (d.office || d.notes) && (
            <DetailSection title="접수·계약 안내">
              {d.office && (
                <InfoList
                  rows={[
                    ['접수처', [d.office.address, d.office.detail].filter(Boolean).join(' ') || null],
                    ['전화', d.office.phone],
                    ['현장 접수', d.office.guide],
                  ]}
                />
              )}
              {d.notes && <p className={`text-sm leading-relaxed break-keep whitespace-pre-line text-neutral-600 dark:text-neutral-300 ${d.office ? 'mt-4 border-t border-neutral-100 pt-4 dark:border-neutral-800' : ''}`}>{d.notes}</p>}
            </DetailSection>
          )}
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
        </aside>
      </div>
    </>
  )
}

/** 단지마다 다른 값을 한 줄로 — 같은 값은 한 번만, 없으면 null */
function distinct(values: (string | null)[], unit = ''): string | null {
  const seen = [...new Set(values.filter((v): v is string => !!v))]
  return seen.length > 0 ? seen.map((v) => v + unit).join(', ') : null
}

function todayKst(): string {
  return new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10)
}
