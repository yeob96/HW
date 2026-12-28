// 위 메뉴 — npm test
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { SellerStatus } from '../src/api/client.ts'
import { MENUS, TABS, menuAt, modeOf } from '../src/utils/menus.ts'

const seller = (canSwitch: boolean): SellerStatus => ({ kind: 'OWNER', listings: canSwitch ? 1 : 0, canSwitch, officeVerified: false, businessVerified: false, adFree: false })

describe('구매자·판매자 화면', () => {
  it('매물을 올린 판매자가 고른 때만 판매자 화면이다', () => {
    assert.equal(modeOf(null), 'BUYER')
    assert.equal(modeOf({ purpose: 'SELL' }), 'BUYER')
    assert.equal(modeOf({ purpose: 'SELL', seller: seller(false) }), 'BUYER')
    assert.equal(modeOf({ purpose: 'BUY', seller: seller(true) }), 'BUYER')
    assert.equal(modeOf({ purpose: 'SELL', seller: seller(true) }), 'SELLER')
    assert.equal(modeOf({ purpose: 'BROKER', seller: seller(true) }), 'SELLER')
  })

  it('탭 이름과 차례', () => {
    assert.deepEqual(TABS.BUYER.map((k) => MENUS[k].label), ['매물구하기', '청약', '임대', '공경매', '부동산 관리'])
    assert.deepEqual(TABS.SELLER.map((k) => MENUS[k].label), ['매물관리', '고객관리', '매물등록', '채팅하기'])
  })

  it('모든 메뉴의 주소는 자기 메뉴에 불이 들어온다', () => {
    for (const mode of ['BUYER', 'SELLER'] as const) for (const [key, { to }] of Object.entries(MENUS)) assert.equal(menuAt(to, mode), key, `${mode} ${to}`)
  })

  it('안쪽 화면도 어느 탭인지 안다', () => {
    assert.equal(menuAt('/apt/abc', 'BUYER'), 'home')
    assert.equal(menuAt('/find/presale', 'BUYER'), 'presale')
    assert.equal(menuAt('/find/auction', 'BUYER'), 'auction')
    assert.equal(menuAt('/invest', 'BUYER'), 'auction')
    assert.equal(menuAt('/listings/123', 'BUYER'), 'home')
    assert.equal(menuAt('/listings/123/edit', 'SELLER'), 'sell')
    assert.equal(menuAt('/listings/new', 'SELLER'), 'post')
    assert.equal(menuAt('/profile', 'BUYER'), null)
  })
})
