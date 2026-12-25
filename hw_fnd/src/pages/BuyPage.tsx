import { useState } from 'react'
import { Link } from 'react-router-dom'
import { type BuyerNeed, type BuyerNeedInput, type ListingQuery, type TradeType, deleteBuyerNeed, fetchBuyerNeeds, fetchListings, queryOf, saveBuyerNeed } from '../api/platform'
import { ApiProblem } from '../components/ApiProblem'
import { DetailSection } from '../components/DetailParts'
import { CheckOption, Chip } from '../components/ListTemplate'
import { FieldGroup, MoneyField, NumberField, SelectField, SigunguField, TextField } from '../components/platform/Fields'
import { ListingCardItem } from '../components/platform/ListingCardItem'
import { Badge, Empty, ErrorLine, Loading, LoginGate, Page } from '../components/platform/PageParts'
import { cardBox, mutedText, plainButton, primaryButton, smallButton } from '../components/platform/styles'
import { useCurrentUser } from '../store/authStore'
import { formatWon } from '../utils/format'
import { PROPERTY_LABEL, TRADE_LABEL } from '../utils/platformText'
import { useAction } from '../utils/useAction'
import { useLoad } from '../utils/useLoad'
import { useSigungu } from '../utils/useSigungu'

/** 집 구하기 — 찾는 조건과 그에 맞는 매물 */
export function BuyPage() {
  return (
    <Page
      title="집 구하기"
      summary="찾는 조건을 저장해 두면 맞는 매물이 올라오거나 가격이 내려올 때 알려 드려요."
      actions={
        <Link to="/listings" className={plainButton}>
          매물 모두 보기
        </Link>
      }
    >
      <LoginGate text="로그인하면 찾는 조건을 저장하고, 맞는 매물이 올라올 때 알림을 받을 수 있어요.">
        <Needs />
      </LoginGate>
      <Latest />
    </Page>
  )
}

function Needs() {
  const user = useCurrentUser()
  const [version, setVersion] = useState(0)
  const [editing, setEditing] = useState<BuyerNeed | 'new' | null>(null)
  const { data, error } = useLoad(user ? `${user.memberId}#${version}` : null, fetchBuyerNeeds)
  const reload = () => {
    setEditing(null)
    setVersion((v) => v + 1)
  }
  if (error != null) return <ApiProblem error={error} />
  if (!data) return <Loading />
  return (
    <>
      {editing ? (
        <NeedForm key={editing === 'new' ? 'new' : editing.id} need={editing === 'new' ? null : editing} onSaved={reload} onCancel={() => setEditing(null)} />
      ) : (
        data.length > 0 && (
          <button type="button" className={plainButton} onClick={() => setEditing('new')}>
            찾는 조건 더하기
          </button>
        )
      )}
      {data.length === 0 && !editing && (
        <Empty
          action={
            <button type="button" className={primaryButton} onClick={() => setEditing('new')}>
              찾는 조건 적기
            </button>
          }
        >
          어떤 집을 찾는지 적어 주세요. 이름과 연락처는 파는 쪽에 보이지 않고, 찾는 사람 수로만 셉니다.
        </Empty>
      )}
      {data.map((n) => (
        <NeedCard key={n.id} need={n} onEdit={() => setEditing(n)} onChanged={reload} />
      ))}
    </>
  )
}

/** 찾는 조건 → 매물 검색 조건 */
function searchOf(n: BuyerNeed): ListingQuery {
  return {
    tradeType: n.tradeType,
    propertyType: n.propertyType,
    lawdCds: n.lawdCds,
    priceMax: n.maxPrice,
    rentMax: n.tradeType === 'MONTHLY' ? n.maxMonthlyRent : null,
    areaMin: n.minArea,
    areaMax: n.maxArea,
    roomsMin: n.minRooms,
  }
}

function NeedCard({ need: n, onEdit, onChanged }: { need: BuyerNeed; onEdit: () => void; onChanged: () => void }) {
  const { nameOf } = useSigungu()
  const { busy, error, run } = useAction()
  const query = searchOf(n)
  const { data } = useLoad(JSON.stringify(query), (signal) => fetchListings({ ...query, size: 4 }, signal))
  const facts = [
    n.propertyType ? PROPERTY_LABEL[n.propertyType] : null,
    n.lawdCds.map(nameOf).join(', '),
    n.maxPrice != null ? `${n.tradeType === 'SALE' ? '' : '보증금 '}${formatWon(n.maxPrice)} 이하` : null,
    n.maxMonthlyRent != null ? `월세 ${formatWon(n.maxMonthlyRent)} 이하` : null,
    n.minArea != null || n.maxArea != null ? `${n.minArea ?? 0}~${n.maxArea ?? ''}㎡` : null,
    n.minRooms != null ? `방 ${n.minRooms}개 이상` : null,
    n.minBuildYear != null ? `${n.minBuildYear}년 이후` : null,
  ].filter(Boolean)
  return (
    <DetailSection title={n.name} aside={n.active ? '알림 켜짐' : '알림 꺼짐'}>
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone="accent">{TRADE_LABEL[n.tradeType]}</Badge>
        <span className="min-w-0 flex-1 text-sm break-keep">{facts.join(' · ')}</span>
        <button type="button" className={smallButton} onClick={onEdit}>
          고치기
        </button>
        <button
          type="button"
          className={smallButton}
          disabled={busy}
          onClick={async () => {
            if (window.confirm(`'${n.name}' 조건을 지울까요?`) && (await run(() => deleteBuyerNeed(n.id)))) onChanged()
          }}
        >
          지우기
        </button>
      </div>
      <ErrorLine error={error} />
      <div className="mt-4">
        {data && data.items.length === 0 && <p className={mutedText}>아직 맞는 매물이 없어요. 올라오면 알려 드릴게요.</p>}
        {data && data.items.length > 0 && (
          <>
            <ul className="grid gap-3 lg:grid-cols-2">
              {data.items.map((l) => (
                <ListingCardItem key={l.id} listing={l} />
              ))}
            </ul>
            {data.total > data.items.length && (
              <Link to={`/listings${queryOf({ ...query })}`} className={`${smallButton} mt-3`}>
                맞는 매물 {data.total.toLocaleString()}건 모두 보기
              </Link>
            )}
          </>
        )}
      </div>
    </DetailSection>
  )
}

function NeedForm({ need, onSaved, onCancel }: { need: BuyerNeed | null; onSaved: () => void; onCancel: () => void }) {
  const [form, setForm] = useState<BuyerNeedInput>(
    () => need ?? { name: '', tradeType: 'SALE', propertyType: 'APT', lawdCds: [], maxPrice: null, maxMonthlyRent: null, minArea: null, maxArea: null, minRooms: null, minBuildYear: null, active: true },
  )
  const { busy, error, run } = useAction()
  const set = (patch: Partial<BuyerNeedInput>) => setForm((f) => ({ ...f, ...patch }))
  return (
    <form
      className={`${cardBox} space-y-4`}
      aria-label="찾는 조건"
      onSubmit={async (e) => {
        e.preventDefault()
        if (await run(() => saveBuyerNeed(need?.id ?? null, { ...form, maxMonthlyRent: form.tradeType === 'MONTHLY' ? form.maxMonthlyRent : null }))) onSaved()
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField label="조건 이름" required value={form.name} onChange={(v) => set({ name: v ?? '' })} maxLength={60} placeholder="예) 강남 출퇴근 30분 전세" />
        <SelectField label="종류" value={form.propertyType} onChange={(v) => set({ propertyType: v })} options={PROPERTY_LABEL} empty="상관없음" />
        <FieldGroup label="거래 방식">
          <div className="flex gap-1.5">
            {(Object.keys(TRADE_LABEL) as TradeType[]).map((t) => (
              <Chip key={t} active={form.tradeType === t} onClick={() => set({ tradeType: t })}>
                {TRADE_LABEL[t]}
              </Chip>
            ))}
          </div>
        </FieldGroup>
        <SigunguField label="지역" required value={form.lawdCds} onChange={(v) => set({ lawdCds: v })} max={5} />
        {/* 값 칸은 따로 한 줄 — 아래의 최소·최대 면적이 나란히 놓인다 */}
        <div className="grid gap-3 sm:col-span-2 sm:grid-cols-2">
          <MoneyField label={form.tradeType === 'SALE' ? '최대 매매가' : '최대 보증금'} value={form.maxPrice} onChange={(v) => set({ maxPrice: v })} />
          {form.tradeType === 'MONTHLY' && <MoneyField label="최대 월세" value={form.maxMonthlyRent} onChange={(v) => set({ maxMonthlyRent: v })} />}
        </div>
        <NumberField label="최소 면적" unit="㎡" value={form.minArea} onChange={(v) => set({ minArea: v })} />
        <NumberField label="최대 면적" unit="㎡" value={form.maxArea} onChange={(v) => set({ maxArea: v })} />
        <NumberField label="최소 방 수" unit="개" integer value={form.minRooms} onChange={(v) => set({ minRooms: v })} />
        <NumberField label="이 해 이후 준공" unit="년" integer value={form.minBuildYear} onChange={(v) => set({ minBuildYear: v })} />
      </div>
      <CheckOption checked={form.active} onChange={(v) => set({ active: v })}>
        맞는 매물이 올라오면 알림 받기
      </CheckOption>
      <ErrorLine error={error} />
      <div className="flex justify-end gap-2">
        <button type="button" className={plainButton} onClick={onCancel}>
          취소
        </button>
        <button type="submit" className={primaryButton} disabled={busy}>
          저장
        </button>
      </div>
    </form>
  )
}

function Latest() {
  const { data } = useLoad('latest', (signal) => fetchListings({ size: 6 }, signal))
  if (!data || data.items.length === 0) return null
  return (
    <DetailSection title="최근 확인된 매물">
      <ul className="grid gap-3 lg:grid-cols-2">
        {data.items.map((l) => (
          <ListingCardItem key={l.id} listing={l} />
        ))}
      </ul>
    </DetailSection>
  )
}
