// 회원정보 '추가 정보' → 신청 가능 조건 변환 테스트 (npm test)
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { MemberInfo } from '../src/api/memberInfo.ts'
import { fullYears, profileFromInfo } from '../src/utils/profileFromInfo.ts'

const today = new Date('2026-12-11T12:00:00')
const base: MemberInfo = {
  consented: true,
  consentedAt: null,
  updatedAt: null,
  basic: { birthDate: '1996-12-12', nationality: 'KOREAN', address: null, moveInDate: null, householdHead: true },
  household: [],
  family: null,
  career: { jobSeekerBenefit: null, artistCertified: null, educations: [], works: [] },
  incomes: [],
  finance: null,
  property: null,
  welfare: null,
  summary: { householdSize: 1, people: [], monthlyIncome: 0, assets: 0, debts: 0, vehicleValue: 0, holdings: 0 },
}
const info = (p: Partial<MemberInfo>): MemberInfo => ({ ...base, ...p })

describe('추가 정보 → 조건', () => {
  it('동의 안 했으면 아무것도 안 채운다', () => {
    assert.deepEqual(profileFromInfo({ ...base, consented: false }, today), {})
  })

  it('만 나이는 생일 전날까지 한 살 적다', () => {
    assert.equal(fullYears('1996-12-12', today), 29)
    assert.equal(fullYears('1996-12-11', today), 30)
    assert.equal(profileFromInfo(base, today).age, '19-39')
    assert.equal(profileFromInfo(info({ basic: { ...base.basic!, birthDate: '1960-01-01' } }), today).age, '65+')
  })

  it('무주택: 가진 것이 있으면 아니오, 없으면 밝힌 대로, 안 밝혔으면 모름', () => {
    assert.equal(profileFromInfo(info({ summary: { ...base.summary!, holdings: 1 }, property: { householdHomeless: true, vehicles: [], housings: [] } }), today).homeless, 'no')
    assert.equal(profileFromInfo(info({ property: { householdHomeless: true, vehicles: [], housings: [] } }), today).homeless, 'yes')
    assert.equal(profileFromInfo(base, today).homeless, undefined)
  })

  it('혼인 7년 이내는 신혼, 예비부부, 자녀 수', () => {
    const fam = { marriageDate: '2021-01-01', remarried: null, previousMarriageStart: null, previousMarriageEnd: null, plannedMarriageDate: null, fianceBirthDate: null, singleParent: null }
    const child = { id: null, kind: 'BIOLOGICAL' as const, birthDate: '2024-01-01', adoptedOn: null, pregnancyConfirmedOn: null, registered: true }
    const p = profileFromInfo(info({ family: { ...fam, maritalStatus: 'MARRIED', children: [child, { ...child, kind: 'UNBORN' }] } }), today)
    assert.equal(p.marriage, 'newlywed')
    assert.equal(p.children, '2')
    assert.equal(profileFromInfo(info({ family: { ...fam, marriageDate: '2015-01-01', maritalStatus: 'MARRIED', children: [] } }), today).marriage, 'married')
    assert.equal(profileFromInfo(info({ family: { ...fam, maritalStatus: 'ENGAGED', children: [] } }), today).marriage, 'engaged')
    assert.equal(profileFromInfo(info({ family: { ...fam, maritalStatus: 'SINGLE', children: [] } }), today).children, '0')
  })

  it('청약통장 가입 기간, 대학 재학·주거급여·한부모는 해당 계층으로', () => {
    const welfare = { housingBenefit: true, housingBenefitSince: null, subscriptionAccount: true, subscriptionSince: '2025-07-01', subleaseRestricted: null, publicRentalHistory: null }
    const edu = { id: null, schoolType: 'UNIVERSITY' as const, schoolName: null, schoolRegion: null, status: 'ON_LEAVE' as const, graduatedOn: null, droppedOutOn: null }
    const p = profileFromInfo(info({ welfare, career: { ...base.career!, educations: [edu] } }), today)
    assert.equal(p.account, '12-24')
    assert.deepEqual(p.specials, ['basic', 'student'])
    assert.equal(profileFromInfo(info({ welfare: { ...welfare, subscriptionAccount: false, housingBenefit: false } }), today).account, 'none')
    // 해당이 하나도 없으면 "해당 없음" 으로 단정하지 않는다 (장애인·유공자는 추가 정보에 없음)
    assert.equal(profileFromInfo(info({ welfare: { ...welfare, housingBenefit: false } }), today).specials, undefined)
  })
})
