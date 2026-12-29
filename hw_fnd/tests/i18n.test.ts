import assert from 'node:assert/strict'
import { test } from 'node:test'
import { EN } from '../src/i18n/en.ts'
import { NAMES } from '../src/i18n/names.ts'
import { addressEn, placeWord, romanize } from '../src/i18n/romanize.ts'
import { SLOT, createTranslator, wonEn } from '../src/i18n/translate.ts'
// @ts-expect-error 타입 없는 스크립트
import { missingKeys } from '../scripts/i18n-keys.mjs'

const t = createTranslator({ phrases: EN, names: NAMES })

test('소리 나는 대로 — 국어의 로마자 표기법', () => {
  for (const [ko, en] of [['종로', 'jongno'], ['신림', 'sillim'], ['왕십리', 'wangsimni'], ['압구정', 'apgujeong'], ['독립문', 'dongnimmun'], ['선릉', 'seolleung'], ['광희문', 'gwanghuimun'], ['울릉', 'ulleung']]) assert.equal(romanize(ko), en, ko)
})

test('땅 이름 — 행정 구역은 붙임표로, 땅 이름이 아닌 말은 건드리지 않는다', () => {
  for (const [ko, en] of [['가락동', 'Garak-dong'], ['역삼1동', 'Yeoksam 1-dong'], ['중구', 'Jung-gu'], ['송파대로', 'Songpa-daero'], ['송파대로28길', 'Songpa-daero 28-gil'], ['올림픽로', 'Olympic-ro'], ['서울특별시', 'Seoul']]) assert.equal(placeWord(ko), en, ko)
  for (const ko of ['도로', '정도', '속도', '가구']) assert.equal(placeWord(ko), null, ko)
})

test('주소 — 작은 곳부터', () => {
  assert.equal(addressEn('서울특별시 송파구 올림픽로 435'), '435 Olympic-ro, Songpa-gu, Seoul')
  assert.equal(addressEn('강원특별자치도 인제군 북면 금강로25번길 37'), '37 Geumgang-ro 25beon-gil, Buk-myeon, Inje-gun, Gangwon')
  assert.equal(addressEn('송파구 가락동'), 'Garak-dong, Songpa-gu')
  assert.equal(addressEn('서울 아파트'), null)
})

test('금액 — 만원을 원으로', () => {
  assert.equal(wonEn(65), '₩650,000')
  assert.equal(wonEn(12_345), '₩123.45M')
  assert.equal(wonEn(123_450), '₩1.2345B')
  for (const [ko, en] of [['3억 2,000만원', '₩320M'], ['12억', '₩1.2B'], ['9.5억', '₩950M'], ['65만원', '₩650,000'], ['1,250만원', '₩12.5M'], ['1억 ~ 3억', '₩100M ~ ₩300M'], ['30,000원', '₩30,000']]) assert.equal(t(ko), en, ko)
})

test('넓이·날짜·동안', () => {
  for (const [ko, en] of [['84.9㎡ (26평)', '84.9 m² (914 sq ft)'], ['2026년 3월', 'Mar 2026'], ['12월 3일', 'Dec 3'], ['1시간 20분', '1 h 20 min'], ['15/25층', 'floor 15 of 25'], ['3일 전', '3 days ago'], ['1일 전', '1 day ago']]) assert.equal(t(ko), en, ko)
})

test('문장 틀 — 자리의 말도 함께 옮기고, 단수·복수를 가른다', () => {
  assert.equal(t('매물 1건'), '1 listing')
  assert.equal(t('매물 12건'), '12 listings')
  assert.equal(t('송파구 가락동 부동산 뉴스'), 'Garak-dong, Songpa-gu news')
  assert.equal(t(`${SLOT}경고 2건`), `${SLOT}2 warnings`)
  assert.equal(t('보증금 1억 2,000만원 · 월 65만원'), 'Deposit ₩120M · ₩650,000/mo')
})

test('이름 — 아는 낱말은 뜻으로, 나머지는 소리대로. 사람이 쓴 문장은 그대로 둔다', () => {
  assert.equal(t('잠실엘스'), 'Jamsil Els')
  assert.equal(t('가락초등학교'), 'Garak Elementary School')
  assert.equal(t('송파역'), 'Songpa Station')
  // 이름이 아니라 글이면 소리만 적지 않는다
  assert.equal(t('□ 현장 신청접수 및 계약 장소'), null)
  assert.equal(t('어제 집을 보고 왔는데 정말 마음에 들었어요.'), null)
})

test('화면의 말은 모두 영어가 있다 — 빠졌으면 npm run i18n', async () => {
  assert.deepEqual((await missingKeys()).map(([k]: [string]) => k), [])
})

test('사전의 요소 자리는 차례가 그대로다', () => {
  for (const [ko, en] of Object.entries(EN)) {
    assert.deepEqual(en.match(/<\d+>/g) ?? [], ko.match(/<\d+>/g) ?? [], ko)
    const known = new Set((ko.match(/[{<]\d+/g) ?? []).map((x) => x.slice(1)))
    for (const x of en.match(/[{<]\d+/g) ?? []) assert.ok(known.has(x.slice(1)), `${ko} → ${en}`)
    assert.doesNotMatch(en.replace(/[‘“(][^’”)]*[’”)]/g, '').replace(/e\.g\..*/, ''), /[가-힣]/, ko)
  }
})
