// 목적별 메뉴와 매물 글 — npm test
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { ListingCard } from '../src/api/platform.ts'
import { areaText, dateTimeText, diffText, floorText, listingFacts, messageText, priceText, signedWon } from '../src/utils/platformText.ts'
import { MENUS, PURPOSES, PURPOSE_ORDER, isPurpose, menusOf, otherMenusOf } from '../src/utils/purpose.ts'

describe('목적별 메뉴', () => {
  it('목적마다 첫 화면이 자기 메뉴 안에 있다', () => {
    for (const p of PURPOSE_ORDER) {
      const { home, menus } = PURPOSES[p]
      assert.ok(menus.some((k) => MENUS[k].to === home), p)
    }
  })

  it('어느 목적이든 메뉴와 다른 메뉴를 합치면 모든 화면이 한 번씩 있다', () => {
    for (const p of [...PURPOSE_ORDER, null]) {
      const all = [...menusOf(p), ...otherMenusOf(p)]
      assert.deepEqual([...all].sort(), Object.keys(MENUS).sort())
    }
  })

  it('고르기 전이면 둘러보기 메뉴', () => {
    assert.deepEqual(menusOf(null), PURPOSES.EXPLORE.menus)
  })

  it('저장된 값이 목적인지 확인한다', () => {
    assert.ok(isPurpose('AUCTION'))
    for (const v of ['toString', 'auction', '', null, undefined, 3]) assert.ok(!isPurpose(v), String(v))
  })
})

const listing = (p: Partial<ListingCard>) => ({ tradeType: 'SALE', propertyType: 'APT', price: null, deposit: null, monthlyRent: null, areaM2: null, floorNo: null, totalFloors: null, rooms: null, buildYear: null, ...p }) as ListingCard

describe('매물 글', () => {
  it('거래 방식마다 맞는 금액을 보인다', () => {
    assert.equal(priceText(listing({ price: 1_234_560_000 })), '매매 12억 3,456만원')
    assert.equal(priceText(listing({ tradeType: 'JEONSE', deposit: 300_000_000 })), '전세 3억원')
    assert.equal(priceText(listing({ tradeType: 'MONTHLY', deposit: 50_000_000, monthlyRent: 800_000 })), '월세 5,000만원 / 80만원')
  })

  it('모르는 항목은 빼고 잇는다', () => {
    assert.equal(listingFacts(listing({ areaM2: 59.97, floorNo: 15, totalFloors: 25, rooms: 3 })), '아파트 · 59.97㎡ (18평) · 15/25층 · 방 3')
    assert.equal(listingFacts(listing({})), '아파트')
    assert.equal(floorText(-1, null), '지하 1층')
    assert.equal(areaText(null), null)
  })

  it('실거래와 견준 말, 마이너스 금액, 한국 시각', () => {
    assert.equal(diffText(-10), '최근 실거래보다 10% 싸요')
    assert.equal(diffText(4.26), '최근 실거래보다 4.3% 비싸요')
    assert.equal(diffText(0.4), '최근 실거래와 비슷해요')
    assert.equal(signedWon(-120_000_000), '-1억 2,000만원')
    assert.equal(dateTimeText('2026-12-24T14:00:00'), '2026.12.24 14:00')
    assert.equal(messageText({ kind: 'OFFER', content: null, offerPrice: 500_000_000, visitAt: null }), '가격 제안 5억원')
  })
})
