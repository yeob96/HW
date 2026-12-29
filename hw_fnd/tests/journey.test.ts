import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { compareTags } from '../src/utils/compare.ts'
import { GUIDES, guideKeys, guideMayOpen } from '../src/utils/guide.ts'
import { JOURNEYS, JOURNEY_FAVORITES, journeyAt, journeyOfFavorite, stepAfter } from '../src/utils/journey.ts'
import type { FindKind } from '../src/utils/menus.ts'
import { readyKey, readyPhases, readyProgress } from '../src/utils/readySteps.ts'

const KINDS = Object.keys(JOURNEYS) as FindKind[]
const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8')
const routes = [...app.matchAll(/<Route path="([^"*]+)"/g)].map((m) => new RegExp(`^${m[1].replace(/:\w+/g, '[^/]+')}$`))
const exists = (to: string) => routes.some((r) => r.test(to.split('?')[0]))

test('단계를 누르면 바로 그 단계의 화면이 열린다', () => {
  for (const kind of KINDS) {
    for (const step of JOURNEYS[kind]) {
      assert.ok(exists(step.to), `${step.to} 화면이 없다`)
      const [path, search = ''] = step.to.split('?')
      assert.deepEqual(journeyAt(path, search), { kind, step: step.id }, step.to)
    }
  }
})

test('흐름에 들지 않는 화면에는 단계가 없다', () => {
  for (const path of ['/asset', '/alerts', '/profile', '/favorites', '/listings/new', '/listings/3/edit', '/sell', '/admin/visits']) assert.equal(journeyAt(path), null, path)
})

test('상세 화면은 둘러보기, 계약할 집의 등기부는 계약 준비', () => {
  assert.deepEqual(journeyAt('/apt/11710-1'), { kind: 'home', step: 'look' })
  assert.deepEqual(journeyAt('/listings/3'), { kind: 'home', step: 'look' })
  assert.deepEqual(journeyAt('/analysis', '?for=home&target=a'), { kind: 'home', step: 'ready' })
  assert.deepEqual(journeyAt('/analysis', '?target=2026'), { kind: 'auction', step: 'check' })
})

test('다음 단계 — 마지막 다음은 없다', () => {
  assert.equal(stepAfter('home', 'wish')?.id, 'look')
  assert.equal(stepAfter('presale', 'keep')?.id, 'ready')
  assert.equal(stepAfter('auction', 'ready'), null)
  assert.equal(stepAfter('presale', 'talk'), null)
})

test('관심 다섯 종류가 빠짐없이 한 목적에만 든다', () => {
  const all = Object.values(JOURNEY_FAVORITES).flat()
  assert.equal(new Set(all).size, 5)
  assert.equal(all.length, 5)
  assert.equal(journeyOfFavorite('LISTING'), 'home')
  assert.equal(journeyOfFavorite('AUCTION'), 'auction')
})

test('준비 목록 — 이름이 겹치지 않고 앱 안 링크는 모두 열린다', () => {
  for (const kind of ['home', 'presale', 'rental'] as const) {
    for (const trade of ['SALE', 'JEONSE', 'MONTHLY'] as const) {
      const phases = readyPhases(kind, trade)
      const ids = phases.flatMap((p) => p.items.map((i) => `${p.id}.${i.id}`))
      assert.equal(new Set(ids).size, ids.length)
      for (const link of phases.flatMap((p) => p.items.flatMap((i) => i.links ?? []))) assert.ok(link.to.startsWith('https://') || exists(link.to), link.to)
    }
  }
  assert.notEqual(readyKey('home', 'SALE'), readyKey('home', 'JEONSE'))
  assert.equal(readyKey('rental', 'SALE'), readyKey('rental', 'JEONSE'))
})

test('준비 목록 — 다음 것은 순서대로 처음으로 안 한 것', () => {
  const phases = readyPhases('rental', 'SALE')
  assert.deepEqual(readyProgress(phases, []), { total: 8, done: 0, next: 'before.notice' })
  assert.equal(readyProgress(phases, ['before.notice', 'before.visit', '없는 것']).next, 'before.income')
  assert.equal(readyProgress(phases, ['before.notice', 'before.visit', '없는 것']).done, 2)
  assert.equal(readyProgress(phases, phases.flatMap((p) => p.items.map((i) => `${p.id}.${i.id}`))).next, null)
})

test('견주기 — 같은 거래끼리 가장 싼 것, 하나만 앞설 때만', () => {
  const item = (key: string, over: object) => ({ key, group: 'SALE', price: null, area: null, minutes: null, due: null, ...over })
  const tags = compareTags(
    [
      item('a', { price: 100, minutes: 30, due: '2026-12-01' }),
      item('b', { price: 200, minutes: 20, due: '2027-01-05' }),
      item('c', { price: 50, group: 'JEONSE', due: '2027-01-03' }),
      item('d', { price: 100, group: 'MONTHLY', area: 59 }),
      item('e', { price: 100, group: 'MONTHLY', area: 84 }),
    ],
    '2026-12-29',
  )
  assert.deepEqual(tags.get('a'), ['cheap'])
  assert.deepEqual(tags.get('b'), ['near'])
  // 전세는 하나뿐이라 싸다고 하지 않는다. 지난 마감은 견주지 않는다
  assert.deepEqual(tags.get('c'), ['soon'])
  // 값이 같으면 아무도 가장 싸지 않다
  assert.equal(tags.get('d'), undefined)
  assert.deepEqual(tags.get('e'), ['wide'])
})

test('이용 가이드 — 고른 목적마다 갈 곳이 있고, 약관·로그인 중에는 저절로 뜨지 않는다', () => {
  assert.deepEqual([...guideKeys(true)].sort(), Object.keys(GUIDES).sort())
  assert.deepEqual([...guideKeys(false)].sort(), Object.keys(GUIDES).sort())
  for (const key of guideKeys(true)) {
    assert.ok(exists(GUIDES[key].start.to), GUIDES[key].start.to)
    assert.ok(GUIDES[key].steps.length >= 3)
  }
  for (const path of ['/legal/terms', '/auth/callback', '/ai/connect', '/admin/visits']) assert.equal(guideMayOpen(path), false, path)
  for (const path of ['/find', '/apt', '/auction/12']) assert.equal(guideMayOpen(path), true, path)
})
