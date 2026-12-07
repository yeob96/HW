import { useState } from 'react'
import { useParams } from 'react-router-dom'
import { type RentalNotice, fetchRentalNotice } from '../api/client'
import { DetailSection, DetailShell, ExternalButton, InfoList, Schedule } from '../components/DetailParts'
import { ToneDot } from '../components/EventCalendar'
import { CommunityPanel } from '../components/CommunityPanel'
import { FavoriteButton } from '../components/FavoriteButton'
import { LocationPanel } from '../components/LocationPanel'
import { formatWon } from '../utils/format'
import { rentalTypeTone } from '../utils/rentalTone'
import { StatusBadge } from './RentalNoticePage'
import { rentalFavorite } from '../utils/favoriteSnapshots'
import { useRecordView } from '../utils/useRecordView'

/**
 * 임대주택 공고 상세 — 갤러리·카드·목록에서 새 탭으로 연다 (공매 상세처럼).
 * 단지별 공급 내역·임대료(보증금 계약금/중도금/잔금)·일정, 공급기관 공고 원문과 마이홈 상세 링크.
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
        {fav && (
          <div className="mt-4 flex flex-wrap gap-2">
            <FavoriteButton type="RENTAL" id={fav.id} snapshot={fav.snapshot} variant="label" />
          </div>
        )}
      </header>

      <div className="mt-6 grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0 space-y-4">
          <DetailSection title="일정">
            <Schedule
              today={today}
              steps={[
                { label: '모집 공고', from: n.postedDate },
                n.receiptStart ? { label: '청약 접수', from: n.receiptStart, to: n.receiptEnd } : { label: '접수 마감', from: n.closeDate },
                { label: '당첨자 발표', from: n.winnerDate },
              ]}
            />
          </DetailSection>
          <DetailSection title="임대 조건">
            <InfoList
              rows={[
                ['임대보증금', n.deposit ? `${formatWon(n.deposit)}부터` : null],
                ['월 임대료', n.monthlyRent ? `${formatWon(n.monthlyRent)}부터` : null],
                ['공급 호수', n.households ? `${n.households.toLocaleString()}호` : null],
                ['단지', n.complexes.length > 0 ? `${n.complexes.length}곳` : null],
                ['공급 유형', n.type],
                ['공급 기관', n.supplier],
              ]}
            />
            {!n.deposit && !n.monthlyRent && <p className="mt-2 text-xs text-neutral-400">임대료는 공고문에서 확인해 주세요 (매입·전세임대는 주택마다 달라요).</p>}
          </DetailSection>

          {n.complexes.length > 0 && (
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
          )}
        </div>

        <aside className="min-w-0 space-y-4">
          <LocationPanel name={n.name} address={n.address ?? n.region} />
          <CommunityPanel type="RENTAL" targetId={n.id} />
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
            {n.contact && <p className="mt-3 text-xs break-keep text-neutral-500 dark:text-neutral-400">문의 · {n.contact}</p>}
          </DetailSection>
        </aside>
      </div>
    </>
  )
}

function todayKst(): string {
  return new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10)
}
