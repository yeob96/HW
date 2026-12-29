/**
 * 백엔드(Spring Boot) 호출용 얇은 클라이언트.
 *
 * 개발 중에는 VITE_API_BASE_URL을 비워 두고 Vite 프록시(/api → localhost:8080)를 쓴다.
 * 배포 환경처럼 백엔드가 다른 도메인에 있으면 .env에 VITE_API_BASE_URL을 채운다.
 */
const BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/$/, '')

export class ApiError extends Error {
  readonly status: number
  /** 백엔드가 준 오류 코드 (NOT_REGISTERED, NOT_CONFIGURED …) */
  code: string | null = null

  constructor(message: string, status: number) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

/** 백엔드 주소(소셜 로그인처럼 브라우저가 직접 이동해야 할 때). 개발 중에는 Spring 8080 으로 바로 간다 */
export const BACKEND_ORIGIN = BASE_URL || (import.meta.env.DEV ? 'http://localhost:8080' : '')

/** 로그인 정보 없이 직접 보낼 때의 주소 (방문 통계) */
export const apiUrl = (path: string) => `${BASE_URL}${path}`

let tokenProvider: () => string | null = () => null
let onUnauthorized: () => void = () => {}

/** authStore 가 등록한다. 요청마다 최신 토큰을 싣고, 토큰이 거절되면 로그아웃하고 다시 로그인하게 안내한다 */
export function setAuthTokenProvider(provider: () => string | null, unauthorized: () => void) {
  tokenProvider = provider
  onUnauthorized = unauthorized
}

function authHeaders(): Record<string, string> {
  const token = tokenProvider()
  return token ? { Authorization: `Bearer ${token}` } : {}
}

/** 응답 본문의 message 를 꺼내 ApiError 로 만든다 */
async function toError(res: Response): Promise<ApiError> {
  const body = await res
    .json()
    .catch(() => null) as { message?: string; code?: string } | null
  if (res.status === 401 && tokenProvider()) onUnauthorized()
  const error = new ApiError(body?.message ?? `${res.status} ${res.statusText}`, res.status)
  error.code = body?.code ?? null
  return error
}

export async function apiGet<T>(path: string, init?: RequestInit): Promise<T> {
  const url = `${BASE_URL}${path.startsWith('/') ? path : `/${path}`}`
  const res = await fetch(url, {
    ...init,
    headers: { Accept: 'application/json', ...authHeaders(), ...init?.headers },
  })
  if (!res.ok) {
    throw await toError(res)
  }
  return (await res.json()) as T
}

export interface HealthResponse {
  status: string
  name: string
  profiles: string[]
  time: string
}

/** 프론트 ↔ 백엔드 연결 확인 */
export function fetchHealth(signal?: AbortSignal): Promise<HealthResponse> {
  return apiGet<HealthResponse>('/api/health', { signal })
}

// ───────────────────────── 등기 분석 ─────────────────────────

/** READY → QUEUED → PROCESSING ⇄ RETRYING → COMPLETED / FAILED / CANCELLED */
export type AnalysisStatus = 'READY' | 'QUEUED' | 'PROCESSING' | 'RETRYING' | 'COMPLETED' | 'FAILED' | 'CANCELLED'

export const ANALYSIS_RUNNING: AnalysisStatus[] = ['READY', 'QUEUED', 'PROCESSING', 'RETRYING']
export const ANALYSIS_TERMINAL: AnalysisStatus[] = ['COMPLETED', 'FAILED', 'CANCELLED']

/** 분석 워크플로 단계 하나의 실행 기록 */
export interface AnalysisStepView {
  step: string
  label: string
  attempt: number
  status: 'RUNNING' | 'SUCCESS' | 'FAILED' | 'SKIPPED'
  /** 수집 실패(COLLECTION)·문서 해석 실패(PARSE)·규칙·LLM·저장 실패를 구분한다 */
  failureKind: 'COLLECTION' | 'PARSE' | 'RULE' | 'LLM' | 'SAVE' | 'UNEXPECTED' | null
  errorCode: string | null
  summary: string | null
  startedAt: string
  endedAt: string | null
}

/** 결과가 무엇으로, 언제 기준으로 만들어졌는지 */
export interface AnalysisProvenance {
  completeness: 'FULL' | 'PARTIAL'
  missingItems: string[]
  /** 등기부 발급·열람일 */
  dataAsOf: string | null
  ruleVersion: string | null
  parserVersion: string | null
  resultSchemaVersion: string | null
  llmProvider: string | null
  llmModel: string | null
  promptVersion: string | null
  ragIndexVersion: string | null
}
/** STARTED: 새로 분석 시작 · CACHED: 24시간 캐시 재사용 · IN_PROGRESS: 진행 중인 분석에 연결 */
export type AnalysisOrigin = 'STARTED' | 'CACHED' | 'IN_PROGRESS'
export type Verdict = '소멸' | '인수' | '판단보류' | '해당없음'
export type RiskLevel = 'LOW' | 'MEDIUM' | 'HIGH' | 'UNKNOWN'

export interface AnalysisTicket {
  analysisId: string
  targetKey: string
  status: AnalysisStatus
  origin: AnalysisOrigin
  cachedUntil: string | null
  message: string
}

export interface RightVerdict {
  rankNo: string
  section: string
  kind: string
  purpose: string
  receivedOn: string | null
  holder: string | null
  amount: number | null
  cancelled: boolean
  confidence: number
  verdict: Verdict
  reason: string
}

export interface AnalysisPayload {
  propertyDescription: string | null
  document: {
    originalFilename: string | null
    pageCount: number | null
    textExtracted: boolean
    parseVersion: string
    rightCount: number
  }
  baseRight: {
    found: boolean
    rankNo: string | null
    section: string | null
    kind: string | null
    receivedOn: string | null
    reason: string
  }
  rights: RightVerdict[]
  tenancy: {
    verdict: Verdict
    registeredLeases: string[]
    reason: string
    requiredDocuments: string[]
  }
  assumed: {
    knownAmount: number
    hasUnknownAmount: boolean
    assumedRightCount: number
    note: string
  }
  openQuestions: string[]
  warnings: string[]
  disclaimer: string
  /** 수집한 공매 물건과 이어졌을 때만 — 온비드 공고의 주의와 실거래 시세 */
  onbid?: {
    onbidCltrno: number
    /** 물건상세(임대차·점유)까지 봤는지 */
    checked: boolean
    cautions: OnbidCaution[]
    market?: { medianPrice: number; scopeLabel: string | null; sampleCount: number; lowestToMarketPct: number | null }
  }
}

export interface AnalysisView {
  analysisId: string
  targetKey: string
  /** 수집한 온비드 물건과 연결되면 물건번호 */
  auctionId: number | null
  status: AnalysisStatus
  currentStep: string | null
  currentStepLabel: string | null
  retryCount: number
  nextRetryAt: string | null
  provenance: AnalysisProvenance | null
  steps: AnalysisStepView[]
  requestedAt: string | null
  startedAt: string | null
  completedAt: string | null
  errorCode: string | null
  errorSummary: string | null
  riskLevel: RiskLevel | null
  headline: string | null
  cachedUntil: string | null
  result: AnalysisPayload | null
}

/**
 * 분석 요청. 24시간 캐시가 살아 있으면 파일 없이도 결과를 받는다.
 * 캐시가 없거나 만료됐으면 등기부등본 PDF 가 필요하다.
 */
export async function requestAnalysis(targetKey: string, file?: File | null): Promise<AnalysisTicket> {
  // targetKey 는 쿼리 파라미터로 보낸다. 사건번호의 한글("타경")을 멀티파트 폼 필드로 보내면
  // Tomcat 이 ISO-8859-1 로 디코딩해 글자가 깨진다(복구 불가).
  const form = new FormData()
  if (file) form.append('file', file)

  const url = `${BASE_URL}/api/analyses?targetKey=${encodeURIComponent(targetKey)}`
  // 로그인했으면 토큰을 실어 요청한 회원으로 남긴다 (비로그인도 분석할 수 있다)
  const res = await fetch(url, { method: 'POST', body: form, headers: authHeaders() })
  if (!res.ok) {
    const message = await res
      .json()
      .then((body: { message?: string }) => body.message)
      .catch(() => null)
    throw new ApiError(message ?? `${res.status} ${res.statusText}`, res.status)
  }
  return (await res.json()) as AnalysisTicket
}

export function fetchAnalysis(analysisId: string, signal?: AbortSignal): Promise<AnalysisView> {
  return apiGet<AnalysisView>(`/api/analyses/${analysisId}`, { signal })
}

/** 물건 기준 조회. 캐시가 없으면 null */
export async function fetchAnalysisByTarget(targetKey: string, signal?: AbortSignal): Promise<AnalysisView | null> {
  try {
    return await apiGet<AnalysisView>(`/api/analyses/by-target/${encodeURIComponent(targetKey)}`, { signal })
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) return null
    throw err
  }
}

/**
 * 상태 변경 스트림. 결과 본문은 오지 않으므로, 완료 이벤트를 받으면 fetchAnalysis 로 결과를 가져온다.
 * 연결이 끊겨 이벤트를 놓쳐도 fetchAnalysis 로 현재 상태를 다시 확인할 수 있다.
 */
/** SSE 상태 이벤트 — 결과 본문은 없고 상태·현재 단계만 온다 */
export interface AnalysisStatusEvent {
  analysisId: string
  status: AnalysisStatus
  currentStep: string | null
  currentStepLabel: string | null
  retryCount: number
  nextRetryAt: string | null
  errorCode: string | null
  errorSummary: string | null
}

export function subscribeAnalysis(
  analysisId: string,
  onStatus: (event: AnalysisStatusEvent) => void,
  onError?: () => void,
): () => void {
  const source = new EventSource(`${BASE_URL}/api/analyses/${analysisId}/events`)

  source.addEventListener('status', (event) => {
    try {
      const data = JSON.parse((event as MessageEvent<string>).data) as AnalysisStatusEvent
      onStatus(data)
    } catch {
      /* 이벤트가 깨져도 폴링으로 복구한다 */
    }
  })
  source.onerror = () => {
    source.close()
    onError?.()
  }

  return () => source.close()
}

// ───────────────────────── 신규 물건 알림 ─────────────────────────

export interface AlertSubscription {
  id: string
  name: string
  enabled: boolean
  sdNm: string | null
  sggNm: string | null
  usgMclsIds: string | null
  prptDivCds: string | null
  minPrice: number | null
  maxPrice: number | null
  maxLowstRatio: number | null
  minUsbdNft: number | null
  createdAt: string
}

export type SubscriptionInput = Omit<AlertSubscription, 'id' | 'enabled' | 'createdAt'> & {
  id?: string
}

export interface AlertNotification {
  id: string
  subscriptionName: string
  /** 공매 물건 알림일 때만 */
  onbidCltrno: number | null
  cltrMngNo: string | null
  /** 눌렀을 때 갈 곳 */
  targetType: AlertTargetType
  targetId: string | null
  title: string
  body: string
  createdAt: string
  readAt: string | null
  kind: AlertKind
  /** 마감 임박 알림의 기준 시간 (24 = 마감 24시간 전) */
  deadlineHours: number | null
}

/**
 * NEW_ITEM: 관심조건 신규 물건 · DEADLINE: 관심 물건 마감 임박 · LISTING_MATCH: 찾는 조건에 맞는 매물 ·
 * INQUIRY: 매물 채팅 · BROKERAGE: 중개 의뢰 · BROKER_REVIEW: 중개사무소 확인 · CONTRACT: 전월세 계약 만기 · SAFETY: 신고 결과·제재
 */
export type AlertKind = 'NEW_ITEM' | 'DEADLINE' | 'LISTING_MATCH' | 'INQUIRY' | 'BROKERAGE' | 'BROKER_REVIEW' | 'CONTRACT' | 'SAFETY'
export type AlertTargetType = 'AUCTION' | 'LISTING' | 'INQUIRY' | 'BROKER' | 'ASSET' | 'SAFETY' | 'REPORT'

export interface Inbox {
  unreadCount: number
  notifications: AlertNotification[]
}

export interface CollectorStatus {
  configured: boolean
  totalItems: number
  pendingAlert: number
  lastRunAt: string | null
  lastRunBaseline: boolean | null
  lastRunCalls: number | null
  lastRunCreated: number | null
  lastRunUpdated: number | null
  lastRunNotifications: number | null
  lastRunDurationMs: number | null
  lastRunError: string | null
}

export async function apiSend<T>(path: string, method: string, body?: unknown): Promise<T | null> {
  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers: {
      ...authHeaders(),
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (!res.ok) {
    throw await toError(res)
  }
  if (res.status === 204) return null
  return (await res.json()) as T
}

/** 파일이 든 양식 보내기 */
export async function apiUpload<T>(path: string, form: FormData): Promise<T> {
  const res = await fetch(`${BASE_URL}${path}`, { method: 'POST', headers: authHeaders(), body: form })
  if (!res.ok) throw await toError(res)
  return (res.status === 204 ? null : await res.json()) as T
}

/** 로그인해야 볼 수 있는 파일 — 주소만으로는 열리지 않아 받아서 보인다 */
export async function apiBlob(path: string, signal?: AbortSignal): Promise<Blob> {
  const res = await fetch(`${BASE_URL}${path}`, { headers: authHeaders(), signal })
  if (!res.ok) throw await toError(res)
  return res.blob()
}

/** 서버가 준 사진 주소(/api/…)를 이 화면에서 열 수 있는 주소로 */
export function mediaUrl(path: string | null): string | null {
  return path == null ? null : `${BASE_URL}${path}`
}

export function fetchSubscriptions(): Promise<AlertSubscription[]> {
  return apiGet<AlertSubscription[]>('/api/alerts/subscriptions')
}

export function saveSubscription(input: SubscriptionInput): Promise<AlertSubscription> {
  return apiSend<AlertSubscription>('/api/alerts/subscriptions', 'POST', input) as Promise<AlertSubscription>
}

export function setSubscriptionEnabled(id: string, enabled: boolean): Promise<null> {
  return apiSend<null>(`/api/alerts/subscriptions/${id}/enabled?enabled=${enabled}`, 'POST') as Promise<null>
}

export function deleteSubscription(id: string): Promise<null> {
  return apiSend<null>(`/api/alerts/subscriptions/${id}`, 'DELETE') as Promise<null>
}

export function fetchInbox(limit = 50): Promise<Inbox> {
  return apiGet<Inbox>(`/api/alerts/notifications?limit=${limit}`)
}

export function markNotificationRead(id: string): Promise<null> {
  return apiSend<null>(`/api/alerts/notifications/${id}/read`, 'POST') as Promise<null>
}

export function markAllNotificationsRead(): Promise<null> {
  return apiSend<null>('/api/alerts/notifications/read-all', 'POST') as Promise<null>
}

export function fetchCollectorStatus(): Promise<CollectorStatus> {
  return apiGet<CollectorStatus>('/api/collector/status')
}

export function runCollector(): Promise<CollectorStatus> {
  return apiSend<CollectorStatus>('/api/collector/run', 'POST') as Promise<CollectorStatus>
}

/** 새 알림 스트림. 개수만 오므로 받으면 목록을 다시 부른다. EventSource 는 헤더를 못 실어 토큰을 쿼리로 보낸다 */
export function subscribeAlerts(onAlert: () => void): () => void {
  const token = tokenProvider() ?? ''
  const source = new EventSource(`${BASE_URL}/api/alerts/stream?access_token=${encodeURIComponent(token)}`)
  source.addEventListener('alert', () => onAlert())
  source.onerror = () => source.close()
  return () => source.close()
}

// ───────────────────────── 회원 ─────────────────────────

export type SocialProvider = 'naver' | 'google' | 'kakao'

export interface MeView {
  id: string
  loginId: string | null
  displayName: string
  email: string | null
  phone: string | null
  address: string | null
  hasPassword: boolean
  socialAccounts: { provider: SocialProvider; email: string | null; nickname: string | null; linkedAt: string }[]
  /** 지역 검색 기본값 ("시도>시군구" 경로). 예전 서버면 없을 수 있다 */
  defaultRegions?: string[]
  /** 다니는 곳 — 매물에서 이동 시간을 잴 도착지. 정하지 않았으면 null (예전 서버면 없음) */
  workplace?: Workplace | null
  /** 관리자(APP_ADMIN_LOGIN_IDS) — 수집·정리 실행 API 를 부를 수 있다 */
  admin?: boolean
  /** 마지막으로 쓴 화면 — SELL 이면 판매자, 그 밖에는 구매자 */
  purpose?: Purpose | null
  /** 판매자로 등록했거나 매물을 올린 사람만. 그 밖에는 null (예전 서버면 없음) */
  seller?: SellerStatus | null
  /** 관심 누른 매물의 판매자가 먼저 채팅을 보내도 되는지. 아직 묻지 않았으면 null (예전 서버면 없음) */
  sellerChatOk?: boolean | null
  /** 지금 약관에 동의했는지 — false 면 먼저 묻는다 (예전 서버면 없음) */
  termsAgreed?: boolean
  /** 비매너 신고를 AI 가 판단해도 되는지 — 거부하면 관리자가 본다 (예전 서버면 없음) */
  aiJudgeOk?: boolean
  /** 이용이 정지됐으면 그 까닭. until 이 null 이면 영구 정지 */
  stop?: { until: string | null; reason: string } | null
  /** 첫 로그인 이용 가이드를 봤거나 생략했는지 — false 면 한 번 띄운다 (예전 서버면 없음) */
  guided?: boolean
  /** 내 AI 연결을 쓸 수 있는지 — 서버에서 꺼 두면 false (예전 서버면 없음) */
  aiAccess?: boolean
}

/** OWNER 내 집을 직접 내놓는 사람 · BROKER 중개사무소 */
export type SellerKind = 'OWNER' | 'BROKER'

export interface SellerStatus {
  kind: SellerKind
  /** 올린 매물 수 */
  listings: number
  /** 판매자 화면으로 바꿀 수 있는지 — 매물을 올렸거나 맡고 있다 */
  canSwitch: boolean
  /** 관리자가 중개사무소를 확인했다 */
  officeVerified: boolean
  /** 국세청에서 사업자등록번호를 확인했다 */
  businessVerified: boolean
  /** 둘 다 확인된 중개사 — 광고를 보이지 않는다 */
  adFree: boolean
}

export const saveSeller = (kind: SellerKind) => apiSend<MeView>('/api/auth/me/seller', 'PUT', { kind }) as Promise<MeView>
export const saveGuided = () => apiSend<MeView>('/api/auth/me/guided', 'PUT') as Promise<MeView>
export const saveSellerChat = (ok: boolean) => apiSend<MeView>('/api/auth/me/seller-chat', 'PUT', { ok }) as Promise<MeView>

/** 쓰는 화면. 권한은 주지 않는다 — SELL·BROKER 는 판매자, 나머지(예전에 고르던 목적)는 모두 구매자 화면이다 */
export type Purpose = 'EXPLORE' | 'ASSET' | 'BUY' | 'SELL' | 'BROKER' | 'AUCTION'

export function savePurpose(purpose: Purpose | null): Promise<MeView> {
  return apiSend<MeView>('/api/auth/me/purpose', 'PUT', { purpose }) as Promise<MeView>
}

export interface Workplace {
  /** 회사·건물 이름 */
  name: string | null
  address: string | null
  lat: number
  lng: number
}

export interface TokenResponse {
  token: string
  me: MeView
}

export function signup(body: {
  loginId: string
  password: string
  email: string
  phone: string
  address: string
  /** 동의한 약관의 판 */
  termsVersion: string
}): Promise<TokenResponse> {
  return apiSend<TokenResponse>('/api/auth/signup', 'POST', body) as Promise<TokenResponse>
}

export function login(body: { loginId: string; password: string }): Promise<TokenResponse> {
  return apiSend<TokenResponse>('/api/auth/login', 'POST', body) as Promise<TokenResponse>
}

export function fetchMe(): Promise<MeView> {
  return apiGet<MeView>('/api/auth/me')
}

export function updateMe(body: {
  currentPassword: string
  email?: string | null
  phone?: string | null
  address?: string | null
}): Promise<MeView> {
  return apiSend<MeView>('/api/auth/me', 'PATCH', body) as Promise<MeView>
}

/** 지역 검색 기본값 저장. 빈 목록이면 지운다 (전국) */
export function saveDefaultRegions(regions: string[]): Promise<MeView> {
  return apiSend<MeView>('/api/auth/me/default-regions', 'PUT', { regions }) as Promise<MeView>
}

/**
 * 다니는 곳 저장. 장소 검색(/api/geo/search) 결과의 좌표를 그대로 보내면 된다.
 * 좌표 없이 주소만 보내면 서버가 주소로 좌표를 찾는다 (못 찾으면 400).
 */
export function saveWorkplace(body: {
  name?: string | null
  address?: string | null
  lat?: number | null
  lng?: number | null
}): Promise<MeView> {
  return apiSend<MeView>('/api/auth/me/workplace', 'PUT', body) as Promise<MeView>
}

export function clearWorkplace(): Promise<MeView> {
  return apiSend<MeView>('/api/auth/me/workplace', 'DELETE') as Promise<MeView>
}

export function createCredentials(body: { loginId: string; password: string }): Promise<TokenResponse> {
  return apiSend<TokenResponse>('/api/auth/me/credentials', 'POST', body) as Promise<TokenResponse>
}

export function deleteMe(currentPassword: string): Promise<null> {
  return apiSend<null>('/api/auth/me/delete', 'POST', { currentPassword }) as Promise<null>
}

/** 백엔드에 키가 설정된 소셜 로그인 */
export function fetchSocialProviders(): Promise<SocialProvider[]> {
  return apiGet<SocialProvider[]>('/api/auth/providers')
}

/** 소셜 로그인 시작 주소 — 브라우저가 백엔드로 이동한다 */
export function socialLoginUrl(provider: SocialProvider, linkCode?: string): string {
  const query = linkCode ? `?link=${encodeURIComponent(linkCode)}` : ''
  return `${BACKEND_ORIGIN}/oauth2/authorization/${provider}${query}`
}

/** 로그인한 계정에 소셜 계정 연결 — 일회용 코드를 받아 소셜 로그인 화면으로 이동한다 */
export async function startSocialLink(provider: SocialProvider): Promise<void> {
  const res = (await apiSend<{ linkCode: string }>('/api/auth/social/link-start', 'POST')) as { linkCode: string }
  window.location.href = socialLoginUrl(provider, res.linkCode)
}

/** 소셜 첫 로그인에서 같은 이메일 회원이 있어 미뤄 둔 소셜 계정을, 지금 로그인한 계정에 연결 */
export function linkPendingSocial(code: string): Promise<MeView> {
  return apiSend<MeView>('/api/auth/social/link-pending', 'POST', { code }) as Promise<MeView>
}

/** 미뤄 둔 소셜 계정으로 그냥 새로 가입 (같은 이메일 계정이 내 것이 아닐 때) */
export function signupPendingSocial(code: string): Promise<TokenResponse> {
  return apiSend<TokenResponse>('/api/auth/social-pending/signup', 'POST', { code }) as Promise<TokenResponse>
}

export function unlinkSocial(provider: string): Promise<MeView> {
  return apiSend<MeView>(`/api/auth/social/${provider}`, 'DELETE') as Promise<MeView>
}

// ───────────────────────── 아파트 단지 · 실거래 ─────────────────────────

export interface Sigungu {
  code: string
  sido: string
  name: string
  lat: number
  lng: number
}

export interface ComplexStats {
  /** 최근 6개월 실거래 중앙값(만원) */
  price: number
  area: number
  pricePerM2: number
  tradeCount12m: number
  growthPct: number | null
  lastDealDate: string
  lastDealPrice: number
  /** 최근 한 달 ㎡당가 ÷ 그 앞 한 달 - 1 (%) — 어느 한쪽에 거래가 없으면 null */
  growth1mPct?: number | null
}

export interface ComplexSummary {
  id: string
  aptNm: string
  lawdCd: string
  sggName: string
  umdNm: string
  jibun: string | null
  buildYear: number | null
  lat: number | null
  lng: number | null
  approximateLocation: boolean
  stats: ComplexStats
}

export interface ComplexDetail {
  complex: ComplexSummary
  areas: number[]
  monthly: { month: string; medianPrice: number; medianPricePerM2: number; count: number }[]
  trades: {
    dealDate: string
    area: number
    floor: number | null
    price: number
    cancelled: boolean
    dealingType: string | null
  }[]
  rentStatus: { available: boolean; message: string | null }
  rents: {
    dealDate: string
    area: number
    floor: number | null
    deposit: number
    monthlyRent: number
    contractType: string | null
  }[]
  sourceNote: string
}

export interface Place {
  name: string
  address: string
  lat: number
  lng: number
}

export function fetchRegions(): Promise<Sigungu[]> {
  return apiGet<Sigungu[]>('/api/regions')
}

export function fetchComplexes(lawdCd: string, signal?: AbortSignal): Promise<ComplexSummary[]> {
  return apiGet<ComplexSummary[]>(`/api/regions/${lawdCd}/complexes`, { signal })
}

/** 고른 단지들의 시세 요약 — 관심·내 집 목록 (200개까지). 모르거나 거래가 없는 단지는 빠져서 온다 */
export function fetchPickedComplexes(ids: readonly string[], signal?: AbortSignal): Promise<ComplexSummary[]> {
  return apiGet<ComplexSummary[]>(`/api/complexes/picked?ids=${encodeURIComponent(ids.join(','))}`, { signal })
}

/** 네이버 뉴스 검색에서 받은 기사 하나 — title 에는 <b> 와 &quot; 같은 HTML 이 들어 있다 (utils/regionNews 의 newsText 로 푼다) */
export interface NewsArticle {
  title: string
  description: string
  link: string
  originalLink: string
  publishedAt: string | null
}

export interface RegionNewsResponse {
  /** 서버에 뉴스 검색 키가 있는지 — 없으면 items 는 비고 searchUrl 로 보낸다 */
  configured: boolean
  query: string
  searchUrl: string
  items: NewsArticle[]
}

/** 시군구(구가 나뉜 시는 시)의 부동산 뉴스 — 새것부터 */
export function fetchRegionNews(lawdCd: string, signal?: AbortSignal): Promise<RegionNewsResponse> {
  return apiGet<RegionNewsResponse>(`/api/news?lawdCd=${lawdCd}`, { signal })
}

/** 전국 단지 좌표 — 시군구코드별 [경도, 위도]. 실거래를 받아 둔 시군구만 있다 (전국 히트맵용) */
export function fetchComplexPoints(signal?: AbortSignal): Promise<{ byRegion: Record<string, [number, number][]> }> {
  return apiGet<{ byRegion: Record<string, [number, number][]> }>('/api/complexes/points', { signal })
}

/**
 * 단지 자리의 대지(필지 경계, 브이월드 연속지적도) — 지도를 가까이 확대했을 때 단지를 대지 모양으로 칠한다.
 * 처음 묻는 단지는 한 번에 25개까지만 받아 오므로, 응답에 없는 단지는 다시 묻는다. configured=false 면 키가 없다
 */
export function fetchComplexParcels(
  ids: string[],
  signal?: AbortSignal,
): Promise<{ configured: boolean; parcels: { id: string; geometry: GeoJSON.Geometry | null }[] }> {
  return apiGet(`/api/complexes/parcels?ids=${ids.join(',')}`, { signal })
}

/**
 * 단지 건물 정보 (건축물대장 총괄표제부·표제부) — 아파트 시세 단지 창의 '단지 정보' 칸.
 * available=false 면 message 에 까닭. 숫자는 대장에 없으면 null. approvedOn 은 사용승인 'yyyy-MM'
 */
export interface ComplexBuilding {
  available: boolean
  message: string | null
  households: number | null
  dongCount: number | null
  topFloor: number | null
  approvedOn: string | null
  floorAreaRatio: number | null
  coverageRatio: number | null
  parking: number | null
  parkingPerHousehold: number | null
  source: string | null
}

/** 단지 둘레 도로의 지금 소통 상태 — 널널·중간·막힘. 서버에서 꺼 두었거나(기본) 못 받으면 빈 목록 */
export interface RoadTraffic {
  observedAt: string | null
  roads: { level: 'FREE' | 'SLOW' | 'JAM'; path: [number, number][] }[]
}

export function fetchRoadTraffic(id: string, signal?: AbortSignal): Promise<RoadTraffic> {
  return apiGet<RoadTraffic>(`/api/complexes/${id}/traffic`, { signal })
}

/** 단지의 동 하나 — 이름('101동'), 글자를 놓을 자리(건물 안쪽 점), 지상층수(모르면 0) */
export interface ComplexDong {
  name: string
  lat: number
  lng: number
  floors: number
}

/** 단지의 동 번호와 자리 (브이월드 건물통합정보). 없거나 아직 못 받았으면 빈 목록 */
export function fetchComplexDongs(id: string, signal?: AbortSignal): Promise<ComplexDong[]> {
  return apiGet<ComplexDong[]>(`/api/complexes/${id}/dongs`, { signal })
}

/** 한 곳의 주소 — 도로명주소·우편번호는 없으면 null (임야·농지, 못 찾은 곳) */
export interface PlaceAddress {
  road: string | null
  jibun: string | null
  zoneNo: string | null
}
/** ADDRESS 는 id 자리에 주소 글자를 그대로 — 번호 없이 주소만 있는 공고·매물 */
export type PlaceKind = 'COMPLEX' | 'AUCTION' | 'ADDRESS'

/** 단지·공매 물건·공고 주소의 도로명주소와 우편번호 */
export function fetchPlaceAddress(kind: PlaceKind, id: string, signal?: AbortSignal): Promise<PlaceAddress> {
  if (kind === 'ADDRESS') return apiGet<PlaceAddress>(`/api/geo/road?q=${encodeURIComponent(id)}`, { signal })
  return apiGet<PlaceAddress>(`/api/${kind === 'COMPLEX' ? 'complexes' : 'auction-items'}/${id}/address`, { signal })
}

export function fetchComplexBuilding(id: string, signal?: AbortSignal): Promise<ComplexBuilding> {
  return apiGet<ComplexBuilding>(`/api/complexes/${id}/building`, { signal })
}

/** 한 달 관리비(원) — 평균·겨울(12~2월)·여름(6~8월). 그 계절 자료가 없으면 null */
export interface FeeAmounts {
  avg: number | null
  winter: number | null
  summer: number | null
}

/** 단지 관리비 (K-apt) — perHousehold 는 세대당, perM2 는 전용 1㎡ 당(평형별 추정에 곱한다). from·to 는 'yyyy-MM' */
export interface ComplexFee {
  available: boolean
  message: string | null
  perHousehold: FeeAmounts | null
  perM2: FeeAmounts | null
  from: string | null
  to: string | null
  source: string | null
}

export function fetchComplexFee(id: string, signal?: AbortSignal): Promise<ComplexFee> {
  return apiGet<ComplexFee>(`/api/complexes/${id}/fee`, { signal })
}

/** 분양 당시의 주택형 하나 — area 는 전용㎡, price 는 최고 분양가(만원), rate 는 1순위 경쟁률 */
export interface PresaleType {
  type: string
  area: number
  supplyArea: number | null
  general: number | null
  special: number | null
  price: number | null
  applicants: number | null
  rate: number | null
  scoreMin: number | null
  scoreMax: number | null
}

/** 단지의 분양 당시 정보 (청약홈 2020-02 부터) — 못 이으면 available=false */
export interface ComplexPresale {
  available: boolean
  name: string | null
  announced: string | null
  moveIn: string | null
  households: number | null
  kind: string | null
  url: string | null
  types: PresaleType[]
}

export function fetchComplexPresale(id: string, signal?: AbortSignal): Promise<ComplexPresale> {
  return apiGet<ComplexPresale>(`/api/complexes/${id}/presale`, { signal })
}

/** 분양 공고 하나 — 단지의 분양 당시 정보와 같은 꼴 */
export function fetchPresaleNotice(no: string, signal?: AbortSignal): Promise<ComplexPresale> {
  return apiGet<ComplexPresale>(`/api/presale-notices/${encodeURIComponent(no)}`, { signal })
}

export function fetchComplex(id: string, signal?: AbortSignal): Promise<ComplexDetail> {
  return apiGet<ComplexDetail>(`/api/complexes/${id}`, { signal })
}

/** 주소(없으면 이름)로 좌표 찾기 — 임대·분양 공고처럼 주소만 있는 화면의 위치 지도용. approximate 면 이름으로 어림한 위치 */
export interface Located {
  lat: number
  lng: number
  approximate: boolean
}

export function locateAddress(address: string | null, name: string | null, signal?: AbortSignal): Promise<Located> {
  const params = new URLSearchParams()
  if (address) params.set('q', address)
  if (name) params.set('name', name)
  return apiGet<Located>(`/api/geo/address?${params}`, { signal })
}

export function searchPlaces(q: string, signal?: AbortSignal): Promise<Place[]> {
  return apiGet<Place[]>(`/api/geo/search?q=${encodeURIComponent(q)}`, { signal })
}

// ───────────────────────── 분양 ─────────────────────────

export interface Presale {
  houseManageNo: string | null
  pblancNo: string | null
  houseName: string | null
  address: string | null
  area: string | null
  houseType: string | null
  /** 주택상세구분 — 민영(민간 분양) · 국민(공공 분양) */
  supplyKind: string | null
  totalHouseholds: number | null
  announceDate: string | null
  receiptStart: string | null
  receiptEnd: string | null
  winnerDate: string | null
  moveInMonth: string | null
  builder: string | null
  homepage: string | null
  pblancUrl: string | null
  /** 어느 API 에서 왔는지 — 청약홈 APT · 무순위·잔여(REMNDR) · 임의공급(OPT) · 오피스텔·도시형(URBTY), LH 분양주택(LH) */
  category: PresaleCategory
  /** 주택형들의 최고 분양가(만원)·전용면적(㎡) 범위 — 모르면(LH) null */
  range: { priceMin: number | null; priceMax: number | null; areaMin: number | null; areaMax: number | null } | null
}

export type PresaleCategory = 'APT' | 'REMNDR' | 'OPT' | 'URBTY' | 'LH'

export interface PresaleModel {
  houseType: string | null
  supplyArea: string | null
  households: number | null
  specialHouseholds: number | null
  topAmount: number | null
}

export interface PresalePage {
  page: number
  perPage: number
  totalCount: number
  items: Presale[]
}

/** 청약홈 분양 공고 — area 를 비우면 전국. perPage 는 한 번에 받을 공고 수 (서버 상한 500) */
export function fetchPresales(area: string, signal?: AbortSignal, perPage?: number): Promise<PresalePage> {
  const params = new URLSearchParams()
  if (area) params.set('area', area)
  if (perPage) params.set('perPage', String(perPage))
  const query = params.size > 0 ? `?${params}` : ''
  return apiGet<PresalePage>(`/api/presales${query}`, { signal })
}

/** LH 임대주택 모집공고 하나 */
export interface RentalNotice {
  name: string
  /** 공고세부유형 (행복주택·국민임대·영구임대·매입임대 …) */
  type: string | null
  /** 지역명 (서울특별시·경기도·전국 …) */
  region: string | null
  /** 공고상태 (공고중·접수중·접수마감·정정공고중 …) */
  status: string | null
  /** 공고게시일 yyyy-MM-dd */
  postedDate: string | null
  /** 마감일 yyyy-MM-dd */
  closeDate: string | null
  /** 공급기관(LH 청약플러스 등) 공고 상세 */
  url: string | null
  /** 공급기관 (LH · 경상북도개발공사 …) */
  supplier: string | null
  /** 청약 접수 기간 yyyy-MM-dd (마이홈 공고만) */
  receiptStart: string | null
  receiptEnd: string | null
  /** 당첨자 발표일 yyyy-MM-dd */
  winnerDate: string | null
  /** 단지 주소 (여럿이면 "… 외 N곳") */
  address: string | null
  /** 공급 호수 합계 */
  households: number | null
  /** 임대보증금 · 월 임대료 최저 (원) */
  deposit: number | null
  monthlyRent: number | null
  /** 상세 화면 주소용 id (/rental/:id) */
  id: string
  /** 문의처 */
  contact: string | null
  /** 마이홈포털 공고 상세 */
  myhomeUrl: string | null
  /** 단지별 공급 내역 (마이홈 공고만) */
  complexes: RentalComplex[]
}

/** 임대 공고 안의 단지 하나 — 금액은 원 */
export interface RentalComplex {
  name: string | null
  address: string | null
  houseType: string | null
  households: number | null
  heating: string | null
  deposit: number | null
  monthlyRent: number | null
  /** 보증금을 나눠 내는 계약금 · 중도금 · 잔금 */
  contractPay: number | null
  middlePay: number | null
  balance: number | null
}

export interface RentalNoticePage {
  total: number
  items: RentalNotice[]
}

/** 공공 임대주택 모집공고 (마이홈포털, 안 되면 LH 최근 석 달) — 지역·상태·검색어로 거른다 */
export function fetchRentalNotices(
  filter: { area?: string; status?: string; q?: string },
  signal?: AbortSignal,
): Promise<RentalNoticePage> {
  const params = new URLSearchParams()
  for (const [k, v] of Object.entries(filter)) if (v) params.set(k, v)
  const query = params.size > 0 ? `?${params}` : ''
  return apiGet<RentalNoticePage>(`/api/rental-notices${query}`, { signal })
}

/** 임대·분양 공고의 지도 점 — id 는 목록의 공고 id (임대 MH… · 분양 주택관리번호). 임대는 단지마다 하나 */
export interface NoticePoint {
  id: string
  label: string | null
  lat: number
  lng: number
  /** 읍면동 가운데로 어림한 자리 */
  approx: boolean
}

/** 임대 공고 좌표 (목록 지도의 히트맵·점). 처음 보는 주소는 서버가 찾느라 조금 걸린다 */
export function fetchRentalPoints(signal?: AbortSignal): Promise<NoticePoint[]> {
  return apiGet<NoticePoint[]>('/api/rental-notices/points', { signal })
}

/** 분양 공고 좌표 (목록 지도의 히트맵·점) */
export function fetchPresalePoints(signal?: AbortSignal): Promise<NoticePoint[]> {
  return apiGet<NoticePoint[]>('/api/presales/points', { signal })
}

/** 임대 공고 하나 (상세 화면) */
export function fetchRentalNotice(id: string, signal?: AbortSignal): Promise<RentalNotice> {
  return apiGet<RentalNotice>(`/api/rental-notices/${encodeURIComponent(id)}`, { signal })
}

/** 공고 첨부파일 — kind 는 LH 구분 (공고문(PDF) · 공고문(hwp) · 카탈로그 · 기타 첨부파일 …) */
export interface NoticeFile {
  kind: string | null
  name: string | null
  url: string
}

/** 공고 원문의 단지 정보 — 전용면적은 ㎡ ("21.83~36.7"), 입주 예정은 yyyy.MM */
export interface NoticeComplex {
  name: string | null
  address: string | null
  totalHouseholds: number | null
  exclusiveArea: string | null
  heating: string | null
  moveIn: string | null
}

/** 임대 공고 원문 상세 (LH 공고만 — 아니면 빈 값) */
export interface RentalNoticeDetail {
  /** 공고문 PDF (없으면 hwp) */
  noticeFile: NoticeFile | null
  files: NoticeFile[]
  complexes: NoticeComplex[]
  /** 현장 접수·계약 안내 */
  office: { address: string | null; detail: string | null; phone: string | null; guide: string | null } | null
  /** 기타 안내 (줄바꿈 그대로) */
  notes: string | null
  /** 단지 이미지 — 평면도·조감도·배치도 … (그림은 {@link lhImageUrl}) */
  images: NoticeImage[]
  /** 주택형별 평면도 (LH 공고 화면에서) — 없으면 빈 목록 */
  floorPlans: FloorPlan[]
}

/** 주택형 하나의 평면도 — type 은 16형(대학생) · 29형(주거급여) …, perspectiveFileId 는 투시도 (없으면 null) */
export interface FloorPlan {
  complex: string | null
  type: string
  planFileId: string
  perspectiveFileId: string | null
}

/** LH 단지 이미지 하나 — kind 는 LH 구분 (평면도 · 호실사진 · 지역조감도 · 단지조감도 · 단지배치도 · 동호배치도 · 위치도 …) */
export interface NoticeImage {
  complex: string | null
  kind: string | null
  name: string | null
  fileId: string
}

/** LH 단지 이미지 그림 주소 — 백엔드가 LH 의 실제 그림으로 넘겨 준다 (img src 로 바로) */
export function lhImageUrl(fileId: string): string {
  return `${BASE_URL}/api/rental-notices/lh-image/${encodeURIComponent(fileId)}`
}

export function fetchRentalNoticeDetail(id: string, signal?: AbortSignal): Promise<RentalNoticeDetail> {
  return apiGet<RentalNoticeDetail>(`/api/rental-notices/${encodeURIComponent(id)}/detail`, { signal })
}

/** 분양 공고 하나 (상세 화면) */
export function fetchPresale(houseManageNo: string, pblancNo: string | null, signal?: AbortSignal): Promise<Presale> {
  const query = pblancNo ? `?pblancNo=${encodeURIComponent(pblancNo)}` : ''
  return apiGet<Presale>(`/api/presales/${encodeURIComponent(houseManageNo)}${query}`, { signal })
}

/** 분양 공고 원문 상세 — LH 공고만 (단지 주소·세대수·첨부파일·이미지). 청약홈 공고는 빈 값 */
export function fetchPresaleDetail(houseManageNo: string, pblancNo: string | null, signal?: AbortSignal): Promise<RentalNoticeDetail> {
  const query = pblancNo ? `?pblancNo=${encodeURIComponent(pblancNo)}` : ''
  return apiGet<RentalNoticeDetail>(`/api/presales/${encodeURIComponent(houseManageNo)}/detail${query}`, { signal })
}

/** 주택형별 공급 세대·분양가 — 종류마다 API 가 달라 category 를 같이 보낸다 (LH 는 없어 빈 목록) */
export function fetchPresaleModels(houseManageNo: string, category: PresaleCategory = 'APT'): Promise<PresaleModel[]> {
  return apiGet<PresaleModel[]>(`/api/presales/${encodeURIComponent(houseManageNo)}/models?category=${category}`)
}

// ───────────────────────── JEV 검색 ─────────────────────────

export type JevFactor = 'COMMUTE' | 'PRICE' | 'NEWNESS' | 'SIZE' | 'LIQUIDITY' | 'GROWTH'
export type JevPurpose = 'INVEST' | 'LIVE'
export type JevMode = 'CAR' | 'TRANSIT'

export interface JevRequest {
  workplace: { name: string; lat: number; lng: number }
  mode: JevMode
  maxMinutes: number
  purpose: JevPurpose
  budgetMin: number | null
  budgetMax: number | null
  areaMin: number | null
  areaMax: number | null
  priorities: JevFactor[]
  limit?: number
}

export interface LlmInfo {
  used: boolean
  provider: string | null
  model: string | null
  note: string | null
}

export interface JevResult {
  rank: number
  score: number
  factors: Record<JevFactor, number>
  reason: string
  commuteMinutes: number
  complex: ComplexSummary
}

export interface JevResponse {
  results: JevResult[]
  weights: Partial<Record<JevFactor, number>>
  funnel: { regions: string[]; complexes: number; withinBudget: number; commuteChecked: number; matched: number }
  llm: LlmInfo
  dataNote: string
}

export function jevSearch(body: JevRequest): Promise<JevResponse> {
  return apiSend<JevResponse>('/api/jev/search', 'POST', body) as Promise<JevResponse>
}

export interface JevStatus {
  status: string
  message?: string
  llm?: {
    provider: string
    model: string | null
    configured: boolean
    note: string
    /** 오늘 LLM 호출 수와 상한. blockedUntil 이 있으면 무료 한도 소진으로 막힌 상태 */
    usage?: { date: string; used: number; dailyLimit: number; blockedUntil: string | null }
  }
}

export function fetchJevStatus(): Promise<JevStatus> {
  return apiGet<JevStatus>('/api/jev/status')
}

// ───────────────────────── 공매(온비드) 물건 ─────────────────────────

export interface OnbidItem {
  onbidCltrno: number
  cltrMngNo: string | null
  pbctCdtnNo: string | null
  cltrNm: string | null
  prptDivNm: string | null
  dspsMthodNm: string | null
  usgMclsId: string | null
  usgMclsNm: string | null
  usgSclsNm: string | null
  sdNm: string | null
  sggNm: string | null
  emdNm: string | null
  ltnoPnu: string | null
  /** 원 */
  apslEvlAmt: number | null
  /** 원 */
  lowstBidPrc: number | null
  lowstRatio: number | null
  usbdNft: number | null
  pbctStatNm: string | null
  bidBgngDt: string | null
  bidEndDt: string | null
  firstSeenAt: string
  lastSeenAt: string
  /** 법정동코드 10자리 (앞 5자리 = 시군구) */
  bjdCd: string | null
  /** PNU 로 만든 지번 주소 */
  address: string | null
  lat: number | null
  lng: number | null
  /** OK 지번 · APPROX 읍면동 중심 · FAILED · PENDING 아직 */
  geoStatus: 'PENDING' | 'OK' | 'APPROX' | 'FAILED' | null
  /** 처분기관 — 한국자산관리공사·신탁회사 등 (법원경매의 "법원") */
  orgNm: string | null
  /** 온비드 대표 사진 */
  thumbnailUrl: string | null
  /** 건물 사용승인일 yyyyMMdd (연식). 토지거나 건축물대장을 아직 못 봤으면 null */
  useAprDay: string | null
  /** 토지·건물 면적 ㎡ (온비드). 집합건물이면 그 호실 면적 */
  landSqms: number | null
  bldSqms: number | null
  /** 입찰 전에 확인할 것 — 대항력 있는 임차인·선순위 임차권·지분 등. 없으면 빈 배열 */
  cautions: OnbidCaution[]
  /** 물건상세(압류재산의 임대차·등기·점유)를 봤는지. false 면 cautions 는 물건명·지분만 본 것 */
  cautionChecked: boolean
}

export type OnbidSort = 'endAsc' | 'endDesc' | 'ratioAsc' | 'priceAsc' | 'priceDesc' | 'usbdDesc' | 'newest'

/** GET /api/auction-items 조건. 쉼표로 여러 값을 줄 수 있는 것: sdNm · sggNm · emdNm · areas · usgMclsId · usgSclsNm · prptDivCd · orgNm */
export interface OnbidSearch {
  sdNm?: string
  sggNm?: string
  emdNm?: string
  /** 지역 경로 여러 곳 (OR) — "시도", "시도>시군구", "시도>시군구>읍면동" 을 쉼표로 */
  areas?: string
  /** 용도 소분류 이름 (아파트, 다세대주택 …) */
  usgSclsNm?: string
  /** 0001 입찰준비중 · 0002 입찰진행중 */
  pbctStatCd?: string
  /** 처분기관 */
  orgNm?: string
  usgMclsId?: string
  /** 재산유형 (/api/codes/prpt-div) */
  prptDivCd?: string
  /** 0001 매각 · 0002 임대 */
  dspsMthodCd?: string
  q?: string
  /** 최저입찰가(원) */
  minPrice?: number
  maxPrice?: number
  /** 감정가 대비 최저가율(%) */
  minRatio?: number
  maxRatio?: number
  minUsbdNft?: number
  maxUsbdNft?: number
  /** 입찰 마감일 yyyy-MM-dd (그날 포함) */
  endFrom?: string
  endTo?: string
  onlyOpen?: boolean
  /** 주의(확인 필요 — 지분·명도 책임 등) 물건 빼기 */
  excludeCaution?: boolean
  /** 경고(인수 위험 — 대항력 있는 임차인·선순위 임차권 등) 물건 빼기 */
  excludeWarning?: boolean
  /** 건물 연식(년) 범위 — 하나라도 주면 연식을 아는 건물만 나온다 */
  minAge?: number
  maxAge?: number
  sort?: OnbidSort
  page?: number
  size?: number
}

export interface OnbidCaution {
  code: string
  message: string
  /** WARNING 경고(인수·추가 부담 위험) · CAUTION 주의(확인 필요) */
  level: 'WARNING' | 'CAUTION'
}

export interface OnbidPage {
  items: OnbidItem[]
  total: number
  page: number
  size: number
  totalPages: number
  hasNext: boolean
  /** 실제로 적용한 정렬 */
  sort: OnbidSort
  collectorConfigured: boolean
}

export function fetchOnbidItems(search: OnbidSearch, signal?: AbortSignal): Promise<OnbidPage> {
  const params = new URLSearchParams()
  for (const [k, v] of Object.entries(search)) {
    if (v !== undefined && v !== null && v !== '') params.set(k, String(v))
  }
  return apiGet<OnbidPage>(`/api/auction-items?${params}`, { signal })
}

/** 상세 — 목록 항목에 화면용 값을 더한 것 */
export interface OnbidItemDetail extends OnbidItem {
  /** 지번 주소, 없으면 물건명 앞의 주소, 그것도 없으면 읍면동까지 */
  displayAddress: string | null
  /** 건축물대장을 봤는지. true 인데 useAprDay 가 null 이면 대장에 사용승인일이 없는 것 */
  buildingChecked: boolean
  /** 물건상세(임대차·점유)를 본 시각 */
  cautionCheckedAt: string | null
}

export function fetchOnbidItem(id: string | number, signal?: AbortSignal): Promise<OnbidItemDetail> {
  return apiGet<OnbidItemDetail>(`/api/auction-items/${id}`, { signal })
}

/** 회차 한 줄 — 유찰될 때마다 최저가가 내려간 기록 */
export interface OnbidRound {
  pbctCdtnNo: number
  pbancMngNo: string | null
  /** 공매 회차 (예: 035) */
  pbctNsq: string | null
  /** 차수 */
  pbctsn: string | null
  usbdNft: number | null
  bidBgngDt: string | null
  bidEndDt: string | null
  apslEvlAmt: number | null
  lowstBidPrc: number | null
  lowstRatio: number | null
  feeRate: number | null
  pbctStatNm: string | null
}

/** 회차의 입찰 결과 */
export interface OnbidBidResult {
  pbctCdtnNo: number
  pbancMngNo: string | null
  pbctNsq: string | null
  /** 개찰 일시 yyyyMMddHHmm */
  opbdDt: string | null
  pbctStatNm: string | null
  sold: boolean
  apslEvlAmt: number | null
  lowstBidPrc: number | null
  /** 낙찰가 (원) */
  scfbAmt: number | null
  /** 감정가 대비 낙찰가율 % */
  apslScfbRatio: number | null
  lowstScfbRatio: number | null
  /** 유효 입찰자 수 */
  vldBddrNope: number | null
  /** 유찰·취소 사유 */
  rtrcnRsn: string | null
}

export function fetchOnbidRounds(id: string | number, signal?: AbortSignal): Promise<OnbidRound[]> {
  return apiGet<OnbidRound[]>(`/api/auction-items/${id}/rounds`, { signal })
}

export function fetchOnbidBidResults(id: string | number, signal?: AbortSignal): Promise<OnbidBidResult[]> {
  return apiGet<OnbidBidResult[]>(`/api/auction-items/${id}/bid-results`, { signal })
}

export function fetchOnbidRegions(): Promise<Record<string, string[]>> {
  return apiGet<Record<string, string[]>>('/api/auction-items/regions')
}

export function fetchOnbidEmds(sdNm: string, sggNm: string): Promise<string[]> {
  const params = new URLSearchParams({ sdNm, sggNm })
  return apiGet<string[]>(`/api/auction-items/regions/emd?${params}`)
}

export interface OnbidOrg {
  orgNm: string
  /** 입찰 중인 물건 수 */
  count: number
}

export function fetchOnbidOrgs(): Promise<OnbidOrg[]> {
  return apiGet<OnbidOrg[]>('/api/auction-items/orgs')
}

/** 목록 위 요약 */
export interface OnbidSummary {
  /** yyyyMMdd */
  today: string
  openCount: number
  closingToday: number
  orgsClosingToday: number
  newThisWeek: number
  /** 낙찰이 있었던 가장 최근 개찰일 yyyyMMdd */
  latestSoldDate: string | null
  soldOnLatest: number
  /** 감정가 대비 % */
  avgRatioOnLatest: number | null
  avgRatio30d: number | null
}

export function fetchOnbidSummary(): Promise<OnbidSummary> {
  return apiGet<OnbidSummary>('/api/auction-items/summary')
}

// ───────────────────────── JEV 등기 설명 ─────────────────────────

export interface RegistryExplanation {
  summary: string
  keyPoints: string[]
  checklist: string[]
  llm: LlmInfo
}

export function explainAnalysis(analysisId: string, refresh = false): Promise<RegistryExplanation> {
  const query = refresh ? '?refresh=true' : ''
  return apiSend<RegistryExplanation>(`/api/analyses/${analysisId}/explain${query}`, 'POST') as Promise<RegistryExplanation>
}

/** 분석 취소 — 다음 단계에 들어가기 전에 멈춘다 */
export function cancelAnalysis(analysisId: string): Promise<AnalysisView> {
  return apiSend<AnalysisView>(`/api/analyses/${analysisId}/cancel`, 'POST') as Promise<AnalysisView>
}

// ───────────────────────── 관심 단지·물건·공고 ─────────────────────────

export type FavoriteType = 'COMPLEX' | 'AUCTION' | 'RENTAL' | 'PRESALE' | 'LISTING'

export const FAVORITE_TYPES: FavoriteType[] = ['COMPLEX', 'LISTING', 'AUCTION', 'RENTAL', 'PRESALE']

/** 관심을 누를 때 함께 보내는 이름·주소·좌표 — 관심 탭이 한 지도·목록에 모아 그린다 */
export interface FavoriteSnapshot {
  title?: string | null
  subtitle?: string | null
  address?: string | null
  lat?: number | null
  lng?: number | null
  /** 마감·접수 끝 yyyy-MM-dd */
  dueDate?: string | null
}

export interface FavoriteView {
  targetType: FavoriteType
  targetId: string
  createdAt: string
  title: string | null
  subtitle: string | null
  address: string | null
  lat: number | null
  lng: number | null
  dueDate: string | null
}

export function fetchFavorites(): Promise<FavoriteView[]> {
  return apiGet<FavoriteView[]>('/api/favorites')
}

export function addFavorite(type: FavoriteType, targetId: string, snapshot?: FavoriteSnapshot): Promise<FavoriteView> {
  return apiSend<FavoriteView>(
    `/api/favorites/${type}/${encodeURIComponent(targetId)}`,
    'PUT',
    snapshot,
  ) as Promise<FavoriteView>
}

export function removeFavorite(type: FavoriteType, targetId: string): Promise<null> {
  return apiSend<null>(`/api/favorites/${type}/${encodeURIComponent(targetId)}`, 'DELETE') as Promise<null>
}

/** 분양 공고의 관심 id — 주택관리번호와 공고번호를 함께 둔다 */
export function presaleFavoriteId(houseManageNo: string, pblancNo: string | null): string {
  return pblancNo ? `${houseManageNo}:${pblancNo}` : houseManageNo
}

/** 관심 항목의 상세 화면 주소 */
export function favoriteHref(type: FavoriteType, targetId: string): string {
  switch (type) {
    case 'COMPLEX':
      return `/apt/${encodeURIComponent(targetId)}`
    case 'AUCTION':
      return `/auction/${encodeURIComponent(targetId)}`
    case 'LISTING':
      return `/listings/${encodeURIComponent(targetId)}`
    case 'RENTAL':
      return `/rental/${encodeURIComponent(targetId)}`
    case 'PRESALE': {
      const [house, pblanc] = targetId.split(':')
      return `/presale/${encodeURIComponent(house)}${pblanc ? `?pblancNo=${encodeURIComponent(pblanc)}` : ''}`
    }
  }
}

/** 브라우저에만 있던 관심 목록을 서버로 옮긴다 */
export function importFavorites(complexIds: string[], auctionIds: string[]): Promise<FavoriteView[]> {
  return apiSend<FavoriteView[]>('/api/favorites/import', 'POST', { complexIds, auctionIds }) as Promise<
    FavoriteView[]
  >
}

// ───────────────────────── 공매 시세 비교·낙찰가율 통계 ─────────────────────────

/** 시세 비교를 못 하는 사유 */
export type MarketReasonCode =
  | 'NOT_APPLICABLE'
  | 'NO_AREA'
  | 'NO_REGION'
  | 'INSUFFICIENT'
  | 'NOT_CONFIGURED'
  | 'NOT_REGISTERED'
  | 'QUOTA_EXCEEDED'
  | 'UPSTREAM_ERROR'

/** 비교에 쓴 실거래. 금액은 원 */
export interface MarketComparable {
  /** yyyy-MM-dd */
  dealDate: string
  name: string | null
  umdNm: string | null
  area: number
  floor: number | null
  price: number
}

/** 유사 면적 실거래가 대비 최저가·감정가. 금액은 모두 원 */
export interface MarketCompare {
  onbidCltrno: number
  available: boolean
  reasonCode: MarketReasonCode | null
  reason: string | null
  propertyType: 'APT' | 'OFFI' | 'RH' | null
  propertyTypeLabel: string | null
  lawdCd: string | null
  /** COMPLEX(같은 단지·건물) · DONG(같은 법정동) · SIGUNGU(같은 시군구) */
  scope: 'COMPLEX' | 'DONG' | 'SIGUNGU' | null
  scopeLabel: string | null
  targetArea: number | null
  areaMin: number | null
  areaMax: number | null
  periodMonths: number | null
  /** yyyy-MM-dd */
  periodFrom: string | null
  periodTo: string | null
  sampleCount: number
  /** 유사 면적 실거래가 중앙값 = 시세 */
  medianPrice: number | null
  medianPricePerM2: number | null
  lowestBidPrice: number | null
  appraisalPrice: number | null
  /** 최저입찰가 ÷ 시세 (%) */
  lowestToMarketPct: number | null
  /** 감정가 ÷ 시세 (%) */
  appraisalToMarketPct: number | null
  comparables: MarketComparable[]
  notes: string[]
  source: string | null
}

/** 시세 비교. 그 시군구를 처음 부르면 실거래가를 받아 오느라 몇 초 걸릴 수 있다 */
export function fetchMarketCompare(onbidCltrno: string | number, signal?: AbortSignal): Promise<MarketCompare> {
  return apiGet<MarketCompare>(`/api/auction-items/${encodeURIComponent(String(onbidCltrno))}/market`, { signal })
}

export type BidRateGroupBy = 'region' | 'usage'

export interface BidRateGroup {
  /** 시도·시군구 또는 용도 소분류 */
  key: string
  soldCount: number
  resultCount: number
  /** 낙찰률 (%) */
  sellRatePct: number | null
  /** 평균 낙찰가율 (감정가 대비 %) */
  avgRatePct: number | null
  medianRatePct: number | null
  /** 낙찰까지 평균 유찰 횟수 */
  avgFailedCount: number | null
}

export interface BidRateStats {
  groupBy: BidRateGroupBy
  sdNm: string | null
  months: number
  from: string
  to: string
  basis: string
  overall: BidRateGroup
  groups: BidRateGroup[]
}

export interface BidRateQuery {
  groupBy?: BidRateGroupBy
  /** 시도를 주면 그 시도의 시군구별 */
  sdNm?: string
  /** 개찰일 기준 최근 N개월 (기본 6) */
  months?: number
  limit?: number
}

/** 지역·용도별 낙찰가율 */
export function fetchBidRateStats(query: BidRateQuery = {}, signal?: AbortSignal): Promise<BidRateStats> {
  const params = new URLSearchParams()
  if (query.groupBy) params.set('groupBy', query.groupBy)
  if (query.sdNm) params.set('sdNm', query.sdNm)
  if (query.months) params.set('months', String(query.months))
  if (query.limit) params.set('limit', String(query.limit))
  const qs = params.toString()
  return apiGet<BidRateStats>(`/api/auction-items/stats/bid-rate${qs ? `?${qs}` : ''}`, { signal })
}

// ───────────────────────── 공매 지도 ─────────────────────────

/** 지도에 보이는 범위 — 남서(sw)·북동(ne) 꼭짓점 */
export interface OnbidBounds {
  swLat: number
  swLng: number
  neLat: number
  neLng: number
}

/** 지도 화면의 물건 한 줄 (GET /api/auction-items/map/places) */
export interface OnbidPlace {
  id: number
  name: string | null
  /** 용도 소분류 (아파트) */
  usage: string | null
  /** 용도 중분류 (주거용건물 · 토지 …) */
  kind: string | null
  sdNm: string | null
  sggNm: string | null
  emdNm: string | null
  /** 위치를 모르면 null */
  lat: number | null
  lng: number | null
  /** 읍면동 가운데로 어림한 위치 */
  approx: boolean
  /** 감정가 (원) */
  appraisal: number | null
  /** 최저입찰가 (원) — 비공개면 null */
  price: number | null
  /** 감정가 대비 % */
  ratio: number | null
  /** 유찰 횟수 */
  failed: number | null
  /** 입찰 마감 yyyyMMddHHmm */
  endAt: string | null
  warning: boolean
  caution: boolean
  /** 임대 물건 (사는 것이 아니라 빌리는 것) */
  rent: boolean
}

/** 조건에 맞는 물건 전부를 가볍게 — 지도 화면이 한 번 받아 건수·목록·핀을 모두 이것으로 그린다. 마감이 가까운 순 */
export function fetchOnbidPlaces(search: OnbidSearch, signal?: AbortSignal): Promise<{ items: OnbidPlace[]; truncated: boolean }> {
  const params = new URLSearchParams()
  for (const [k, v] of Object.entries({ ...search, page: undefined, size: undefined, sort: undefined })) {
    if (v !== undefined && v !== null && v !== '') params.set(k, String(v))
  }
  return apiGet(`/api/auction-items/map/places?${params}`, { signal })
}

/** 지도 마커 하나 (GET /api/auction-items/map) */
export interface OnbidMapMarker {
  onbidCltrno: number
  cltrNm: string | null
  lat: number
  lng: number
  /** OK 지번 주소로 찾음 · APPROX 읍면동 중심(대략적 위치) */
  geoStatus: 'OK' | 'APPROX'
  /** 감정가(원) */
  apslEvlAmt: number | null
  /** 최저입찰가(원) */
  lowstBidPrc: number | null
  /** 감정가 대비 최저가율(%) */
  lowstRatio: number | null
  usbdNft: number | null
  usgMclsNm: string | null
  usgSclsNm: string | null
  bidEndDt: string | null
  /** 주의 물건인지 */
  caution: boolean
  cautions: OnbidCaution[]
}

export interface OnbidMapResult {
  items: OnbidMapMarker[]
  /** 범위 안에서 조건에 맞는 (좌표 있는) 물건 수 */
  total: number
  limit: number
  /** total 이 limit 보다 많아 정렬 순으로 앞의 일부만 왔는지 — 확대하면 더 보인다 */
  truncated: boolean
  sort: OnbidSort
}

/** 시도별 물건 수 — 목록과 같은 조건이되 지역 조건은 서버가 뺀다. { "경기도": 120, ... } */
export function fetchOnbidSidoCounts(search: OnbidSearch, signal?: AbortSignal): Promise<Record<string, number>> {
  const params = new URLSearchParams()
  for (const [k, v] of Object.entries({ ...search, page: undefined, size: undefined, sort: undefined })) {
    if (v !== undefined && v !== null && v !== '') params.set(k, String(v))
  }
  return apiGet<Record<string, number>>(`/api/auction-items/map/sido-counts?${params}`, { signal })
}

/** 히트맵 좌표 — 목록과 같은 조건(지역 포함)의 물건 좌표 [경도, 위도] 전부 */
export function fetchOnbidPoints(
  search: OnbidSearch,
  signal?: AbortSignal,
): Promise<{ points: [number, number][]; truncated: boolean }> {
  const params = new URLSearchParams()
  for (const [k, v] of Object.entries({ ...search, page: undefined, size: undefined, sort: undefined })) {
    if (v !== undefined && v !== null && v !== '') params.set(k, String(v))
  }
  return apiGet(`/api/auction-items/map/points?${params}`, { signal })
}

/** 지도 범위 검색 — 목록과 같은 조건에 범위를 더한다 (page·size 는 쓰지 않는다) */
export function fetchOnbidMap(search: OnbidSearch, bounds: OnbidBounds, signal?: AbortSignal): Promise<OnbidMapResult> {
  const params = new URLSearchParams()
  for (const [k, v] of Object.entries({ ...search, page: undefined, size: undefined, ...bounds })) {
    if (v !== undefined && v !== null && v !== '') params.set(k, String(v))
  }
  return apiGet<OnbidMapResult>(`/api/auction-items/map?${params}`, { signal })
}

// ───────────────────────── 매물·공고 커뮤니티 ─────────────────────────

export interface CommunityImage {
  id: string
  /** 화면에 그대로 쓸 수 있는 주소 */
  url: string
}

export interface CommunityPost {
  id: string
  /** 답글이면 원글 id */
  parentId: string | null
  /** 지워진 원글이면 null */
  authorName: string | null
  /** 내가 쓴 글 (고치기·지우기 가능) */
  mine: boolean
  content: string | null
  createdAt: string
  /** 고친 때 (안 고쳤으면 null) */
  editedAt: string | null
  /** 답글이 있어 자리만 남은 지워진 원글 */
  deleted: boolean
  images: CommunityImage[]
  /** 원글의 답글 (오래된 순). 답글에는 다시 답글을 달 수 없다 */
  replies: CommunityPost[]
}

export interface CommunityPage {
  page: number
  totalPages: number
  total: number
  items: CommunityPost[]
}

export const COMMUNITY_MAX_IMAGES = 10
export const COMMUNITY_MAX_CONTENT = 1000

const withBase = (p: CommunityPost): CommunityPost => ({
  ...p,
  images: p.images.map((i) => ({ ...i, url: `${BASE_URL}${i.url}` })),
  replies: (p.replies ?? []).map(withBase),
})

export async function fetchCommunity(
  type: FavoriteType,
  targetId: string,
  page = 0,
  signal?: AbortSignal,
): Promise<CommunityPage> {
  const res = await apiGet<CommunityPage>(`/api/community/${type}/${encodeURIComponent(targetId)}?page=${page}`, { signal })
  return { ...res, items: res.items.map(withBase) }
}

/** 글 쓰기 — 사진은 multipart 로 함께 보낸다 */
export async function writeCommunityPost(
  type: FavoriteType,
  targetId: string,
  content: string,
  images: Blob[],
  parentId?: string,
): Promise<CommunityPost> {
  const form = new FormData()
  if (content.trim()) form.append('content', content)
  if (parentId) form.append('parentId', parentId)
  images.forEach((img, i) => form.append('images', img, img instanceof File ? img.name : `photo-${i + 1}.jpg`))
  const res = await fetch(`${BASE_URL}/api/community/${type}/${encodeURIComponent(targetId)}`, {
    method: 'POST',
    headers: authHeaders(),
    body: form,
  })
  if (!res.ok) throw await toError(res)
  return withBase((await res.json()) as CommunityPost)
}

export function deleteCommunityPost(postId: string): Promise<null> {
  return apiSend<null>(`/api/community/posts/${encodeURIComponent(postId)}`, 'DELETE') as Promise<null>
}

/** 내 글 고치기 — 글만 바뀐다 */
export async function editCommunityPost(postId: string, content: string): Promise<CommunityPost> {
  const res = (await apiSend<CommunityPost>(`/api/community/posts/${encodeURIComponent(postId)}`, 'PATCH', { content })) as CommunityPost
  return withBase(res)
}

// ───────────────────────── 인기 TOP 10 ─────────────────────────

/** 인기 기간 — 일간 · 주간 · 월간 */
export type PopularPeriod = 'day' | 'week' | 'month'

/** 인기 점수 — 기간 안의 상세 조회 1점 + 관심 담기 3점 */
export const POPULAR_BASIS = '조회 1점 · 관심 3점'

/** 점수 한 줄의 공통 — change 는 직전 순위 - 지금 순위 (오르면 +), 직전 TOP 10 에 없었으면 null (새로 듦) */
interface PopularScore {
  rank: number
  views: number
  favorites: number
  score: number
  change: number | null
}

/** 공매 인기 물건 */
export interface PopularAuctionItem extends PopularScore {
  onbidCltrno: number
  cltrNm: string
  address: string | null
  usgMclsNm: string | null
  thumbnailUrl: string | null
}

/** 기간 from·to (yyyy-MM-dd, 끝 포함, 오늘부터 거꾸로). prevTo 는 순위 변동을 견준 직전 기간의 끝 */
export interface PopularList<T> {
  period: PopularPeriod
  from: string | null
  to: string | null
  prevTo?: string | null
  items: T[]
}

/** 임대·분양 인기 공고 (title·subtitle 은 관심·조회 때 모습) */
export interface PopularNotice extends PopularScore {
  id: string
  title: string | null
  subtitle: string | null
}

/** 인기 단지 — 이름·가격은 화면이 받은 단지 목록에서 */
export interface PopularComplex extends PopularScore {
  complexId: string
}

export function fetchPopularAuctions(period: PopularPeriod, signal?: AbortSignal): Promise<PopularList<PopularAuctionItem>> {
  return apiGet(`/api/auction-items/popular?period=${period}`, { signal })
}

export function fetchPopularRentals(period: PopularPeriod, signal?: AbortSignal): Promise<PopularList<PopularNotice>> {
  return apiGet(`/api/rental-notices/popular?period=${period}`, { signal })
}

export function fetchPopularPresales(period: PopularPeriod, signal?: AbortSignal): Promise<PopularList<PopularNotice>> {
  return apiGet(`/api/presales/popular?period=${period}`, { signal })
}

export function fetchPopularComplexes(lawdCd: string, period: PopularPeriod, signal?: AbortSignal): Promise<PopularList<PopularComplex>> {
  return apiGet(`/api/regions/${encodeURIComponent(lawdCd)}/popular-complexes?period=${period}`, { signal })
}

/**
 * 상세 조회 1회 — 인기 점수의 조회 1점. 같은 날 같은 대상은 이 브라우저에서 한 번만 보낸다 (서버도 한 번만 센다).
 * 임대·분양은 우리 DB 에 이름이 없어 title·subtitle 을 함께 보낸다. 실패해도 화면에는 영향 없다
 */
export function recordView(type: FavoriteType, targetId: string, name?: { title?: string | null; subtitle?: string | null }) {
  const today = new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10)
  const key = 'hw-viewed'
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? 'null') as { day: string; ids: string[] } | null
    const ids = saved?.day === today ? saved.ids : []
    const id = `${type}:${targetId}`
    if (ids.includes(id)) return
    localStorage.setItem(key, JSON.stringify({ day: today, ids: [...ids, id].slice(-500) }))
  } catch {
    // 저장이 막혀 있으면 그냥 보낸다 (서버가 하루 한 번만 센다)
  }
  void apiSend(`/api/views/${type}/${encodeURIComponent(targetId)}`, 'POST', name ?? {}).catch(() => {})
}

/** 이 대상을 관심에 담은 회원 수 */
export function fetchFavoriteCount(type: FavoriteType, targetId: string): Promise<{ count: number }> {
  return apiGet(`/api/favorite-counts/${type}/${encodeURIComponent(targetId)}`)
}

// ───────────────────────── 길찾기 · 출퇴근 ─────────────────────────
// 좌표 배열은 모두 MapLibre·GeoJSON 순서 [경도, 위도] 다.

export type CommuteMode = 'CAR' | 'TRANSIT'

export type RouteLegType = 'WALK' | 'BUS' | 'SUBWAY' | 'TRAIN' | 'CAR'

export interface RouteLeg {
  type: RouteLegType
  minutes: number
  distanceM: number
  /** 노선 이름 ("수도권 2호선", "146, 341"). 도보·자차는 null */
  name: string | null
  /** 타는 정류장·역 */
  from: string | null
  /** 내리는 정류장·역 */
  to: string | null
  /** 지나는 정류장·역 수 */
  stops: number | null
  path: [number, number][]
  /** 실제 길이 아니라 두 점을 직선으로 이은 선 (도보 구간 등) — 점선으로 그린다 */
  straight: boolean
  /** 선 색 "#rrggbb" — 지하철은 노선 색, 버스는 버스 종류 색. 없으면 종류별 기본색 */
  color?: string | null
}

export interface Route {
  mode: CommuteMode
  minutes: number
  distanceM: number
  /** 대중교통은 요금, 자차는 통행료 (원) */
  fare: number | null
  /** 대중교통 환승 횟수. 자차는 null */
  transfers: number | null
  /** 전체 선 */
  path: [number, number][]
  /** [서, 남, 동, 북] — map.fitBounds 에 그대로 */
  bbox: [number, number, number, number] | null
  legs: RouteLeg[]
  /** 어느 API 로 찾았는지 ("카카오모빌리티 길찾기" 등) */
  source: string
}

/** 두 지점 사이 경로 (로그인 없이). 길이 없으면 404 */
export function fetchRoute(
  from: { lat: number; lng: number },
  to: { lat: number; lng: number },
  mode: CommuteMode = 'CAR',
  signal?: AbortSignal,
): Promise<Route> {
  const q = new URLSearchParams({
    fromLat: String(from.lat),
    fromLng: String(from.lng),
    toLat: String(to.lat),
    toLng: String(to.lng),
    mode,
  })
  return apiGet<Route>(`/api/route?${q}`, { signal })
}

/**
 * 이동 시간을 물어볼 매물.
 * 실거래 단지(COMPLEX)·공매 물건(AUCTION)은 id 만, 임대·분양 공고(RENTAL·PRESALE)는 화면이 가진 lat·lng 도 같이.
 * type 없이 lat·lng 만 주면 지도에서 찍은 아무 지점.
 */
export interface CommuteTarget {
  type?: FavoriteType | null
  id?: string | null
  lat?: number | null
  lng?: number | null
}

/** OK 외에는 minutes 가 null — 경로 없음 / 매물 좌표 모름 / 그런 매물 없음 */
export type CommuteStatus = 'OK' | 'NO_ROUTE' | 'NO_LOCATION' | 'NOT_FOUND'

export interface CommuteMinutesItem {
  type: FavoriteType | null
  id: string | null
  status: CommuteStatus
  /** 다니는 곳까지 걸리는 시간(분) */
  minutes: number | null
  /** 직선거리(km) */
  straightKm: number | null
}

export interface CommuteMinutesResponse {
  mode: CommuteMode
  workplace: Workplace
  /** 보낸 순서 그대로 */
  items: CommuteMinutesItem[]
}

/** 한 번에 물어볼 수 있는 매물 수 (백엔드 CommuteController.MAX_TARGETS) */
export const COMMUTE_MAX_TARGETS = 50

/**
 * 매물 여러 건 → 다니는 곳까지 시간(분). 로그인 필요, 다니는 곳을 안 정했으면 400.
 * 결과는 서버가 30일 캐시해서 같은 매물을 다시 물어도 길찾기 API 를 또 부르지 않는다.
 */
export function fetchCommuteMinutes(targets: CommuteTarget[], mode: CommuteMode = 'CAR'): Promise<CommuteMinutesResponse> {
  return apiSend<CommuteMinutesResponse>('/api/commute/minutes', 'POST', { mode, targets }) as Promise<CommuteMinutesResponse>
}
