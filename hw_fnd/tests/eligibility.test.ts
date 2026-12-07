// 판정 규칙 테스트 — 새 의존성 없이 Node 내장 테스트로: npm test
// (node --experimental-strip-types — 타입만 지우고 돌린다)
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { Presale, RentalNotice } from '../src/api/client.ts'
import { EMPTY_PROFILE, type EligibilityProfile, judgePresale, judgeRental } from '../src/utils/eligibility.ts'

const rental = (type: string, name = `${type} 예비입주자 모집`) => ({ type, name }) as RentalNotice
const presale = (houseType: string, supplyKind: string) => ({ houseType, supplyKind }) as Presale
const youth: EligibilityProfile = { age: '19-39', homeless: 'yes', marriage: 'single', children: '0', income: '50', account: '24+', specials: [] }
const who = (p: Partial<EligibilityProfile>) => ({ ...youth, ...p })

describe('임대', () => {
  it('빈 조건은 확인 필요', () => {
    assert.equal(judgeRental(rental('국민임대'), EMPTY_PROFILE).verdict, '확인 필요')
  })

  it('유주택은 어느 유형이든 불가', () => {
    for (const t of ['국민임대', '행복주택', '매입임대', '통합공공임대']) assert.equal(judgeRental(rental(t), who({ homeless: 'no' })).verdict, '불가', t)
  })

  it('소득 구간 — 기준 안은 가능, 경계는 확인 필요, 한참 넘으면 불가 (국민임대 70%)', () => {
    assert.equal(judgeRental(rental('국민임대'), who({ income: '70' })).verdict, '가능')
    assert.equal(judgeRental(rental('국민임대'), who({ income: '100' })).verdict, '확인 필요') // 1인 90% 가산
    assert.equal(judgeRental(rental('국민임대'), who({ income: '120' })).verdict, '불가')
  })

  it('통합공공임대 150% — 150% 넘게도 1·2인 가산 때문에 확인 필요', () => {
    assert.equal(judgeRental(rental('통합공공임대'), who({ income: '150' })).verdict, '가능')
    assert.equal(judgeRental(rental('통합공공임대'), who({ income: 'over' })).verdict, '확인 필요')
  })

  it('행복주택 청년은 80% — 70~100% 구간은 확인 필요', () => {
    assert.deepEqual(judgeRental(rental('행복주택'), who({ income: '70' })).via, ['청년'])
    assert.equal(judgeRental(rental('행복주택'), who({ income: '100' })).verdict, '확인 필요')
  })

  it('공고명에 계층이 있으면 그 계층만 — 고령자 공고에 청년은 불가', () => {
    assert.equal(judgeRental(rental('국민임대', '인제서화 고령자복지주택(국민임대) 추가 모집'), youth).verdict, '불가')
    assert.equal(judgeRental(rental('국민임대', '인제서화 고령자복지주택(국민임대) 추가 모집'), who({ age: '65+' })).verdict, '가능')
    assert.deepEqual(judgeRental(rental('매입임대', '26년 4차 청년 매입임대주택'), youth).via, ['청년'])
  })

  it('수급자 등은 영구임대 소득을 안 본다', () => {
    const j = judgeRental(rental('영구임대'), who({ age: '40-64', income: 'over', specials: ['basic'] }))
    assert.equal(j.verdict, '가능')
    assert.deepEqual(j.via, ['수급자 등'])
  })

  it('다자녀 — 3명 이상 가능, 2명은 확인 필요', () => {
    const name = '다자녀 매입임대주택 입주자 모집'
    assert.equal(judgeRental(rental('매입임대', name), who({ age: '40-64', children: '3+' })).verdict, '가능')
    assert.equal(judgeRental(rental('매입임대', name), who({ age: '40-64', children: '2' })).verdict, '확인 필요')
    assert.equal(judgeRental(rental('매입임대', name), who({ age: '40-64', children: '1' })).verdict, '불가')
  })

  it('규칙 없는 유형·이름이 조금 다른 유형', () => {
    assert.equal(judgeRental(rental('든든전세'), youth).verdict, '확인 필요')
    assert.equal(judgeRental(rental('국민임대(일반)'), youth).verdict, '가능')
  })
})

describe('분양', () => {
  it('오피스텔은 통장 없이 누구나', () => {
    assert.equal(judgePresale(presale('오피스텔', '민영'), who({ account: 'none' })).verdict, '가능')
  })

  it('아파트는 통장 없으면 불가, 안 고르면 확인 필요', () => {
    assert.equal(judgePresale(presale('APT', '민영'), who({ account: 'none' })).verdict, '불가')
    assert.equal(judgePresale(presale('APT', '민영'), who({ account: '' })).verdict, '확인 필요')
  })

  it('국민(공공)은 무주택 필수, 민영은 아님', () => {
    assert.equal(judgePresale(presale('APT', '국민'), who({ homeless: 'no' })).verdict, '불가')
    assert.equal(judgePresale(presale('APT', '민영'), who({ homeless: 'no' })).verdict, '가능')
  })

  it('가입 기간이 짧으면 가능 + 1순위 메모', () => {
    const j = judgePresale(presale('APT', '민영'), who({ account: 'lt6' }))
    assert.equal(j.verdict, '가능')
    assert.ok(j.reasons.some((r) => r.includes('1순위')))
  })
})
