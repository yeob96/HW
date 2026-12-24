import { useState } from 'react'
import { Link } from 'react-router-dom'
import { type Broker, type BrokerInput, fetchBrokerReviews, fetchBrokerages, fetchMyBroker, fetchMyListings, reviewBroker, saveMyBroker } from '../api/platform'
import { ApiProblem } from '../components/ApiProblem'
import { DetailSection, InfoList } from '../components/DetailParts'
import { BrokerageList } from '../components/platform/BrokerageList'
import { DemandTable } from '../components/platform/DemandTable'
import { SigunguField, TextAreaField, TextField } from '../components/platform/Fields'
import { MyListings } from '../components/platform/MyListings'
import { Badge, Empty, ErrorLine, Loading, LoginGate, Page, Stat } from '../components/platform/PageParts'
import { cardBox, mutedText, plainButton, primaryButton, smallButton } from '../components/platform/styles'
import { useCurrentUser } from '../store/authStore'
import { useAction } from '../utils/useAction'
import { useLoad } from '../utils/useLoad'
import { useSigungu } from '../utils/useSigungu'

const STATUS = {
  PENDING: { label: '확인 중', tone: 'accent' },
  VERIFIED: { label: '확인됨', tone: 'good' },
  REJECTED: { label: '돌려보냄', tone: 'bad' },
} as const

/** 중개 업무 — 사무소 등록, 받은 의뢰, 중개 매물, 맡은 지역의 수요. 관리자에게는 확인할 사무소 목록도 */
export function BrokerPage() {
  return (
    <Page
      title="중개 업무"
      summary="확인된 중개사무소만 중개 매물을 올리고 의뢰를 받을 수 있어요."
      actions={
        <Link to="/inquiries" className={plainButton}>
          손님 문의
        </Link>
      }
    >
      <LoginGate text="로그인하고 중개사무소를 등록하면 의뢰를 받고 중개 매물을 올릴 수 있어요.">
        <Office />
      </LoginGate>
    </Page>
  )
}

function Office() {
  const user = useCurrentUser()
  const [version, setVersion] = useState(0)
  const [editing, setEditing] = useState(false)
  const reload = () => {
    setEditing(false)
    setVersion((v) => v + 1)
  }
  const { data, error } = useLoad(user ? `${user.memberId}#${version}` : null, async () => ({ broker: await fetchMyBroker() }))
  if (error != null) return <ApiProblem error={error} />
  if (!data) return <Loading />
  const { broker } = data
  return (
    <>
      {user?.admin && <Reviews />}
      {!broker || editing ? <OfficeForm broker={broker} onSaved={reload} onCancel={broker ? () => setEditing(false) : null} /> : <OfficeCard broker={broker} onEdit={() => setEditing(true)} />}
      {broker?.status === 'VERIFIED' && !editing && <Work broker={broker} />}
    </>
  )
}

function OfficeCard({ broker: b, onEdit }: { broker: Broker; onEdit: () => void }) {
  const { nameOf } = useSigungu()
  return (
    <DetailSection
      title={b.officeName}
      aside={
        <button type="button" className={smallButton} onClick={onEdit}>
          고치기
        </button>
      }
    >
      <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
        <Badge tone={STATUS[b.status].tone}>{STATUS[b.status].label}</Badge>
        {b.status === 'PENDING' && <span className="break-keep">관리자가 등록번호를 확인하고 있어요. 확인되면 알려 드릴게요. 그동안 중개 매물은 보이지 않아요.</span>}
        {b.status === 'REJECTED' && <span className="break-keep">{b.rejectReason ?? '등록 정보를 다시 확인해 주세요.'} 고쳐서 저장하면 다시 확인해요.</span>}
      </div>
      <InfoList
        rows={[
          ['등록번호', b.registrationNo],
          ['대표', b.representative],
          ['주소', b.officeAddress],
          ['전화', b.phone],
          ['맡는 지역', b.lawdCds.map(nameOf).join(', ')],
          ['소개', b.intro],
        ]}
      />
    </DetailSection>
  )
}

function OfficeForm({ broker, onSaved, onCancel }: { broker: Broker | null; onSaved: () => void; onCancel: (() => void) | null }) {
  const [form, setForm] = useState<BrokerInput>(() =>
    broker
      ? { officeName: broker.officeName, registrationNo: broker.registrationNo, representative: broker.representative, officeAddress: broker.officeAddress, phone: broker.phone, intro: broker.intro, lawdCds: broker.lawdCds }
      : { officeName: '', registrationNo: '', representative: '', officeAddress: '', phone: '', intro: null, lawdCds: [] },
  )
  const { busy, error, run } = useAction()
  const set = (patch: Partial<BrokerInput>) => setForm((f) => ({ ...f, ...patch }))
  return (
    <form
      className={`${cardBox} space-y-4`}
      aria-label="중개사무소 등록"
      onSubmit={async (e) => {
        e.preventDefault()
        if (await run(() => saveMyBroker(form))) onSaved()
      }}
    >
      <div>
        <h2 className="text-sm font-semibold">{broker ? '중개사무소 정보 고치기' : '중개사무소 등록'}</h2>
        <p className={`mt-1 break-keep ${mutedText}`}>
          {broker ? '이름·등록번호·대표자·주소를 바꾸면 다시 확인받아야 해요.' : '관리자가 개설등록번호를 확인한 뒤에 중개 매물을 올릴 수 있어요. 사무소 정보는 매물에 함께 보여요.'}
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField label="사무소 이름" required value={form.officeName} onChange={(v) => set({ officeName: v ?? '' })} maxLength={80} />
        <TextField label="개설등록번호" required value={form.registrationNo} onChange={(v) => set({ registrationNo: v ?? '' })} maxLength={30} placeholder="예) 11680-2024-00123" />
        <TextField label="대표자" required value={form.representative} onChange={(v) => set({ representative: v ?? '' })} maxLength={40} />
        <TextField label="전화" type="tel" required value={form.phone} onChange={(v) => set({ phone: v ?? '' })} maxLength={20} />
        <TextField label="사무소 주소" required wide value={form.officeAddress} onChange={(v) => set({ officeAddress: v ?? '' })} maxLength={200} />
        <SigunguField label="맡는 지역" required value={form.lawdCds} onChange={(v) => set({ lawdCds: v })} max={10} />
        <TextAreaField label="소개" value={form.intro} onChange={(v) => set({ intro: v })} maxLength={500} rows={3} />
      </div>
      <ErrorLine error={error} />
      <div className="flex justify-end gap-2">
        {onCancel && (
          <button type="button" className={plainButton} onClick={onCancel}>
            취소
          </button>
        )}
        <button type="submit" className={primaryButton} disabled={busy}>
          {broker ? '저장' : '등록하고 확인받기'}
        </button>
      </div>
    </form>
  )
}

/** 확인된 사무소의 일감 */
function Work({ broker }: { broker: Broker }) {
  const [version, setVersion] = useState(0)
  const reload = () => setVersion((v) => v + 1)
  const { data, error } = useLoad(`${broker.id}#${version}`, async (signal) => {
    const [listings, brokerages] = await Promise.all([fetchMyListings(signal), fetchBrokerages(signal)])
    return { listings: listings.filter((m) => m.listing.postedAs === 'BROKER'), received: brokerages.filter((b) => b.received) }
  })
  if (error != null) return <ApiProblem error={error} />
  if (!data) return <Loading />
  const waiting = data.received.filter((b) => b.status === 'REQUESTED')
  const holding = data.received.filter((b) => b.status === 'ACCEPTED')
  return (
    <>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="답할 의뢰" value={`${waiting.length}건`} />
        <Stat label="맡은 매물" value={`${holding.length}건`} />
        <Stat label="올린 중개 매물" value={`${data.listings.filter((m) => m.listing.status !== 'DONE').length}건`} />
        <Stat label="확인할 매물" value={`${data.listings.filter((m) => m.needsConfirm).length}건`} />
      </div>
      <DetailSection title="중개 의뢰">
        {waiting.length + holding.length === 0 ? <p className={mutedText}>아직 받은 의뢰가 없어요. 맡는 지역의 집주인이 의뢰하면 알려 드려요.</p> : <BrokerageList list={[...waiting, ...holding]} reload={reload} />}
      </DetailSection>
      <DetailSection
        title="올린 중개 매물"
        aside={
          <Link to="/listings/new" className={smallButton}>
            매물 올리기
          </Link>
        }
      >
        {data.listings.length === 0 ? <Empty>아직 올린 중개 매물이 없어요.</Empty> : <MyListings list={data.listings} reload={reload} />}
      </DetailSection>
      <DemandTable lawdCds={broker.lawdCds} />
    </>
  )
}

/** 관리자 — 확인을 기다리는 중개사무소 */
function Reviews() {
  const [version, setVersion] = useState(0)
  const { data, error } = useLoad(`reviews#${version}`, fetchBrokerReviews)
  const { nameOf } = useSigungu()
  const { busy, error: failed, run } = useAction()
  const review = async (b: Broker, approve: boolean) => {
    const reason = approve ? null : window.prompt('돌려보내는 까닭을 적어 주세요. 중개사에게 그대로 보여요.')
    if (!approve && !reason?.trim()) return
    if (await run(() => reviewBroker(b.id, approve, reason))) setVersion((v) => v + 1)
  }
  if (error != null) return <ApiProblem error={error} />
  return (
    <DetailSection title="확인을 기다리는 중개사무소 (관리자)" aside={data ? `${data.length}곳` : null}>
      {data?.length === 0 && <p className={mutedText}>기다리는 곳이 없어요.</p>}
      <ul className="space-y-3">
        {data?.map((b) => (
          <li key={b.id} className={cardBox}>
            <p className="font-semibold">{b.officeName}</p>
            <p className={mutedText}>
              {b.registrationNo} · {b.representative} · {b.officeAddress} · {b.phone} · {b.lawdCds.map(nameOf).join(', ')}
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <a href="https://www.vworld.kr/dtld/broker/dtld_list_s001.do" target="_blank" rel="noopener noreferrer" className={smallButton}>
                등록번호 조회 ↗
              </a>
              <button type="button" className={`${primaryButton} h-8 px-3 text-xs`} disabled={busy} onClick={() => review(b, true)}>
                확인
              </button>
              <button type="button" className={smallButton} disabled={busy} onClick={() => review(b, false)}>
                돌려보내기
              </button>
            </div>
          </li>
        ))}
      </ul>
      <ErrorLine error={failed} />
    </DetailSection>
  )
}
