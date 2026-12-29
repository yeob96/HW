import { type ComplexSummary, type OnbidItem, apiGet, apiSend, apiUpload, mediaUrl } from './client'

/**
 * 목적별 기능(내 자산 · 매물 거래 · 공매 투자) API. 금액은 모두 원이다.
 * 단지 요약(ComplexSummary)의 stats.price 만 국토부 자료 그대로 만원이다.
 */

export type PropertyType = 'APT' | 'OFFI' | 'VILLA' | 'HOUSE' | 'STORE' | 'LAND' | 'ETC'
export type TradeType = 'SALE' | 'JEONSE' | 'MONTHLY'

/** 빈 값을 뺀 쿼리 문자열. 목록은 쉼표로 잇는다 */
export function queryOf(params: Record<string, string | number | boolean | string[] | null | undefined>): string {
  const q = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) {
    if (v == null || v === '' || v === false || (Array.isArray(v) && v.length === 0)) continue
    q.set(k, Array.isArray(v) ? v.join(',') : String(v))
  }
  const text = q.toString()
  return text ? `?${text}` : ''
}

/** 단지 이름 찾기 — 받아 둔 단지 가운데서. 시세(stats)는 비어 온다 */
export type ComplexHit = Omit<ComplexSummary, 'stats'>

export function searchComplexes(q: string, lawdCd: string | null, signal?: AbortSignal): Promise<ComplexHit[]> {
  return apiGet(`/api/complexes/search${queryOf({ q, lawdCd })}`, { signal })
}

// ───────────────────────── 자리 고르기 ─────────────────────────

/** 주소·건물 이름 검색이나 지도에서 고른 자리 — 도로명이 없는 땅은 road 가 null */
export interface Spot {
  name: string | null
  road: string | null
  jibun: string | null
  lat: number
  lng: number
}

export function searchSpots(q: string, signal?: AbortSignal): Promise<Spot[]> {
  return apiGet(`/api/places/search${queryOf({ q })}`, { signal })
}

export function spotAt(lat: number, lng: number, signal?: AbortSignal): Promise<Spot> {
  return apiGet(`/api/places/point${queryOf({ lat, lng })}`, { signal })
}

/** 그 자리의 아파트 단지 — sameLot 은 지번이 같은 곳 */
export interface ComplexAt {
  id: string
  aptNm: string
  buildYear: number | null
  sameLot: boolean
}

export function complexesAt(jibun: string, lat: number, lng: number): Promise<ComplexAt[]> {
  return apiGet(`/api/places/complexes${queryOf({ jibun, lat, lng })}`)
}

/** 빌라·오피스텔 — 그 주소의 동네에서 최근에 거래된 것. 금액은 만원, sameBuilding 은 지번이 같다 */
export interface HouseDeals {
  umdNm: string | null
  trades: { dealDate: string; area: number; price: number; sameBuilding: boolean }[]
  rents: { dealDate: string; area: number; deposit: number; monthlyRent: number; sameBuilding: boolean }[]
  /** 새로 받지 못한 까닭 (활용신청 전·주소를 못 알아봄) — 저장해 둔 거래가 있으면 같이 온다 */
  message: string | null
}

export function fetchHouseDeals(type: 'VILLA' | 'OFFI', address: string, rent: boolean, signal?: AbortSignal): Promise<HouseDeals> {
  return apiGet(`/api/places/house-deals${queryOf({ type, address, rent: String(rent) })}`, { signal })
}

/** 원룸·작은 집 — 건물(지번)마다의 최근 전월세 계약. 금액은 만원, 월세 0 은 전세 */
export interface StudioDeal {
  dealDate: string
  area: number
  floor: number | null
  deposit: number
  monthlyRent: number
}
export interface StudioBuilding {
  id: string
  /** 오피스텔 · 연립다세대 · 소형 아파트(도시형 생활주택) — 아파트의 id 는 'APT-단지 id' */
  kind: 'OFFI' | 'RH' | 'APT'
  name: string | null
  address: string
  umdNm: string
  buildYear: number | null
  lat: number | null
  lng: number | null
  /** 새것부터 */
  deals: StudioDeal[]
}
export interface StudioRents {
  buildings: StudioBuilding[]
  months: number
  maxArea: number
  /** 아직 자리를 찾지 않은 건물 수 — 0 이 될 때까지 다시 물으면 채워진다 */
  pending: number
  message: string | null
}

export function fetchStudioRents(code: string, signal?: AbortSignal): Promise<StudioRents> {
  return apiGet(`/api/places/studio-rents${queryOf({ code })}`, { signal })
}

// ───────────────────────── 내 자산 ─────────────────────────

/** OWN 자가 · JEONSE 전세 · MONTHLY 월세 · FREE 무상 거주 */
export type Tenure = 'OWN' | 'JEONSE' | 'MONTHLY' | 'FREE'

export interface AssetInput {
  name: string
  residence: boolean
  tenure: Tenure
  propertyType: PropertyType
  address: string | null
  complexId: string | null
  areaM2: number | null
  floorNo: number | null
  buildYear: number | null
  acquiredOn: string | null
  acquiredPrice: number | null
  deposit: number | null
  monthlyRent: number | null
  loanBalance: number | null
  loanRate: number | null
  maintenanceFee: number | null
  manualValue: number | null
  memo: string | null
  /** 한 달에 갚는 돈 — 비우면 금리로 이자만 셈한다 */
  loanPayment: number | null
  /** 전월세 계약 기간 — 자가면 세를 준 계약 */
  contractFrom: string | null
  contractTo: string | null
}

export interface AssetProperty extends AssetInput {
  id: string
  lawdCd: string | null
  lat: number | null
  lng: number | null
}

/** MANUAL 직접 적은 값 · TRADE 단지의 같은 면적 실거래 · TRADE_UNIT 단지 ㎡당가로 어림 · NONE 모름 */
export type ValueBasis = 'MANUAL' | 'TRADE' | 'TRADE_UNIT' | 'NONE'

export interface AssetItem {
  property: AssetProperty
  value: number | null
  valueBasis: ValueBasis
  growthPct: number | null
  tradeCount12m: number | null
  lastDealDate: string | null
  equity: number | null
  liability: number
  gain: number | null
  gainPct: number | null
  monthlyInterest: number
  /** 대출로 한 달에 나가는 돈 — 적은 상환액, 없으면 이자 */
  monthlyLoan?: number
  monthlyCost: number
}

/** 분양 대금의 갈래 — 계약금 · 중도금 · 잔금 · 옵션비 */
export type PaymentKind = 'CONTRACT' | 'MIDDLE' | 'BALANCE' | 'OPTION'
/** 중도금 대출 이자 — DEFERRED 이자후불제 · FREE 무이자 · MONTHLY 매달 내가 냄 */
export type InterestMode = 'DEFERRED' | 'FREE' | 'MONTHLY'

export interface PresalePaymentInput {
  kind: PaymentKind
  dueOn: string
  amount: number
  /** 이 가운데 중도금 대출로 내는 돈 */
  loan: number
}

export interface PresalePayment extends PresalePaymentInput {
  /** 내는 날이 지났다 — 낸 것으로 본다 */
  paid: boolean
  interestSoFar: number
  /** 금리가 그대로일 때 입주 예정일까지 */
  interestTotal: number
}

export interface PresaleInput {
  name: string
  /** 청약홈 분양 공고 번호 — 직접 적었으면 null */
  noticeNo: string | null
  address: string | null
  areaM2: number | null
  /** 동·호 */
  unit: string | null
  moveInOn: string | null
  basePrice: number | null
  optionPrice: number | null
  /** 분양권을 사들이며 준 웃돈 */
  premium: number | null
  loanRate: number | null
  interestMode: InterestMode
  manualValue: number | null
  memo: string | null
  payments: PresalePaymentInput[]
}

export interface PresaleRight extends Omit<PresaleInput, 'payments' | 'areaM2' | 'moveInOn' | 'basePrice' | 'optionPrice' | 'premium'> {
  id: string
  lawdCd: string | null
  lat: number | null
  lng: number | null
  approxLocation: boolean
  areaM2: number
  moveInOn: string
  basePrice: number
  optionPrice: number
  premium: number
  payments: PresalePayment[]
}

/** 가진 분양권 하나 — 금액은 원 */
export interface PresaleItem {
  right: PresaleRight
  /** 지금 시세 — 모르면 null */
  price: number | null
  /** MANUAL 직접 적음 · RIGHT_TRADE 이 단지 전매 실거래 · NEARBY 주변 새 아파트로 어림 · NONE 모름 */
  basis: 'MANUAL' | 'RIGHT_TRADE' | 'NEARBY' | 'NONE'
  basisCount: number
  /** 이 단지의 전매 거래 — 최근 것부터 */
  deals: { date: string; floor: number | null; area: number; price: number }[]
  nearby: { complexId: string; name: string; umdNm: string; buildYear: number | null; km: number; area: number; price: number; pricePerM2: number }[]
  /** 분양가 + 옵션비 + 웃돈 */
  cost: number
  /** 분양가와 견준 지금 시세 */
  baseGain: number | null
  baseGainPct: number | null
  /** cost 와 견준 지금 시세 */
  gain: number | null
  gainPct: number | null
  paid: number
  /** 낸 대금 가운데 내 돈 */
  myPaid: number
  /** 내 주머니에서 나간 돈 — 낸 대금 + 웃돈 + 매달 낸 이자 */
  myMoney: number
  unpaid: number
  loanNow: number
  loanTotal: number
  /** 이자를 셈할 수 있는지 — 대출이 있는데 금리를 안 적었으면 false */
  rateKnown: boolean
  interestSoFar: number
  interestTotal: number
  monthlyInterest: number
  /** 입주 때 정리할 돈 — 잔금 + 대출 전액 + (후불이면) 이자 */
  atMoveIn: number
  /** 시세 − 아직 안 낸 대금 */
  value: number | null
  liability: number
  equity: number | null
  monthlyCost: number
}

export const deletePresale = (id: string) => apiSend<null>(`/api/assets/presales/${id}`, 'DELETE')

export function savePresale(id: string | null, input: PresaleInput): Promise<PresaleItem> {
  return apiSend<PresaleItem>(id ? `/api/assets/presales/${id}` : '/api/assets/presales', id ? 'PUT' : 'POST', input) as Promise<PresaleItem>
}

/** 청약홈의 지난 분양 공고 (2020-02 부터, 서울·경기·인천). moveIn 은 'yyyy-MM' */
export interface PresaleNoticeHit {
  no: string
  name: string
  address: string | null
  announced: string | null
  moveIn: string | null
  households: number | null
}

export const searchPresaleNotices = (q: string, signal?: AbortSignal) => apiGet<PresaleNoticeHit[]>(`/api/presale-notices${queryOf({ q })}`, { signal })

export interface AssetOverview {
  consented: boolean
  items: AssetItem[]
  /** 가진 분양권 — 입주가 가까운 순. 옛 서버는 주지 않는다 */
  presales?: PresaleItem[]
  total: { value: number; liability: number; netWorth: number; gain: number; monthlyCost: number; unknownValues: number }
}

export const fetchAssets = (signal?: AbortSignal) => apiGet<AssetOverview>('/api/assets', { signal })
export const consentAssets = () => apiSend<null>('/api/assets/consent', 'POST')
export const withdrawAssets = () => apiSend<null>('/api/assets/consent', 'DELETE')
export const deleteAsset = (id: string) => apiSend<null>(`/api/assets/${id}`, 'DELETE')

export function saveAsset(id: string | null, input: AssetInput): Promise<AssetProperty> {
  return apiSend<AssetProperty>(id ? `/api/assets/${id}` : '/api/assets', id ? 'PUT' : 'POST', input) as Promise<AssetProperty>
}

export type BetterFocus = 'BALANCED' | 'SPACE' | 'NEWNESS' | 'COMMUTE' | 'GROWTH' | 'SAVING'

export interface BetterCandidate {
  complex: ComplexSummary
  price: number
  acquisitionTax: number
  brokerageFee: number
  needed: number
  left: number
  /** 50 = 지금 집과 같음 */
  score: number
  commuteKm: number | null
  changes: { item: string; better: boolean; text: string }[]
  listingCount: number
}

export interface BetterHomes {
  home: AssetProperty
  homeValue: number | null
  homeValueBasis: ValueBasis
  fromHome: number
  cash: number
  houseCount: number
  regions: { code: string; name: string }[]
  areaMin: number
  areaMax: number
  workplaceUsed: boolean
  compared: number
  candidates: BetterCandidate[]
  notes: string[]
}

export interface BetterQuery {
  lawdCds: string[]
  extraCash: number | null
  newLoan: number | null
  areaMin: number | null
  areaMax: number | null
  focus: BetterFocus
  regulated: boolean
}

export function fetchBetterHomes(query: BetterQuery, signal?: AbortSignal): Promise<BetterHomes> {
  return apiGet(`/api/assets/better${queryOf({ ...query })}`, { signal })
}

// ───────────────────────── 매물 ─────────────────────────

export type ListingStatus = 'ACTIVE' | 'RESERVED' | 'DONE' | 'HIDDEN'

export interface BrokerCard {
  id: string
  officeName: string
  registrationNo: string
  representative: string
  officeAddress: string
  phone: string
}

export interface ListingCard {
  id: string
  postedAs: 'OWNER' | 'BROKER'
  tradeType: TradeType
  propertyType: PropertyType
  title: string
  address: string
  lawdCd: string | null
  lat: number | null
  lng: number | null
  complexId: string | null
  areaM2: number | null
  floorNo: number | null
  totalFloors: number | null
  rooms: number | null
  baths: number | null
  buildYear: number | null
  price: number | null
  deposit: number | null
  monthlyRent: number | null
  maintenanceFee: number | null
  moveInOn: string | null
  status: ListingStatus
  imageUrl: string | null
  broker: BrokerCard | null
  createdAt: string
  confirmedAt: string
  /** 관리자가 내렸는지 — 올린 사람에게만 보이는 매물 (예전 서버면 없음) */
  held?: boolean
}

export interface ListingPage {
  items: ListingCard[]
  page: number
  size: number
  total: number
  totalPages: number
}

export type ListingSort = 'RECENT' | 'PRICE_ASC' | 'PRICE_DESC' | 'AREA_DESC'

export interface ListingQuery {
  tradeType?: TradeType | null
  propertyType?: PropertyType | null
  lawdCds?: string[]
  complexId?: string | null
  brokerId?: string | null
  postedAs?: 'OWNER' | 'BROKER' | null
  priceMin?: number | null
  priceMax?: number | null
  rentMax?: number | null
  areaMin?: number | null
  areaMax?: number | null
  roomsMin?: number | null
  q?: string
  sort?: ListingSort
  page?: number
  size?: number
}

export interface ListingImage {
  id: string
  url: string
}

export interface ListingDetail {
  listing: ListingCard
  direction: string | null
  description: string | null
  images: ListingImage[]
  history: { status: ListingStatus; tradeType: TradeType; price: number | null; deposit: number | null; monthlyRent: number | null; changedAt: string }[]
  /** 집주인이 직접 올린 매물의 표시 이름 (일부를 가린 것) */
  ownerName: string | null
  market: { price: number; diffPct: number; tradeCount12m: number; lastDealDate: string } | null
  viewer: 'OWNER' | 'BROKER' | 'VISITOR'
  /** 올린 사람·맡은 중개사만 */
  sellerOnly: { addressDetail: string | null; missing: string[]; buyers: number; favorites: number } | null
}

export interface MyListing {
  listing: ListingCard
  inquiries: number
  favorites: number
  buyers: number
  missing: string[]
  needsConfirm: boolean
}

export interface ListingInput {
  postedAs: 'OWNER' | 'BROKER'
  tradeType: TradeType
  propertyType: PropertyType
  title: string
  address: string | null
  addressDetail: string | null
  complexId: string | null
  areaM2: number | null
  floorNo: number | null
  totalFloors: number | null
  rooms: number | null
  baths: number | null
  direction: string | null
  buildYear: number | null
  price: number | null
  deposit: number | null
  monthlyRent: number | null
  maintenanceFee: number | null
  moveInOn: string | null
  description: string | null
}

export const LISTING_MAX_IMAGES = 10

const cardWithBase = (c: ListingCard): ListingCard => ({ ...c, imageUrl: mediaUrl(c.imageUrl) })
const imageWithBase = (i: ListingImage): ListingImage => ({ ...i, url: mediaUrl(i.url) ?? i.url })
const detailWithBase = (d: ListingDetail): ListingDetail => ({
  ...d,
  listing: cardWithBase(d.listing),
  images: d.images.map(imageWithBase),
})

export async function fetchListings(query: ListingQuery, signal?: AbortSignal): Promise<ListingPage> {
  const page = await apiGet<ListingPage>(`/api/listings${queryOf({ ...query })}`, { signal })
  return { ...page, items: page.items.map(cardWithBase) }
}

/** 지도에 한 번에 보이려고 조건에 맞는 전부를 — 100건씩 많아야 20쪽(2,000건) */
export async function fetchAllListings(query: ListingQuery, signal?: AbortSignal): Promise<ListingPage> {
  const first = await fetchListings({ ...query, page: 0, size: 100 }, signal)
  const rest = await Promise.all(Array.from({ length: Math.max(0, Math.min(first.totalPages, 20) - 1) }, (_, i) => fetchListings({ ...query, page: i + 1, size: 100 }, signal)))
  // 받는 사이에 새 매물이 끼면 같은 것이 두 쪽에 올 수 있다
  const items = new Map([first, ...rest].flatMap((p) => p.items).map((l) => [l.id, l]))
  return { ...first, items: [...items.values()] }
}

export async function fetchMyListings(signal?: AbortSignal): Promise<MyListing[]> {
  const list = await apiGet<MyListing[]>('/api/listings/mine', { signal })
  return list.map((m) => ({ ...m, listing: cardWithBase(m.listing) }))
}

export async function fetchListing(id: string, signal?: AbortSignal): Promise<ListingDetail> {
  return detailWithBase(await apiGet<ListingDetail>(`/api/listings/${encodeURIComponent(id)}`, { signal }))
}

export async function saveListing(id: string | null, input: ListingInput): Promise<ListingDetail> {
  const saved = await apiSend<ListingDetail>(id ? `/api/listings/${id}` : '/api/listings', id ? 'PUT' : 'POST', input)
  return detailWithBase(saved as ListingDetail)
}

export const setListingStatus = (id: string, status: ListingStatus, closedPrice?: number | null) =>
  apiSend<unknown>(`/api/listings/${id}/status`, 'PUT', { status, closedPrice: closedPrice ?? null })
export const confirmListing = (id: string) => apiSend<unknown>(`/api/listings/${id}/confirm`, 'POST')
export const deleteListing = (id: string) => apiSend<null>(`/api/listings/${id}`, 'DELETE')
export const deleteListingImage = (id: string, imageId: string) => apiSend<unknown>(`/api/listings/${id}/images/${imageId}`, 'DELETE')

export async function addListingImages(id: string, files: Blob[]): Promise<ListingImage[]> {
  const form = new FormData()
  files.forEach((f, i) => form.append('files', f, f instanceof File ? f.name : `photo-${i + 1}.jpg`))
  return (await apiUpload<ListingImage[]>(`/api/listings/${id}/images`, form)).map(imageWithBase)
}

// ───────────────────────── 문의 ─────────────────────────

export type MessageKind = 'TEXT' | 'VISIT' | 'OFFER'

export interface InquiryInput {
  kind: MessageKind
  content: string | null
  offerPrice?: number | null
  /** 방문하고 싶은 때 — yyyy-MM-ddTHH:mm (한국 시간) */
  visitAt?: string | null
}

export interface InquiryMessage {
  id: string
  side: 'BUYER' | 'SELLER'
  senderName: string
  kind: MessageKind
  content: string | null
  offerPrice: number | null
  visitAt: string | null
  decision: 'PENDING' | 'ACCEPTED' | 'DECLINED' | null
  createdAt: string
}

export interface InquiryRoom {
  id: string
  listing: ListingCard
  /** 내가 구매자 쪽인지 파는 쪽인지 */
  side: 'BUYER' | 'SELLER'
  buyerName: string
  last: InquiryMessage | null
  unread: number
  lastMessageAt: string
  stage: CustomerStage
  /** 파는 쪽이 먼저 말을 걸고 답을 기다리는 중 — 더 보낼 수 없다 */
  waiting: boolean
  /** 파는 쪽만 보는 손님 메모 */
  memo: string | null
}

/** LIKED 관심만 · SENT 먼저 말을 걸고 기다림 · TALK 이야기 중 · VISIT 방문을 잡음 · OFFER 가격 제안 · DONE 거래 끝 */
export type CustomerStage = 'LIKED' | 'SENT' | 'TALK' | 'VISIT' | 'OFFER' | 'DONE'

/** 내 매물에 관심을 보인 손님. room 이 없으면 관심만 누른 사람 — likeId 로 먼저 말을 건다 */
export interface Customer {
  likeId: string | null
  room: InquiryRoom | null
  listing: ListingCard
  name: string
  stage: CustomerStage
  at: string
}

export interface InquiryThread {
  room: InquiryRoom
  messages: InquiryMessage[]
}

const threadWithBase = (t: InquiryThread): InquiryThread => ({ ...t, room: { ...t.room, listing: cardWithBase(t.room.listing) } })

export async function fetchInquiries(signal?: AbortSignal): Promise<InquiryRoom[]> {
  const rooms = await apiGet<InquiryRoom[]>('/api/inquiries', { signal })
  return rooms.map((r) => ({ ...r, listing: cardWithBase(r.listing) }))
}

export async function fetchInquiry(id: string, signal?: AbortSignal): Promise<InquiryThread> {
  return threadWithBase(await apiGet<InquiryThread>(`/api/inquiries/${encodeURIComponent(id)}`, { signal }))
}

export const fetchUnreadChats = async () => (await apiGet<{ unread: number }>('/api/inquiries/unread')).unread

export async function fetchCustomers(signal?: AbortSignal): Promise<Customer[]> {
  const list = await apiGet<Customer[]>('/api/customers', { signal })
  return list.map((c) => ({ ...c, listing: cardWithBase(c.listing) }))
}

/** 관심 누른 손님에게 먼저 — 답이 오기 전에는 한 번만 */
export async function greetCustomer(likeId: string, content: string): Promise<InquiryThread> {
  return threadWithBase((await apiSend<InquiryThread>(`/api/customers/${likeId}/chat`, 'POST', { content })) as InquiryThread)
}

export const saveCustomerMemo = (roomId: string, memo: string | null) => apiSend<InquiryRoom>(`/api/inquiries/${roomId}/memo`, 'PUT', { memo })

export async function openInquiry(listingId: string, input: InquiryInput): Promise<InquiryThread> {
  return threadWithBase((await apiSend<InquiryThread>(`/api/listings/${listingId}/inquiries`, 'POST', input)) as InquiryThread)
}

export async function sendInquiry(id: string, input: InquiryInput): Promise<InquiryThread> {
  return threadWithBase((await apiSend<InquiryThread>(`/api/inquiries/${id}/messages`, 'POST', input)) as InquiryThread)
}

export async function decideInquiry(messageId: string, accept: boolean): Promise<InquiryThread> {
  return threadWithBase((await apiSend<InquiryThread>(`/api/inquiries/messages/${messageId}/decision`, 'POST', { accept })) as InquiryThread)
}

// ───────────────────────── 중개사무소 · 중개 의뢰 ─────────────────────────

export interface Broker extends BrokerCard {
  intro: string | null
  lawdCds: string[]
  openListings: number
  status: 'PENDING' | 'VERIFIED' | 'REJECTED'
  rejectReason: string | null
  createdAt: string
  /** 본인·관리자에게만. 사업자등록번호를 적지 않았으면 null */
  business: { businessNo: string; openedOn: string; check: 'WAITING' | 'VERIFIED' | 'FAILED'; message: string | null } | null
}

export type BrokerInput = Pick<Broker, 'officeName' | 'registrationNo' | 'representative' | 'officeAddress' | 'phone' | 'intro' | 'lawdCds'> & {
  /** 적으면 개업일도 있어야 국세청에서 확인한다 */
  businessNo: string | null
  openedOn: string | null
}

export const fetchBrokers = (lawdCd: string | null, signal?: AbortSignal) => apiGet<Broker[]>(`/api/brokers${queryOf({ lawdCd })}`, { signal })
export const saveMyBroker = (input: BrokerInput) => apiSend<Broker>('/api/brokers/me', 'PUT', input) as Promise<Broker>
/** 등록하지 않았으면 null */
export const fetchMyBroker = () => apiSend<Broker>('/api/brokers/me', 'GET')
export const fetchBrokerReviews = (signal?: AbortSignal) => apiGet<Broker[]>('/api/brokers/reviews', { signal })
export const reviewBroker = (id: string, approve: boolean, reason: string | null, businessConfirmed = false) =>
  apiSend<Broker>(`/api/brokers/${id}/review`, 'POST', { approve, reason, businessConfirmed })

export interface Brokerage {
  id: string
  status: 'REQUESTED' | 'ACCEPTED' | 'DECLINED' | 'CANCELLED'
  message: string | null
  requestedAt: string
  /** 내가 받은 의뢰면 true */
  received: boolean
  listing: ListingCard
  broker: BrokerCard
}

export async function fetchBrokerages(signal?: AbortSignal): Promise<Brokerage[]> {
  const list = await apiGet<Brokerage[]>('/api/brokerages', { signal })
  return list.map((b) => ({ ...b, listing: cardWithBase(b.listing) }))
}
export const requestBrokerage = (listingId: string, brokerId: string, message: string | null) =>
  apiSend<Brokerage>('/api/brokerages', 'POST', { listingId, brokerId, message })
export const decideBrokerage = (id: string, accept: boolean) => apiSend<Brokerage>(`/api/brokerages/${id}/decision`, 'POST', { accept })
export const cancelBrokerage = (id: string) => apiSend<Brokerage>(`/api/brokerages/${id}`, 'DELETE')

// ───────────────────────── 찾는 조건 ─────────────────────────

export interface BuyerNeedInput {
  name: string
  tradeType: TradeType
  propertyType: PropertyType | null
  lawdCds: string[]
  maxPrice: number | null
  maxMonthlyRent: number | null
  minArea: number | null
  maxArea: number | null
  minRooms: number | null
  minBuildYear: number | null
  active: boolean
}
export interface BuyerNeed extends BuyerNeedInput {
  id: string
}

export const fetchBuyerNeeds = (signal?: AbortSignal) => apiGet<BuyerNeed[]>('/api/buyer-needs', { signal })
export const saveBuyerNeed = (id: string | null, input: BuyerNeedInput) =>
  apiSend<BuyerNeed>(id ? `/api/buyer-needs/${id}` : '/api/buyer-needs', id ? 'PUT' : 'POST', input) as Promise<BuyerNeed>
export const deleteBuyerNeed = (id: string) => apiSend<null>(`/api/buyer-needs/${id}`, 'DELETE')

/** 시군구·거래 방식별로 찾는 사람 수. medianBudget 은 3명 이상일 때만 */
export interface Demand {
  lawdCd: string
  tradeType: TradeType
  buyers: number
  medianBudget: number | null
}
export const fetchDemand = (lawdCds: string[], signal?: AbortSignal) => apiGet<Demand[]>(`/api/buyer-needs/demand${queryOf({ lawdCds })}`, { signal })

// ───────────────────────── 공매 투자 ─────────────────────────

export interface Recommendation {
  item: OnbidItem
  score: number
  marketPrice: number | null
  marketScope: string | null
  marketSamples: number
  discountPct: number | null
  expectedBid: number | null
  reasons: string[]
  risks: string[]
}

export interface Recommendations {
  compared: number
  withMarket: number
  items: Recommendation[]
}

export interface RecommendQuery {
  budget: number | null
  /** "시도" 또는 "시도>시군구" */
  areas: string[]
  usgSclsNm: string | null
  includeWarning: boolean
}

export function fetchRecommendations(query: RecommendQuery, signal?: AbortSignal): Promise<Recommendations> {
  return apiGet(`/api/invest/recommendations${queryOf({ ...query })}`, { signal })
}

export type CheckItem = 'RIGHTS' | 'TENANT' | 'OWNERSHIP' | 'BUILDING' | 'LAND' | 'EVICTION' | 'SITE' | 'FEE' | 'MONEY' | 'NOTICE'
export type CheckResult = 'OK' | 'PROBLEM'

export interface BidPlan {
  onbidCltrno: number
  propertyType: PropertyType
  lowestBid: number | null
  appraisal: number | null
  cost: {
    bid: number
    acquisitionRatePct: number
    acquisitionTax: number
    legal: number
    assumed: number
    repair: number
    eviction: number
    interest: number
    total: number
    /** 총비용에서 대출을 뺀, 내가 준비할 돈 */
    cash: number
  }
  marketAvailable: boolean
  marketPrice: number | null
  marketScope: string | null
  marketReason: string | null
  expectedBid: number | null
  medianRatePct: number | null
  profit: number | null
  roiPct: number | null
  marginPct: number
  /** 목표 이익이 남는 가장 높은 입찰가 */
  maxBid: number | null
  checklist: { item: CheckItem; label: string; help: string; level: 'WARNING' | 'CAUTION' | null; messages: string[]; result: CheckResult | null; memo: string | null }[]
  notes: string[]
}

export interface BidPlanQuery {
  bid: number | null
  assumed: number | null
  repair: number | null
  eviction: number | null
  loan: number | null
  loanRate: number | null
  months: number | null
  houseCount: number | null
  regulated: boolean
  marginPct: number | null
}

export function fetchBidPlan(id: number | string, query: BidPlanQuery, signal?: AbortSignal): Promise<BidPlan> {
  return apiGet(`/api/invest/items/${id}/plan${queryOf({ ...query })}`, { signal })
}

export type NoteStage = 'RESEARCH' | 'READY' | 'BID' | 'WON' | 'LOST' | 'DROPPED'

export interface AuctionNoteInput {
  stage: NoteStage
  myBid: number | null
  assumedCost: number | null
  repairCost: number | null
  evictionCost: number | null
  loanAmount: number | null
  memo: string | null
  checks: { item: CheckItem; result: CheckResult; memo: string | null }[]
}
export interface AuctionNote extends Omit<AuctionNoteInput, 'checks'> {
  item: OnbidItem
  checklist: BidPlan['checklist']
  checkedCount: number
  problemCount: number
  updatedAt: string
}

export const fetchAuctionNotes = (signal?: AbortSignal) => apiGet<AuctionNote[]>('/api/auction-notes', { signal })
/** 적어 둔 것이 없으면 null */
export const fetchAuctionNote = (id: number | string) => apiSend<AuctionNote>(`/api/auction-notes/${id}`, 'GET')
export const saveAuctionNote = (id: number | string, input: AuctionNoteInput) =>
  apiSend<AuctionNote>(`/api/auction-notes/${id}`, 'PUT', input) as Promise<AuctionNote>
export const deleteAuctionNote = (id: number | string) => apiSend<null>(`/api/auction-notes/${id}`, 'DELETE')
