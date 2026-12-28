import { useState } from 'react'
import { type Broker, type BrokerInput, saveMyBroker } from '../../api/platform'
import { useAction } from '../../utils/useAction'
import { useSigungu } from '../../utils/useSigungu'
import { DetailSection, InfoList } from '../DetailParts'
import { SigunguField, TextAreaField, TextField } from './Fields'
import { Badge, ErrorLine } from './PageParts'
import { businessNoText } from '../../utils/platformText'
import { cardBox, mutedText, plainButton, primaryButton, smallButton } from './styles'

const OFFICE = {
  PENDING: { label: '확인 중', tone: 'accent' },
  VERIFIED: { label: '확인됨', tone: 'good' },
  REJECTED: { label: '돌려보냄', tone: 'bad' },
} as const
const BUSINESS = {
  WAITING: { label: '확인 대기', tone: 'accent' },
  VERIFIED: { label: '확인됨', tone: 'good' },
  FAILED: { label: '확인 안 됨', tone: 'bad' },
} as const

/** 중개사무소 정보 — 없으면 바로 적는 칸, 있으면 확인 상태와 고치기 */
export function OfficeSection({ broker, onSaved }: { broker: Broker | null; onSaved: () => void }) {
  const [editing, setEditing] = useState(false)
  if (!broker || editing) {
    return (
      <OfficeForm
        broker={broker}
        onSaved={() => {
          setEditing(false)
          onSaved()
        }}
        onCancel={broker ? () => setEditing(false) : null}
      />
    )
  }
  return <OfficeCard broker={broker} onEdit={() => setEditing(true)} onSaved={onSaved} />
}

function OfficeCard({ broker: b, onEdit, onSaved }: { broker: Broker; onEdit: () => void; onSaved: () => void }) {
  const { nameOf } = useSigungu()
  const { busy, error, run } = useAction()
  const again = async () => {
    if (await run(() => saveMyBroker(inputOf(b)))) onSaved()
  }
  const adFree = b.status === 'VERIFIED' && b.business?.check === 'VERIFIED'
  return (
    <DetailSection
      title={b.officeName}
      aside={
        <button type="button" className={smallButton} onClick={onEdit}>
          고치기
        </button>
      }
    >
      <ul className="mb-4 space-y-2 text-sm">
        <Check badge={OFFICE[b.status]} name="중개사무소 등록번호">
          {b.status === 'PENDING' && '관리자가 확인하고 있어요. 확인되면 알려 드리고, 그때부터 중개 매물을 올릴 수 있어요.'}
          {b.status === 'REJECTED' && `${b.rejectReason ?? '등록 정보를 다시 확인해 주세요.'} 고쳐서 저장하면 다시 확인해요.`}
        </Check>
        {b.business ? (
          <Check badge={BUSINESS[b.business.check]} name="사업자등록번호">
            {b.business.message}
            {b.business.check !== 'VERIFIED' && (
              <button type="button" className="ml-1.5 cursor-pointer font-semibold underline" disabled={busy} onClick={again}>
                {busy ? '확인하는 중…' : '다시 확인'}
              </button>
            )}
          </Check>
        ) : (
          <Check badge={{ label: '아직 없음', tone: 'plain' }} name="사업자등록번호">
            적고 확인되면 모든 광고가 사라져요.
          </Check>
        )}
      </ul>
      <p className={`mb-4 rounded-lg px-3 py-2 text-sm break-keep ${adFree ? 'bg-emerald-500/10 text-emerald-700' : 'bg-neutral-100 dark:bg-neutral-800'}`}>
        {adFree ? '두 가지가 모두 확인돼 광고 없이 쓰고 있어요.' : '두 가지가 모두 확인되면 광고 없이 쓸 수 있어요.'}
      </p>
      <ErrorLine error={error} />
      <InfoList
        rows={[
          ['등록번호', b.registrationNo],
          ['대표', b.representative],
          ['주소', b.officeAddress],
          ['전화', b.phone],
          ['맡는 지역', b.lawdCds.map(nameOf).join(', ')],
          ['사업자등록번호', b.business ? `${businessNoText(b.business.businessNo)} (나에게만 보여요)` : null],
          ['소개', b.intro],
        ]}
      />
    </DetailSection>
  )
}

function Check({ badge, name, children }: { badge: { label: string; tone: 'plain' | 'accent' | 'good' | 'bad' }; name: string; children?: React.ReactNode }) {
  return (
    <li className="flex items-start gap-2">
      <Badge tone={badge.tone}>{badge.label}</Badge>
      <span className="min-w-0 flex-1 break-keep">
        <span className="font-medium">{name}</span>
        {children && <span className={`block ${mutedText}`}>{children}</span>}
      </span>
    </li>
  )
}

function inputOf(b: Broker): BrokerInput {
  return {
    officeName: b.officeName,
    registrationNo: b.registrationNo,
    representative: b.representative,
    officeAddress: b.officeAddress,
    phone: b.phone,
    intro: b.intro,
    lawdCds: b.lawdCds,
    businessNo: b.business?.businessNo ?? null,
    openedOn: b.business?.openedOn ?? null,
  }
}

const EMPTY: BrokerInput = { officeName: '', registrationNo: '', representative: '', officeAddress: '', phone: '', intro: null, lawdCds: [], businessNo: null, openedOn: null }

function OfficeForm({ broker, onSaved, onCancel }: { broker: Broker | null; onSaved: () => void; onCancel: (() => void) | null }) {
  const [form, setForm] = useState<BrokerInput>(() => (broker ? inputOf(broker) : EMPTY))
  const { busy, error, run } = useAction()
  const set = (patch: Partial<BrokerInput>) => setForm((f) => ({ ...f, ...patch }))
  return (
    <form
      className={`${cardBox} space-y-5`}
      aria-label="중개사무소 등록"
      onSubmit={async (e) => {
        e.preventDefault()
        if (await run(() => saveMyBroker({ ...form, openedOn: form.businessNo ? form.openedOn : null }))) onSaved()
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
      <fieldset className="rounded-xl bg-neutral-50 p-4 dark:bg-neutral-800/60">
        <legend className="sr-only">사업자등록번호 확인</legend>
        <p className="text-sm font-semibold">광고 없이 쓰기</p>
        <p className={`mt-1 mb-3 break-keep ${mutedText}`}>사업자등록번호가 국세청 기록과 맞으면 모든 광고가 사라져요. 번호는 나에게만 보여요. 나중에 적어도 돼요.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <TextField label="사업자등록번호" value={form.businessNo} onChange={(v) => set({ businessNo: v })} maxLength={12} placeholder="숫자 10자리" />
          <TextField label="개업일" type="date" value={form.openedOn} onChange={(v) => set({ openedOn: v })} required={form.businessNo != null} hint="사업자등록증의 ‘개업연월일’이에요." />
        </div>
      </fieldset>
      <ErrorLine error={error} />
      <div className="flex justify-end gap-2">
        {onCancel && (
          <button type="button" className={plainButton} onClick={onCancel}>
            취소
          </button>
        )}
        <button type="submit" className={primaryButton} disabled={busy}>
          {busy ? '저장하는 중…' : broker ? '저장' : '등록하고 확인받기'}
        </button>
      </div>
    </form>
  )
}
