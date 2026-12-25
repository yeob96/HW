import { useState } from 'react'
import { fetchComplex } from '../../api/client'
import { type AssetInput, type AssetProperty, type Tenure, saveAsset } from '../../api/platform'
import { PROPERTY_LABEL, TENURE_LABEL } from '../../utils/platformText'
import { contractOf } from '../../utils/contractPrice'
import { useAction } from '../../utils/useAction'
import { useHouseDeals } from '../../utils/useHouseDeals'
import { useLoad } from '../../utils/useLoad'
import { CheckOption } from '../ListTemplate'
import { AreaChips } from './AreaChips'
import { ContractCompare } from './ContractCompare'
import { FieldGroup, MoneyField, NumberField, SelectField, TextAreaField, TextField } from './Fields'
import { ErrorLine } from './PageParts'
import { PlaceField } from './PlaceField'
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

/** 현거주지는 이름을 따로 묻지 않는다 — 단지 이름이나 주소가 이름이 된다 */
const autoName = (complexName: string | null, address: string | null) => (complexName ?? address ?? '현거주지').slice(0, 60)

/** 자산 적기·고치기 — 현거주지면 계약 형태까지 정하고 최근 시세와 견준다. 아니면 보유 부동산 */
export function AssetForm({ property, residence, onSaved, onCancel }: { property: AssetProperty | null; residence: boolean; onSaved: () => void; onCancel: () => void }) {
  const [form, setForm] = useState<AssetInput>(() => (property ? inputOf(property) : { ...EMPTY, residence }))
  const [complexName, setComplexName] = useState(property?.complexId ? property.name || property.address || '고른 단지' : null)
  const { busy, error, run } = useAction()
  const set = (patch: Partial<AssetInput>) => setForm((f) => ({ ...f, ...patch }))
  const own = form.tenure === 'OWN'
  const apartment = form.propertyType === 'APT'
  const complex = useLoad(apartment ? form.complexId : null, (signal) => fetchComplex(form.complexId!, signal))
  const detail = form.complexId && !complex.loading && complex.data?.complex.id === form.complexId ? complex.data : null
  // 빌라·오피스텔은 단지가 없어 주소 주변의 실거래로 견준다
  const house = useHouseDeals(form.residence ? form.propertyType : undefined, form.address, contractOf(form.tenure), 600)
  // 고쳐 열었을 때는 이름 자리에 주소가 있을 수 있다 — 단지를 받으면 단지 이름으로
  const shownName = detail?.complex.aptNm ?? complexName

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    // 거주 방식을 바꿔 가려진 칸의 값은 보내지 않는다
    const input: AssetInput = {
      ...form,
      name: form.residence ? autoName(form.complexId ? shownName : null, form.address) : form.name,
      acquiredOn: own ? form.acquiredOn : null,
      acquiredPrice: own ? form.acquiredPrice : null,
      manualValue: own ? form.manualValue : null,
      deposit: form.tenure === 'JEONSE' || form.tenure === 'MONTHLY' ? form.deposit : null,
      monthlyRent: form.tenure === 'MONTHLY' ? form.monthlyRent : null,
    }
    if (await run(() => saveAsset(property?.id ?? null, input))) onSaved()
  }

  const title = form.residence ? (property?.residence ? '현거주지 바꾸기' : '현거주지 설정') : property ? `${property.name} 고치기` : '보유 부동산 적기'

  return (
    <form onSubmit={submit} className={`${cardBox} space-y-4`} aria-label={property ? '자산 고치기' : '자산 적기'}>
      <h2 className="text-sm font-semibold">{title}</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        {!form.residence && <TextField label="이름" value={form.name} onChange={(v) => set({ name: v ?? '' })} required maxLength={60} placeholder="예) 세 준 오피스텔" />}
        {(property || !residence) && (
          <FieldGroup label="거주 여부">
            <CheckOption checked={form.residence} onChange={(v) => set({ residence: v, tenure: v ? form.tenure : 'OWN' })}>
              지금 여기 살아요 (현거주지는 한 곳만)
            </CheckOption>
          </FieldGroup>
        )}
        {form.residence && <SelectField<Tenure> label="계약 형태" value={form.tenure} onChange={(v) => v && set({ tenure: v })} options={TENURE_LABEL} />}
        <SelectField label="주거 형태" value={form.propertyType} onChange={(v) => v && set({ propertyType: v, complexId: v === 'APT' ? form.complexId : null })} options={PROPERTY_LABEL} />
        <PlaceField
          apartment={apartment}
          complex={form.complexId && shownName ? { id: form.complexId, name: shownName } : null}
          address={form.address}
          onChange={({ complexName: name, ...patch }) => {
            if (name !== undefined) setComplexName(name)
            set(patch)
          }}
        />
        <NumberField label="전용면적" value={form.areaM2} onChange={(v) => set({ areaM2: v })} unit="㎡" hint="등기부등본이나 건축물대장의 전용면적" />
        <NumberField label="층" value={form.floorNo} onChange={(v) => set({ floorNo: v })} unit="층" integer />
        {detail && <AreaChips detail={detail} value={form.areaM2} onPick={(areaM2) => set({ areaM2 })} />}
        {own && (
          <>
            <MoneyField label="구매한 가격" value={form.acquiredPrice} onChange={(v) => set({ acquiredPrice: v })} />
            <TextField label="구매한 날" type="date" value={form.acquiredOn} onChange={(v) => set({ acquiredOn: v })} />
          </>
        )}
        {(form.tenure === 'JEONSE' || form.tenure === 'MONTHLY') && <MoneyField label="보증금" value={form.deposit} onChange={(v) => set({ deposit: v })} required={form.tenure === 'JEONSE'} />}
        {form.tenure === 'MONTHLY' && <MoneyField label="월세" value={form.monthlyRent} onChange={(v) => set({ monthlyRent: v })} />}
        {form.residence && <ContractCompare home={form} detail={detail} loading={!!form.complexId && complex.loading} house={house} />}
        {own && <MoneyField label="지금 시세 (직접 적기)" value={form.manualValue} onChange={(v) => set({ manualValue: v })} hint={apartment ? '비워 두면 단지 실거래로 어림해요.' : '아파트가 아니면 직접 적어야 순자산에 들어가요.'} />}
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
