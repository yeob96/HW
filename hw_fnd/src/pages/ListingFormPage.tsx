import { useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  LISTING_MAX_IMAGES,
  type ListingDetail,
  type ListingImage,
  type ListingInput,
  type TradeType,
  addListingImages,
  deleteListingImage,
  fetchAssets,
  fetchListing,
  fetchMyBroker,
  saveListing,
} from '../api/platform'
import { fetchComplex } from '../api/client'
import { ApiProblem } from '../components/ApiProblem'
import { DetailSection } from '../components/DetailParts'
import { Chip } from '../components/ListTemplate'
import { AreaChips } from '../components/platform/AreaChips'
import { FieldGroup, MoneyField, NumberField, SelectField, TextAreaField, TextField } from '../components/platform/Fields'
import { ListingPhoto } from '../components/platform/ListingCardItem'
import { ErrorLine, Loading, LoginGate, Page } from '../components/platform/PageParts'
import { PlaceField } from '../components/platform/PlaceField'
import { cardBox, mutedText, plainButton, primaryButton } from '../components/platform/styles'
import { useAuthStore, useCurrentUser } from '../store/authStore'
import { switchMode } from '../store/mode'
import { PROPERTY_LABEL, TRADE_LABEL } from '../utils/platformText'
import { shrinkImage } from '../utils/shrinkImage'
import { useAction } from '../utils/useAction'
import { useLoad } from '../utils/useLoad'

const EMPTY: ListingInput = {
  postedAs: 'OWNER',
  tradeType: 'SALE',
  propertyType: 'APT',
  title: '',
  address: null,
  addressDetail: null,
  complexId: null,
  areaM2: null,
  floorNo: null,
  totalFloors: null,
  rooms: null,
  baths: null,
  direction: null,
  buildYear: null,
  price: null,
  deposit: null,
  monthlyRent: null,
  maintenanceFee: null,
  moveInOn: null,
  description: null,
}
const DIRECTIONS = Object.fromEntries(['남향', '남동향', '남서향', '동향', '서향', '북향', '북동향', '북서향'].map((d) => [d, d]))

interface Start {
  input: ListingInput
  images: ListingImage[]
  complexName: string | null
  /** 확인된 중개사무소면 중개 매물로도 올릴 수 있다 */
  canBroker: boolean
}

function startOf(d: ListingDetail, canBroker: boolean): Start {
  const { id: _id, lawdCd: _c, lat: _a, lng: _o, status: _s, imageUrl: _u, broker: _b, createdAt: _t, confirmedAt: _f, ...rest } = d.listing
  return {
    input: { ...rest, addressDetail: d.sellerOnly?.addressDetail ?? null, direction: d.direction, description: d.description },
    images: d.images,
    complexName: d.listing.complexId ? d.listing.address : null,
    canBroker,
  }
}

/** 매물 올리기·고치기 */
export function ListingFormPage() {
  const { id } = useParams()
  const [params] = useSearchParams()
  const user = useCurrentUser()
  const assetId = params.get('asset')

  const { data, error } = useLoad<Start>(user ? `${user.memberId}:${id ?? 'new'}:${assetId ?? ''}` : null, async (signal) => {
    const broker = await fetchMyBroker()
    const canBroker = broker?.status === 'VERIFIED'
    if (id) {
      const detail = await fetchListing(id, signal)
      if (detail.viewer !== 'OWNER') throw new Error('내가 올린 매물만 고칠 수 있어요.')
      return startOf(detail, canBroker)
    }
    // 내 자산에서 왔으면 적어 둔 집 정보로 채운다
    const home = assetId ? (await fetchAssets(signal)).items.find((i) => i.property.id === assetId) : undefined
    const p = home?.property
    return {
      input: p
        ? { ...EMPTY, propertyType: p.propertyType, title: p.name, address: p.address, complexId: p.complexId, areaM2: p.areaM2, floorNo: p.floorNo, buildYear: p.buildYear, maintenanceFee: p.maintenanceFee, price: home.value }
        : { ...EMPTY, postedAs: canBroker && user?.seller?.kind === 'BROKER' ? 'BROKER' : 'OWNER' },
      images: [],
      complexName: p?.complexId ? (p.address ?? p.name) : null,
      canBroker,
    }
  })

  return (
    <Page title={id ? '매물 고치기' : '매물등록'} summary="동·호수는 나와 맡은 중개사에게만 보여요. 올린 뒤 30일마다 아직 거래할 수 있는지 확인해 주세요.">
      <LoginGate text="로그인하면 매물을 올릴 수 있어요.">{error != null ? <ApiProblem error={error} /> : data ? <Form key={id ?? 'new'} id={id ?? null} start={data} /> : <Loading />}</LoginGate>
    </Page>
  )
}

function Form({ id, start }: { id: string | null; start: Start }) {
  const navigate = useNavigate()
  const [form, setForm] = useState(start.input)
  const [complexName, setComplexName] = useState(start.complexName)
  const [files, setFiles] = useState<{ blob: Blob; url: string }[]>([])
  const [images, setImages] = useState(start.images)
  const { busy, error, run, setError } = useAction()
  const set = (patch: Partial<ListingInput>) => setForm((f) => ({ ...f, ...patch }))
  const room = LISTING_MAX_IMAGES - images.length - files.length
  // 고쳐 열었을 때는 단지 이름 자리에 주소가 있다 — 단지를 받아 이름과 평형을 보인다
  const complexId = form.propertyType === 'APT' ? form.complexId : null
  const complex = useLoad(complexId, (signal) => fetchComplex(form.complexId!, signal))
  const detail = complexId && complex.data?.complex.id === complexId ? complex.data : null
  const shownName = detail?.complex.aptNm ?? complexName

  const pickFiles = async (list: FileList | null) => {
    if (!list) return
    const chosen = [...list].slice(0, room)
    if (list.length > room) setError(`사진은 ${LISTING_MAX_IMAGES}장까지 올릴 수 있어요.`)
    const small = await Promise.all(chosen.map(shrinkImage))
    setFiles((f) => [...f, ...small.map((blob) => ({ blob, url: URL.createObjectURL(blob) }))])
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    const sale = form.tradeType === 'SALE'
    const input: ListingInput = { ...form, price: sale ? form.price : null, deposit: sale ? null : form.deposit, monthlyRent: form.tradeType === 'MONTHLY' ? form.monthlyRent : null }
    let savedId = id
    const ok = await run(async () => {
      const saved = await saveListing(id, input)
      savedId = saved.listing.id
    })
    if (!ok || !savedId) return
    if (files.length > 0) {
      const uploaded = await run(() => addListingImages(savedId!, files.map((f) => f.blob)))
      // 글은 저장됐다 — 사진만 다시 올리도록 고치는 화면으로
      if (!uploaded) {
        if (!id) window.alert('매물은 올라갔지만 사진을 올리지 못했어요. 고치기에서 사진을 다시 올려 주세요.')
        if (!id) navigate(`/listings/${savedId}/edit`, { replace: true })
        return
      }
    }
    // 첫 매물 — 이제 판매자 화면을 쓸 수 있다
    if (!id && !useAuthStore.getState().me?.seller?.canSwitch) {
      await useAuthStore.getState().refreshMe()
      if (useAuthStore.getState().me?.seller?.canSwitch) {
        void switchMode('SELLER')
        navigate('/sell?welcome', { replace: true })
        return
      }
    }
    navigate(`/listings/${savedId}`, { replace: true })
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      {start.canBroker && (
        <DetailSection title="누구 이름으로 올릴까요">
          <div className="flex gap-1.5">
            <Chip active={form.postedAs === 'OWNER'} onClick={() => set({ postedAs: 'OWNER' })}>
              내 집 (집주인 직접)
            </Chip>
            <Chip active={form.postedAs === 'BROKER'} onClick={() => set({ postedAs: 'BROKER' })}>
              중개 매물 (사무소 이름)
            </Chip>
          </div>
        </DetailSection>
      )}
      <DetailSection title="거래">
        <div className="grid gap-3 sm:grid-cols-2">
          <FieldGroup label="거래 방식">
            <div className="flex gap-1.5">
              {(Object.keys(TRADE_LABEL) as TradeType[]).map((t) => (
                <Chip key={t} active={form.tradeType === t} onClick={() => set({ tradeType: t })}>
                  {TRADE_LABEL[t]}
                </Chip>
              ))}
            </div>
          </FieldGroup>
          {form.tradeType === 'SALE' && <MoneyField label="매매가" required value={form.price} onChange={(v) => set({ price: v })} />}
          {form.tradeType !== 'SALE' && <MoneyField label="보증금" required value={form.deposit} onChange={(v) => set({ deposit: v })} />}
          {form.tradeType === 'MONTHLY' && <MoneyField label="월세" required value={form.monthlyRent} onChange={(v) => set({ monthlyRent: v })} />}
          <MoneyField label="한 달 관리비" value={form.maintenanceFee} onChange={(v) => set({ maintenanceFee: v })} />
          <TextField label="입주 가능한 날" type="date" value={form.moveInOn} onChange={(v) => set({ moveInOn: v })} hint="비워 두면 '협의'로 보여요." />
        </div>
      </DetailSection>
      <DetailSection title="집">
        <div className="grid gap-3 sm:grid-cols-2">
          <TextField label="제목" required value={form.title} onChange={(v) => set({ title: v ?? '' })} maxLength={100} wide placeholder="예) 남향 로열층, 올수리한 집" />
          <SelectField label="종류" value={form.propertyType} onChange={(v) => v && set({ propertyType: v, complexId: v === 'APT' ? form.complexId : null })} options={PROPERTY_LABEL} />
          <PlaceField
            apartment={form.propertyType === 'APT'}
            complex={form.complexId && shownName ? { id: form.complexId, name: shownName } : null}
            address={form.address}
            required
            onChange={({ complexName: name, ...patch }) => {
              if (name !== undefined) setComplexName(name)
              set(patch)
            }}
          />
          <TextField label="동·호수" value={form.addressDetail} onChange={(v) => set({ addressDetail: v })} maxLength={100} hint="나와 맡은 중개사에게만 보여요." />
          <NumberField label="전용면적" required unit="㎡" value={form.areaM2} onChange={(v) => set({ areaM2: v })} />
          {detail && <AreaChips detail={detail} value={form.areaM2} onPick={(areaM2) => set({ areaM2 })} />}
          <NumberField label="층" unit="층" integer value={form.floorNo} onChange={(v) => set({ floorNo: v })} />
          <NumberField label="전체 층" unit="층" integer value={form.totalFloors} onChange={(v) => set({ totalFloors: v })} />
          <NumberField label="방" unit="개" integer value={form.rooms} onChange={(v) => set({ rooms: v })} />
          <NumberField label="욕실" unit="개" integer value={form.baths} onChange={(v) => set({ baths: v })} />
          <SelectField label="향" value={form.direction} onChange={(v) => set({ direction: v })} options={DIRECTIONS} empty="모름" />
          <NumberField label="준공 연도" unit="년" integer value={form.buildYear} onChange={(v) => set({ buildYear: v })} />
          <TextAreaField label="설명" value={form.description} onChange={(v) => set({ description: v })} maxLength={1000} rows={6} placeholder="수리한 곳, 채광, 주변 편의시설처럼 직접 봐야 아는 것을 적어 주세요." />
        </div>
      </DetailSection>
      <DetailSection title="사진" aside={`${images.length + files.length} / ${LISTING_MAX_IMAGES}장`}>
        <div className="flex flex-wrap gap-2">
          {images.map((i) => (
            <Thumb
              key={i.id}
              url={i.url}
              onRemove={async () => {
                if (id && window.confirm('올린 사진을 지울까요?') && (await run(() => deleteListingImage(id, i.id)))) setImages((l) => l.filter((x) => x.id !== i.id))
              }}
            />
          ))}
          {files.map((f) => (
            <Thumb
              key={f.url}
              url={f.url}
              onRemove={() => {
                URL.revokeObjectURL(f.url)
                setFiles((l) => l.filter((x) => x.url !== f.url))
              }}
            />
          ))}
          {room > 0 && (
            <label className="flex h-24 w-28 cursor-pointer items-center justify-center rounded-lg border border-dashed border-neutral-300 text-xs text-neutral-500 hover:border-neutral-500 dark:border-neutral-700 dark:text-neutral-400">
              사진 더하기
              <input
                type="file"
                accept="image/*"
                multiple
                className="sr-only"
                onChange={(e) => {
                  void pickFiles(e.target.files)
                  e.target.value = ''
                }}
              />
            </label>
          )}
        </div>
      </DetailSection>
      <div className={`${cardBox} space-y-3`}>
        <p className={`break-keep ${mutedText}`}>팔 권한이 없는 집이나 사실과 다른 내용을 올리면 안 돼요. 거짓 매물은 내려갈 수 있어요.</p>
        <ErrorLine error={error} />
        <div className="flex justify-end gap-2">
          <Link to={id ? `/listings/${id}` : '/sell'} className={plainButton}>
            취소
          </Link>
          <button type="submit" className={primaryButton} disabled={busy}>
            {busy ? '저장하는 중…' : id ? '저장' : '매물 올리기'}
          </button>
        </div>
      </div>
    </form>
  )
}

function Thumb({ url, onRemove }: { url: string; onRemove: () => void }) {
  return (
    <span className="relative">
      <ListingPhoto url={url} className="h-24 w-28 rounded-lg" />
      <button type="button" onClick={onRemove} aria-label="사진 빼기" className="absolute top-1 right-1 flex h-6 w-6 cursor-pointer items-center justify-center rounded-full bg-black/60 text-xs text-white hover:bg-black/80">
        ✕
      </button>
    </span>
  )
}
