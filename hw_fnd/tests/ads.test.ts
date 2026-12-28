// 광고 규칙 — npm test
import assert from 'node:assert/strict'
import { it } from 'node:test'
import type { SellerStatus } from '../src/api/client.ts'
import { ADS_ON, showsAds } from '../src/utils/ads.ts'

const broker = (adFree: boolean): SellerStatus => ({ kind: 'BROKER', listings: 1, canSwitch: true, officeVerified: adFree, businessVerified: adFree, adFree })

it('광고는 지금 꺼져 있고, 켜도 확인된 중개사에게는 보이지 않는다', () => {
  assert.equal(ADS_ON, false)
  assert.equal(showsAds(null), false)
  assert.equal(showsAds(null, true), true)
  assert.equal(showsAds(undefined, true), true)
  assert.equal(showsAds(broker(false), true), true)
  assert.equal(showsAds(broker(true), true), false)
})
