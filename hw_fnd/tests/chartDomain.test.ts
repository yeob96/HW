import assert from 'node:assert/strict'
import { test } from 'node:test'
import { priceDomain } from '../src/utils/chartDomain.ts'

/** 다섯 눈금을 화면에 적는 모양(0.1억)으로 */
const ticks = ([lo, hi]: [number, number]) => [0, 1, 2, 3, 4].map((i) => ((lo + ((hi - lo) * i) / 4) / 10000).toFixed(1))

test('거래가 한 건뿐이면 벌려서 눈금이 거듭되지 않게', () => {
  const d = priceDomain([157500]) as [number, number]
  assert.ok(d[0] <= 157500 && d[1] >= 157500)
  assert.equal(new Set(ticks(d)).size, 5)
})

test('거의 같은 값·아주 싼 값도 눈금이 모두 다르다', () => {
  for (const values of [[157400, 157600, 157900], [500], [0, 900], [9999, 12001]]) {
    const d = priceDomain(values) as [number, number]
    assert.ok(d[0] >= 0 && d[0] <= Math.min(...values) && d[1] >= Math.max(...values), String(values))
    assert.equal(new Set(ticks(d)).size, 5, `${values} → ${ticks(d)}`)
  }
})

test('값이 넓게 퍼져 있거나 없으면 그래프에 맡긴다', () => {
  assert.deepEqual(priceDomain([66000, 110000]), ['auto', 'auto'])
  assert.deepEqual(priceDomain([]), ['auto', 'auto'])
})
