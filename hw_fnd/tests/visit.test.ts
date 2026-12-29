import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { IDLE_MS, StayClock, changeText, fillDays, sourceOf, stayText, visitorOn } from '../src/utils/visit.ts'
import { PAGES, UNCOUNTED, pageOf, sourceName, sourcesByName } from '../src/utils/visitPages.ts'

test('머문 시간 — 움직임이 1분 끊기면 멈추고, 가려진 동안은 세지 않는다', () => {
  const c = new StayClock(0, true)
  c.active(20_000)
  assert.equal(c.seconds(50_000), 50)
  // 20초에 마지막으로 움직이고 한참 자리를 비웠다
  assert.equal(c.seconds(20_000 + 10 * IDLE_MS), 80)
  c.active(20_000 + 10 * IDLE_MS)
  c.show(20_000 + 10 * IDLE_MS + 5_000, false)
  assert.equal(c.seconds(99_000_000), 85)
  c.show(99_000_000, true)
  assert.equal(c.seconds(99_003_000), 88)
})

test('방문자 번호는 날이 바뀌면 새로 — 전에 온 적 있다는 것만 남는다', () => {
  let n = 0
  const id = () => `id${++n}`
  const first = visitorOn('2026-12-29', null, id)
  assert.deepEqual(first, { visitor: { day: '2026-12-29', id: 'id1', returning: false }, entry: true })
  assert.deepEqual(visitorOn('2026-12-29', first.visitor, id), { visitor: first.visitor, entry: false })
  assert.deepEqual(visitorOn('2026-12-30', first.visitor, id), { visitor: { day: '2026-12-30', id: 'id2', returning: true }, entry: true })
})

test('들어온 곳 — 도메인만 남기고, 우리 사이트 안이면 없음, utm_source 가 먼저', () => {
  assert.equal(sourceOf('https://m.search.naver.com/search?query=비밀', '', 'hw.example'), 'search.naver.com')
  assert.equal(sourceOf('https://www.hw.example/apt', '', 'hw.example'), null)
  assert.equal(sourceOf('', '', 'hw.example'), null)
  assert.equal(sourceOf('https://a.example/', '?utm_source=KakaoTalk', 'hw.example'), 'kakaotalk')
  assert.equal(sourceOf('', '?utm_source=<b>', 'hw.example'), null)
  assert.equal(sourceName('search.naver.com'), '네이버')
  assert.equal(sourceName('www.google.co.kr'), '구글')
  assert.equal(sourceName('notnaver.com'), 'notnaver.com')
  assert.deepEqual(
    sourcesByName([
      { name: null, visitors: 3 },
      { name: 'search.naver.com', visitors: 2 },
      { name: 'blog.naver.com', visitors: 2 },
    ]),
    [
      { name: '네이버', visitors: 4 },
      { name: '바로 들어옴', visitors: 3 },
    ],
  )
})

test('주소에서 번호를 빼고 화면 종류만 남긴다', () => {
  assert.equal(pageOf('/apt'), '/apt')
  assert.equal(pageOf('/apt/a61492019769ac99'), '/apt/:id')
  assert.equal(pageOf('/listings/new'), '/listings/new')
  assert.equal(pageOf('/listings/123/edit'), '/listings/:id/edit')
  assert.equal(pageOf('/legal/privacy'), '/legal/:id')
  assert.equal(pageOf('/find/'), '/find')
  assert.equal(pageOf('/admin/visits'), null)
  assert.equal(pageOf('/'), null)
  assert.equal(pageOf('/wp-login.php'), '/none')
})

test('App.tsx 의 모든 주소가 이름이 있거나 세지 않는 곳이다', () => {
  const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8')
  const routes = [...app.matchAll(/<Route path="([^"*]+)"/g)].map((m) => m[1])
  assert.ok(routes.length > 30)
  const missing = routes.filter((r) => !UNCOUNTED.includes(r) && !(r.replace(':doc', ':id') in PAGES) && r !== '/find/:kind')
  assert.deepEqual(missing, [])
})

test('말로 바꾸기와 빈 날 채우기', () => {
  assert.equal(stayText(45.4), '45초')
  assert.equal(stayText(59.7), '1분')
  assert.equal(stayText(200), '3분 20초')
  assert.equal(stayText(3_900), '1시간 5분')
  assert.equal(changeText(112, 100), '앞 기간보다 ▲ 12%')
  assert.equal(changeText(5, 0), null)
  const zero = (day: string) => ({ day, n: 0 })
  assert.deepEqual(fillDays([{ day: '2026-12-31', n: 3 }], '2026-12-25', '2027-01-01', '2026-12-30', zero), [
    { day: '2026-12-30', n: 0 },
    { day: '2026-12-31', n: 3 },
    { day: '2027-01-01', n: 0 },
  ])
})
