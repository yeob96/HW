import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { type MyListing, fetchBrokerages, fetchCustomers, fetchMyBroker, fetchMyListings } from '../api/platform'
import { ApiProblem } from '../components/ApiProblem'
import { DetailSection } from '../components/DetailParts'
import { Chip } from '../components/ListTemplate'
import { BrokerageList } from '../components/platform/BrokerageList'
import { DemandTable } from '../components/platform/DemandTable'
import { MyListings } from '../components/platform/MyListings'
import { Empty, Loading, LoginGate, Page, Stat } from '../components/platform/PageParts'
import { cardBox, mutedText, primaryButton, smallButton } from '../components/platform/styles'
import { useCurrentUser } from '../store/authStore'
import { useLoad } from '../utils/useLoad'

/** 매물관리 — 올린 매물과 할 일, 중개 의뢰(보낸 것·받은 것), 우리 동네에서 찾는 사람 */
export function SellPage() {
  return (
    <Page title="매물관리">
      <LoginGate text="로그인하면 매물을 올리고, 채팅을 받고, 중개사무소에 맡길 수 있어요.">
        <Selling />
      </LoginGate>
    </Page>
  )
}

const FILTERS = {
  open: { label: '거래 중', test: (m: MyListing) => m.listing.status === 'ACTIVE' || m.listing.status === 'RESERVED' },
  hidden: { label: '숨김', test: (m: MyListing) => m.listing.status === 'HIDDEN' },
  done: { label: '거래 끝', test: (m: MyListing) => m.listing.status === 'DONE' },
}
type Filter = keyof typeof FILTERS

function Selling() {
  const user = useCurrentUser()
  const broker = user?.seller?.kind === 'BROKER'
  const [params, setParams] = useSearchParams()
  const [version, setVersion] = useState(0)
  const [filter, setFilter] = useState<Filter>('open')
  const reload = () => setVersion((v) => v + 1)
  const { data, error } = useLoad(user ? `${user.memberId}#${version}` : null, async (signal) => {
    const [listings, brokerages, customers, office] = await Promise.all([fetchMyListings(signal), fetchBrokerages(signal), fetchCustomers(signal), broker ? fetchMyBroker() : null])
    return { listings, sent: brokerages.filter((b) => !b.received), received: brokerages.filter((b) => b.received), customers, office }
  })
  if (error != null) return <ApiProblem error={error} />
  if (!data) return <Loading />
  const { listings, received, customers, office } = data
  const open = listings.filter(FILTERS.open.test)
  const waiting = received.filter((b) => b.status === 'REQUESTED')
  const holding = received.filter((b) => b.status === 'ACCEPTED')
  const regions = [...new Set([...open.map((m) => m.listing.lawdCd), ...(office?.lawdCds ?? [])].filter((c) => c != null))]
  const shown = listings.filter(FILTERS[filter].test)
  const first = params.get('welcome') != null
  return (
    <>
      {first && (
        <div className="flex items-start gap-3 rounded-xl bg-orange-500/10 p-4">
          <p className="min-w-0 flex-1 text-sm break-keep">
            <span className="block font-bold text-orange-700">첫 매물을 올렸어요</span>
            이제 위의 ‘구매자 · 판매자’ 단추로 화면을 바꿀 수 있어요. 여기는 판매자 화면이에요.
          </p>
          <button type="button" className={smallButton} onClick={() => setParams({}, { replace: true })}>
            알겠어요
          </button>
        </div>
      )}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="거래 중인 매물" value={`${open.length}건`} />
        <Link to="/customers" className="rounded-xl transition-shadow hover:shadow-md">
          <Stat label="관심 보인 손님 ›" value={`${customers.filter((c) => c.stage !== 'DONE').length}명`} />
        </Link>
        {broker ? (
          <Stat label="답할 중개 의뢰" value={`${waiting.length}건`} />
        ) : (
          <Link to="/inquiries" className="rounded-xl transition-shadow hover:shadow-md">
            <Stat label="안 읽은 채팅 ›" value={`${customers.reduce((n, c) => n + (c.room?.unread ?? 0), 0)}건`} />
          </Link>
        )}
        <Stat label="다시 확인할 매물" value={`${open.filter((m) => m.needsConfirm).length}건`} />
      </div>
      {waiting.length > 0 && (
        <DetailSection title="답할 중개 의뢰">
          <BrokerageList list={waiting} reload={reload} />
        </DetailSection>
      )}
      {listings.length === 0 ? (
        <Empty
          action={
            <Link to="/listings/new" className={primaryButton}>
              매물 등록
            </Link>
          }
        >
          아직 올린 매물이 없어요. 부동산 관리에 적어 둔 집이 있으면 거기서 ‘이 집 내놓기’로 바로 채울 수도 있어요.
        </Empty>
      ) : (
        <>
          <div role="tablist" aria-label="매물 상태" className="flex gap-1.5">
            {(Object.keys(FILTERS) as Filter[]).map((f) => (
              <Chip key={f} active={f === filter} onClick={() => setFilter(f)}>
                {FILTERS[f].label} {listings.filter(FILTERS[f].test).length}
              </Chip>
            ))}
          </div>
          {shown.length > 0 ? <MyListings list={shown} reload={reload} /> : <p className={`${cardBox} text-center ${mutedText}`}>여기에 해당하는 매물이 없어요.</p>}
        </>
      )}
      {holding.length > 0 && (
        <DetailSection title="맡은 매물">
          <BrokerageList list={holding} reload={reload} />
        </DetailSection>
      )}
      {data.sent.length > 0 && (
        <DetailSection title="보낸 중개 의뢰">
          <BrokerageList list={data.sent} reload={reload} />
        </DetailSection>
      )}
      <DemandTable lawdCds={regions} />
    </>
  )
}
