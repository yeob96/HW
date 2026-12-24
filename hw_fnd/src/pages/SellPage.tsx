import { useState } from 'react'
import { Link } from 'react-router-dom'
import { fetchBrokerages, fetchMyListings } from '../api/platform'
import { ApiProblem } from '../components/ApiProblem'
import { DetailSection } from '../components/DetailParts'
import { BrokerageList } from '../components/platform/BrokerageList'
import { DemandTable } from '../components/platform/DemandTable'
import { MyListings } from '../components/platform/MyListings'
import { Empty, Loading, LoginGate, Page, Stat } from '../components/platform/PageParts'
import { plainButton, primaryButton } from '../components/platform/styles'
import { useCurrentUser } from '../store/authStore'
import { useLoad } from '../utils/useLoad'

/** 집 내놓기 — 내 매물, 중개 의뢰, 우리 동네에서 찾는 사람 */
export function SellPage() {
  return (
    <Page
      title="집 내놓기"
      summary="매물을 올리면 조건이 맞는 회원에게 알림이 가요. 중개사무소에 맡길 수도 있어요."
      actions={
        <>
          <Link to="/inquiries" className={plainButton}>
            받은 문의
          </Link>
          <Link to="/listings/new" className={primaryButton}>
            매물 올리기
          </Link>
        </>
      }
    >
      <LoginGate text="로그인하면 매물을 올리고, 문의를 받고, 중개사무소에 맡길 수 있어요.">
        <Selling />
      </LoginGate>
    </Page>
  )
}

function Selling() {
  const user = useCurrentUser()
  const [version, setVersion] = useState(0)
  const reload = () => setVersion((v) => v + 1)
  const { data, error } = useLoad(user ? `${user.memberId}#${version}` : null, async (signal) => {
    const [listings, brokerages] = await Promise.all([fetchMyListings(signal), fetchBrokerages(signal)])
    return { listings, sent: brokerages.filter((b) => !b.received) }
  })
  if (error != null) return <ApiProblem error={error} />
  if (!data) return <Loading />
  const open = data.listings.filter((m) => m.listing.status !== 'DONE')
  const regions = [...new Set(open.map((m) => m.listing.lawdCd).filter((c) => c != null))]
  if (data.listings.length === 0) {
    return (
      <Empty
        action={
          <Link to="/listings/new" className={primaryButton}>
            매물 올리기
          </Link>
        }
      >
        아직 올린 매물이 없어요. 내 집·자산에 적어 둔 집이 있으면 거기서 ‘이 집 내놓기’로 바로 채울 수도 있어요.
      </Empty>
    )
  }
  return (
    <>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="내놓은 매물" value={`${open.length}건`} />
        <Stat label="받은 문의" value={`${data.listings.reduce((n, m) => n + m.inquiries, 0)}건`} />
        <Stat label="관심에 담은 사람" value={`${open.reduce((n, m) => n + m.favorites, 0)}명`} />
        <Stat label="확인할 매물" value={`${open.filter((m) => m.needsConfirm).length}건`} />
      </div>
      <MyListings list={data.listings} reload={reload} />
      {data.sent.length > 0 && (
        <DetailSection title="보낸 중개 의뢰">
          <BrokerageList list={data.sent} reload={reload} />
        </DetailSection>
      )}
      <DemandTable lawdCds={regions} />
    </>
  )
}
