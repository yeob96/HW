import { useState } from 'react'
import { type AssetInput, type AssetProperty, type Tenure, saveAsset } from '../../api/platform'
import { PROPERTY_LABEL, TENURE_LABEL } from '../../utils/platformText'
import { useAction } from '../../utils/useAction'
import { CheckOption } from '../ListTemplate'
import { ComplexField, FieldGroup, MoneyField, NumberField, SelectField, TextAreaField, TextField } from './Fields'
import { ErrorLine } from './PageParts'
import { cardBox, plainButton, primaryButton } from './styles'

const EMPTY: AssetInput = {
  name: '',
  residence: false,
  tenure: 'OWN',
  propertyType: 'APT',
  address: null,
  complexId: null,
  areaM2: null,
  floorNo: null,
  buildYear: null,
  acquiredOn: null,
  acquiredPrice: null,
  deposit: null,
  monthlyRent: null,
  loanBalance: null,
  loanRate: null,
  maintenanceFee: null,
  manualValue: null,
  memo: null,
}

function inputOf(p: AssetProperty): AssetInput {
  const { id: _id, lawdCd: _lawdCd, lat: _lat, lng: _lng, ...input } = p
  return input
}

/** 자산 적기·고치기 — 사는 집이면 거주 방식까지, 아니면 보유 부동산 */
export function AssetForm({ property, residence, onSaved, onCancel }: { property: AssetProperty | null; residence: boolean; onSaved: () => void; onCancel: () => void }) {
  const [form, setForm] = useState<AssetInput>(() => (property ? inputOf(property) : { ...EMPTY, residence, name: residence ? '우리 집' : '' }))
  const [complexName, setComplexName] = useState(property?.complexId ? (property.address ?? '고른 단지') : null)
  const { busy, error, run } = useAction()
  const set = (patch: Partial<AssetInput>) => setForm((f) => ({ ...f, ...patch }))
  const own = form.tenure === 'OWN'

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    // 거주 방식을 바꿔 가려진 칸의 값은 보내지 않는다
    const input: AssetInput = {
      ...form,
      acquiredOn: own ? form.acquiredOn : null,
      acquiredPrice: own ? form.acquiredPrice : null,
      manualValue: own ? form.manualValue : null,
      deposit: form.tenure === 'JEONSE' || form.tenure === 'MONTHLY' ? form.deposit : null,
      monthlyRent: form.tenure === 'MONTHLY' ? form.monthlyRent : null,
    }
    if (await run(() => saveAsset(property?.id ?? null, input))) onSaved()
  }

  return (
    <form onSubmit={submit} className={`${cardBox} space-y-4`} aria-label={property ? '자산 고치기' : '자산 적기'}>
      <h2 className="text-sm font-semibold">{property ? `${property.name} 고치기` : form.residence ? '지금 사는 집' : '보유 부동산 적기'}</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField label="이름" value={form.name} onChange={(v) => set({ name: v ?? '' })} required maxLength={60} placeholder="예) 우리 집" />
        <SelectField label="종류" value={form.propertyType} onChange={(v) => v && set({ propertyType: v, complexId: v === 'APT' ? form.complexId : null })} options={PROPERTY_LABEL} />
        <FieldGroup label="거주 여부">
          <CheckOption checked={form.residence} onChange={(v) => set({ residence: v, tenure: v ? form.tenure : 'OWN' })}>
            지금 여기 살아요 (사는 집은 한 곳만)
          </CheckOption>
        </FieldGroup>
        {form.residence && <SelectField<Tenure> label="거주 방식" value={form.tenure} onChange={(v) => v && set({ tenure: v })} options={TENURE_LABEL} />}
        {form.propertyType === 'APT' && (
          <ComplexField
            picked={form.complexId && complexName ? { id: form.complexId, name: complexName } : null}
            onPick={(hit) => {
              setComplexName(hit?.aptNm ?? null)
              set({ complexId: hit?.id ?? null, buildYear: hit?.buildYear ?? form.buildYear })
            }}
          />
        )}
        {!form.complexId && <TextField label="주소" value={form.address} onChange={(v) => set({ address: v })} wide maxLength={200} placeholder="예) 서울 강남구 역삼동 1" />}
        <NumberField label="전용면적" value={form.areaM2} onChange={(v) => set({ areaM2: v })} unit="㎡" hint="등기부등본이나 건축물대장의 전용면적" />
        <NumberField label="층" value={form.floorNo} onChange={(v) => set({ floorNo: v })} unit="층" integer />
        {own && (
          <>
            <MoneyField label="산 가격" value={form.acquiredPrice} onChange={(v) => set({ acquiredPrice: v })} />
            <TextField label="산 날" type="date" value={form.acquiredOn} onChange={(v) => set({ acquiredOn: v })} />
            <MoneyField label="지금 시세 (직접 적기)" value={form.manualValue} onChange={(v) => set({ manualValue: v })} hint="비워 두면 단지 실거래로 어림해요." />
          </>
        )}
        {(form.tenure === 'JEONSE' || form.tenure === 'MONTHLY') && <MoneyField label="보증금" value={form.deposit} onChange={(v) => set({ deposit: v })} required={form.tenure === 'JEONSE'} />}
        {form.tenure === 'MONTHLY' && <MoneyField label="월세" value={form.monthlyRent} onChange={(v) => set({ monthlyRent: v })} />}
        <MoneyField label="남은 대출" value={form.loanBalance} onChange={(v) => set({ loanBalance: v })} />
        <NumberField label="대출 금리" value={form.loanRate} onChange={(v) => set({ loanRate: v })} unit="%" />
        <MoneyField label="한 달 관리비" value={form.maintenanceFee} onChange={(v) => set({ maintenanceFee: v })} />
        <TextAreaField label="메모" value={form.memo} onChange={(v) => set({ memo: v })} maxLength={500} rows={2} />
      </div>
      <ErrorLine error={error} />
      <div className="flex justify-end gap-2">
        <button type="button" className={plainButton} onClick={onCancel}>
          취소
        </button>
        <button type="submit" className={primaryButton} disabled={busy}>
          {busy ? '저장하는 중…' : '저장'}
        </button>
      </div>
    </form>
  )
}
