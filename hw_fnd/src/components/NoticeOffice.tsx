import type { RentalNoticeDetail } from '../api/client'
import { DetailSection, InfoList } from './DetailParts'
import { UserText } from './UserText'

/** 접수·계약 안내 — LH 공고 원문의 현장 접수처와 기타 안내. 둘 다 없으면 칸째 안 보인다 */
export function NoticeOffice({ d }: { d: RentalNoticeDetail | null }) {
  if (!d || (!d.office && !d.notes)) return null
  return (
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
      {d.notes && (
        <div className={`text-sm leading-relaxed text-neutral-600 dark:text-neutral-300 ${d.office ? 'mt-4 border-t border-neutral-100 pt-4 dark:border-neutral-800' : ''}`}>
          <UserText text={d.notes} />
        </div>
      )}
    </DetailSection>
  )
}
