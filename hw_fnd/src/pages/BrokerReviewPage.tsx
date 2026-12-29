import { useState } from 'react'
import { type Broker, fetchBrokerReviews, reviewBroker } from '../api/platform'
import { ApiProblem } from '../components/ApiProblem'
import { AdminTabs } from '../components/admin/AdminTabs'
import { Badge, Empty, ErrorLine, Loading, LoginGate, Page } from '../components/platform/PageParts'
import { cardBox, mutedText, primaryButton, smallButton } from '../components/platform/styles'
import { useCurrentUser } from '../store/authStore'
import { businessNoText } from '../utils/platformText'
import { useAction } from '../utils/useAction'
import { useLoad } from '../utils/useLoad'
import { useSigungu } from '../utils/useSigungu'

/** 관리자 — 확인을 기다리는 중개사무소 */
export function BrokerReviewPage() {
  const user = useCurrentUser()
  return (
    <Page title="중개사무소 확인" summary="개설등록번호와, 국세청에서 확인하지 못한 사업자등록번호를 살펴봐요.">
      {user?.admin && <AdminTabs />}
      <LoginGate text="관리자로 로그인해 주세요.">{user?.admin ? <Reviews /> : <Empty>관리자만 볼 수 있어요.</Empty>}</LoginGate>
    </Page>
  )
}

function Reviews() {
  const [version, setVersion] = useState(0)
  const { data, error } = useLoad(`reviews#${version}`, fetchBrokerReviews)
  if (error != null) return <ApiProblem error={error} />
  if (!data) return <Loading />
  if (data.length === 0) return <Empty>기다리는 곳이 없어요.</Empty>
  return (
    <ul className="space-y-3">
      {data.map((b) => (
        <ReviewItem key={b.id} b={b} onDone={() => setVersion((v) => v + 1)} />
      ))}
    </ul>
  )
}

function ReviewItem({ b, onDone }: { b: Broker; onDone: () => void }) {
  const { nameOf } = useSigungu()
  const { busy, error, run } = useAction()
  const waiting = b.business?.check === 'WAITING'
  const [confirmed, setConfirmed] = useState(false)
  const review = async (approve: boolean) => {
    const reason = approve ? null : window.prompt('돌려보내는 까닭을 적어 주세요. 중개사에게 그대로 보여요.')
    if (!approve && !reason?.trim()) return
    if (await run(() => reviewBroker(b.id, approve, reason, confirmed))) onDone()
  }
  return (
    <li className={cardBox}>
      <p className="flex items-center gap-2 font-semibold">
        {b.officeName}
        {b.status === 'VERIFIED' && <Badge tone="good">사무소 확인됨</Badge>}
      </p>
      <p className={`mt-1 ${mutedText}`}>
        {b.registrationNo} · {b.representative} · {b.officeAddress} · {b.phone} · {b.lawdCds.map(nameOf).join(', ')}
      </p>
      {b.business && (
        <p className={mutedText}>
          사업자등록번호 {businessNoText(b.business.businessNo)} · 개업 {b.business.openedOn} · {waiting ? '국세청에서 확인하지 못함' : b.business.check === 'VERIFIED' ? '국세청 확인됨' : '국세청 기록과 다름'}
        </p>
      )}
      {waiting && (
        <label className="mt-3 flex cursor-pointer items-center gap-2 text-sm">
          <input type="checkbox" className="accent-orange-600" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
          사업자등록번호를 홈택스에서 직접 확인했어요 (광고가 사라져요)
        </label>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <a href="https://www.vworld.kr/dtld/broker/dtld_list_s001.do" target="_blank" rel="noopener noreferrer" className={smallButton}>
          등록번호 조회 ↗
        </a>
        <button type="button" className={`${primaryButton} h-8 px-3 text-xs`} disabled={busy || (b.status === 'VERIFIED' && !confirmed)} onClick={() => review(true)}>
          확인
        </button>
        <button type="button" className={smallButton} disabled={busy} onClick={() => review(false)}>
          돌려보내기
        </button>
      </div>
      <ErrorLine error={error} />
    </li>
  )
}
