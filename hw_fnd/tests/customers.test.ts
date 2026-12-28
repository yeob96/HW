// 고객관리 — npm test
import assert from 'node:assert/strict'
import { it } from 'node:test'
import type { Customer, CustomerStage } from '../src/api/platform.ts'
import { STAGES, STAGE_NAME, customersIn } from '../src/utils/customers.ts'

const customer = (stage: CustomerStage, listingId: string) => ({ stage, listing: { id: listingId } }) as Customer

it('모든 단계는 한 칸에만 들고, 단계와 매물로 거른다', () => {
  assert.deepEqual(STAGES.flatMap((s) => s.stages).sort(), Object.keys(STAGE_NAME).sort())
  const all = [customer('LIKED', 'a'), customer('SENT', 'a'), customer('TALK', 'b')]
  assert.equal(customersIn(all, null, null).length, 3)
  assert.equal(customersIn(all, 'like', null).length, 2)
  assert.equal(customersIn(all, 'like', 'b').length, 0)
  assert.equal(customersIn(all, null, 'b').length, 1)
})
