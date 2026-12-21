import { apiGet, apiSend } from './client'

/**
 * 내 정보 — 회원정보에 더한, 임대·분양 자격 판단에 다시 쓰는 정보 (백엔드 member/info, /api/auth/me/info).
 * 구분 값은 백엔드 InfoCodes 와 짝. 모든 칸은 비울 수 있다 (null = 안 적음).
 */

export type Nationality = 'KOREAN' | 'FOREIGN'
export type MaritalStatus = 'SINGLE' | 'MARRIED' | 'ENGAGED' | 'DIVORCED' | 'BEREAVED'
export type Relation = 'SPOUSE' | 'FATHER' | 'MOTHER' | 'SPOUSE_FATHER' | 'SPOUSE_MOTHER' | 'GRANDPARENT' | 'CHILD' | 'CHILD_SPOUSE' | 'GRANDCHILD' | 'SIBLING' | 'OTHER'
export type ChildKind = 'BIOLOGICAL' | 'ADOPTED' | 'UNBORN'
export type SchoolType = 'HIGH_SCHOOL' | 'JUNIOR_COLLEGE' | 'UNIVERSITY' | 'GRADUATE_SCHOOL' | 'OTHER'
export type SchoolStatus = 'ENROLLED' | 'ON_LEAVE' | 'ADMITTED' | 'RETURNING' | 'GRADUATED' | 'DROPPED_OUT'
export type WorkKind = 'EMPLOYEE' | 'SELF_EMPLOYED' | 'DAILY_WORKER' | 'ARTIST' | 'OTHER'
export type IncomeKind = 'EARNED' | 'DAILY_WAGE' | 'BUSINESS' | 'FARMING' | 'FORESTRY' | 'FISHERY' | 'RENTAL' | 'INTEREST' | 'PENSION' | 'PUBLIC_TRANSFER' | 'OTHER'
export type AssetKind = 'REAL_ESTATE' | 'LAND' | 'BUILDING' | 'DEPOSIT' | 'STOCK_FUND' | 'BOND' | 'INSURANCE_REFUND' | 'PENSION_SAVINGS' | 'LEASE_DEPOSIT' | 'MEMBERSHIP' | 'OTHER'
export type DebtKind = 'FINANCIAL' | 'PUBLIC' | 'MUTUAL_AID' | 'OTHER'
export type VehicleKind = 'PASSENGER' | 'VAN' | 'TRUCK' | 'OTHER'
export type HoldingKind = 'HOUSE' | 'PRESALE_RIGHT' | 'MOVE_IN_RIGHT'
export type HouseType = 'APARTMENT' | 'DETACHED' | 'MULTI_UNIT' | 'ROW_HOUSE' | 'OFFICETEL' | 'OTHER'
export type PublicRentalHistory = 'NONE' | 'CURRENT' | 'PAST' | 'WAITING'

export const LABELS = {
  nationality: { KOREAN: '대한민국', FOREIGN: '외국 국적' } as Record<Nationality, string>,
  marital: { SINGLE: '미혼', MARRIED: '혼인 중', ENGAGED: '예비 신혼부부', DIVORCED: '이혼', BEREAVED: '사별' } as Record<MaritalStatus, string>,
  relation: {
    SPOUSE: '배우자',
    FATHER: '부',
    MOTHER: '모',
    SPOUSE_FATHER: '배우자의 부',
    SPOUSE_MOTHER: '배우자의 모',
    GRANDPARENT: '조부모',
    CHILD: '자녀',
    CHILD_SPOUSE: '자녀의 배우자',
    GRANDCHILD: '손자녀',
    SIBLING: '형제자매',
    OTHER: '그 밖',
  } as Record<Relation, string>,
  childKind: { BIOLOGICAL: '친자녀', ADOPTED: '입양 자녀', UNBORN: '태아' } as Record<ChildKind, string>,
  schoolType: { HIGH_SCHOOL: '고등학교', JUNIOR_COLLEGE: '전문대학', UNIVERSITY: '대학교', GRADUATE_SCHOOL: '대학원', OTHER: '그 밖' } as Record<SchoolType, string>,
  schoolStatus: { ENROLLED: '재학', ON_LEAVE: '휴학', ADMITTED: '입학 예정', RETURNING: '복학 예정', GRADUATED: '졸업', DROPPED_OUT: '중퇴' } as Record<SchoolStatus, string>,
  workKind: { EMPLOYEE: '직장 (근로)', SELF_EMPLOYED: '사업', DAILY_WORKER: '일용 근로', ARTIST: '예술 활동', OTHER: '그 밖' } as Record<WorkKind, string>,
  incomeKind: {
    EARNED: '근로소득',
    DAILY_WAGE: '일용근로소득',
    BUSINESS: '사업소득',
    FARMING: '농업소득',
    FORESTRY: '임업소득',
    FISHERY: '어업소득',
    RENTAL: '임대소득',
    INTEREST: '이자소득',
    PENSION: '연금소득',
    PUBLIC_TRANSFER: '공적이전소득',
    OTHER: '기타 소득',
  } as Record<IncomeKind, string>,
  assetKind: {
    REAL_ESTATE: '부동산',
    LAND: '토지',
    BUILDING: '건축물',
    DEPOSIT: '예금·적금',
    STOCK_FUND: '주식·펀드',
    BOND: '채권',
    INSURANCE_REFUND: '보험 해약환급금',
    PENSION_SAVINGS: '연금저축',
    LEASE_DEPOSIT: '임차보증금',
    MEMBERSHIP: '회원권',
    OTHER: '기타 자산',
  } as Record<AssetKind, string>,
  debtKind: { FINANCIAL: '금융기관 대출', PUBLIC: '공공기관 대출', MUTUAL_AID: '공제회 대출', OTHER: '기타 부채' } as Record<DebtKind, string>,
  vehicleKind: { PASSENGER: '승용차', VAN: '승합차', TRUCK: '화물차', OTHER: '그 밖' } as Record<VehicleKind, string>,
  holdingKind: { HOUSE: '주택', PRESALE_RIGHT: '분양권', MOVE_IN_RIGHT: '입주권' } as Record<HoldingKind, string>,
  houseType: { APARTMENT: '아파트', DETACHED: '단독주택', MULTI_UNIT: '다가구·다세대', ROW_HOUSE: '연립주택', OFFICETEL: '오피스텔', OTHER: '그 밖' } as Record<HouseType, string>,
  publicRental: { NONE: '없음', CURRENT: '지금 입주해 있음', PAST: '예전에 입주했음', WAITING: '예비입주자로 대기 중' } as Record<PublicRentalHistory, string>,
}

type D = string | null
type B = boolean | null
type N = number | null

export interface Basic {
  birthDate: D
  nationality: Nationality | null
  /** 회원정보 주소 (주민등록상 주소로 쓴다) */
  address: D
  moveInDate: D
  householdHead: B
}
export interface Household {
  id: D
  label: D
  birthDate: D
  relation: Relation | null
  sameHousehold: B
  separatedSpouse: B
  foreigner: B
  alienRegistered: B
  /** 응답에만 */
  spouse?: B
  lineage?: 'ASCENDANT' | 'DESCENDANT' | 'NONE' | null
}
export interface Child {
  id: D
  kind: ChildKind | null
  birthDate: D
  adoptedOn: D
  pregnancyConfirmedOn: D
  registered: B
}
export interface Family {
  maritalStatus: MaritalStatus | null
  marriageDate: D
  remarried: B
  previousMarriageStart: D
  previousMarriageEnd: D
  plannedMarriageDate: D
  fianceBirthDate: D
  singleParent: B
  children: Child[]
}
export interface Education {
  id: D
  schoolType: SchoolType | null
  schoolName: D
  schoolRegion: D
  status: SchoolStatus | null
  graduatedOn: D
  droppedOutOn: D
}
export interface Work {
  id: D
  kind: WorkKind | null
  workplaceName: D
  workplaceRegion: D
  startedOn: D
  endedOn: D
  incomeEarning: B
  whileStudent: B
  military: B
}
export interface Career {
  jobSeekerBenefit: B
  artistCertified: B
  educations: Education[]
  works: Work[]
  /** 응답에만 — 끝난 날이 빈 근무가 있으면 */
  employed?: B
}
export interface Income {
  id: D
  ownerId: D
  kind: IncomeKind | null
  monthlyAmount: N
  startedOn: D
  endedOn: D
  active: B
  referenceDate: D
  proof: B
}
export interface Asset {
  id: D
  ownerId: D
  kind: AssetKind | null
  amount: N
  referenceDate: D
}
export interface Debt {
  id: D
  ownerId: D
  kind: DebtKind | null
  lender: D
  balance: N
  referenceDate: D
}
export interface Vehicle {
  id: D
  ownerId: D
  kind: VehicleKind | null
  value: N
  disabledUse: B
  veteranUse: B
  lowEmissionSubsidy: N
}
export interface Housing {
  id: D
  ownerId: D
  kind: HoldingKind | null
  houseType: HouseType | null
  sharePercent: N
  acquiredOn: D
  disposedOn: D
  exceptionApplies: B
}
export interface Welfare {
  housingBenefit: B
  housingBenefitSince: D
  subscriptionAccount: B
  subscriptionSince: D
  subleaseRestricted: B
  publicRentalHistory: PublicRentalHistory | null
}
export interface PersonTotal {
  ownerId: D
  label: string
  monthlyIncome: number
  assets: number
  debts: number
  vehicleValue: number
  maxVehicleValue: number
  holdings: number
}
export interface Summary {
  householdSize: number
  people: PersonTotal[]
  monthlyIncome: number
  assets: number
  debts: number
  vehicleValue: number
  holdings: number
}
export interface MemberInfo {
  consented: boolean
  consentedAt: D
  updatedAt: D
  basic: Basic | null
  household: Household[]
  family: Family | null
  career: Career | null
  incomes: Income[]
  finance: { assets: Asset[]; debts: Debt[] } | null
  property: { householdHomeless: B; vehicles: Vehicle[]; housings: Housing[] } | null
  welfare: Welfare | null
  summary: Summary | null
}

export type SectionBody = {
  basic: Basic
  household: { members: Household[] }
  family: Family
  career: Career
  income: { incomes: Income[] }
  finance: { assets: Asset[]; debts: Debt[] }
  property: { householdHomeless: B; vehicles: Vehicle[]; housings: Housing[] }
  welfare: Welfare
}
export type Section = keyof SectionBody

export const getMemberInfo = () => apiGet<MemberInfo>('/api/auth/me/info')
export const consentMemberInfo = () => apiSend<MemberInfo>('/api/auth/me/info/consent', 'POST') as Promise<MemberInfo>
export const withdrawMemberInfo = () => apiSend<null>('/api/auth/me/info', 'DELETE')
export function saveMemberInfo<S extends Section>(section: S, body: SectionBody[S]): Promise<MemberInfo> {
  return apiSend<MemberInfo>(`/api/auth/me/info/${section}`, 'PUT', body) as Promise<MemberInfo>
}

/** 공고 신청 시점 기록 — 그때의 내 정보 사본과 판정 (백엔드 MemberApplySnapshot). 목록에서는 infoJson 이 빠진다 */
export interface ApplySnapshot {
  id: string
  noticeType: 'RENTAL' | 'PRESALE'
  noticeId: string
  noticeTitle: string | null
  verdict: string | null
  reasons: string[]
  createdAt: string
  infoJson: string | null
}
export interface ApplySnapshotRequest {
  noticeType: 'RENTAL' | 'PRESALE'
  noticeId: string
  noticeTitle: string | null
  verdict: string
  reasons: string[]
}
export const saveApplySnapshot = (body: ApplySnapshotRequest) => apiSend<ApplySnapshot>('/api/auth/me/info/snapshots', 'POST', body) as Promise<ApplySnapshot>
export const getApplySnapshots = () => apiGet<ApplySnapshot[]>('/api/auth/me/info/snapshots')
export const deleteApplySnapshot = (id: string) => apiSend<null>(`/api/auth/me/info/snapshots/${encodeURIComponent(id)}`, 'DELETE')
