// 시세 지도의 시작 자리와 내 목록 — npm test
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { ComplexSummary, FavoriteView } from '../src/api/client.ts'
import type { AssetItem } from '../src/api/platform.ts'
import { boxOfItems, favoriteItems, homeItems, nextIndex, swipeStep } from '../src/utils/myPlaces.ts'
import { decideStart, parsePlace, placeItem } from '../src/utils/startPlace.ts'

const last = { sido: '경기도', code: '41450', area: null, item: null }

describe('어디서 시작할지', () => {
  it('손님 — 처음이면 위치로, 다시 왔으면 보던 곳으로', () => {
    assert.deepEqual(decideStart({ loggedIn: false, favorites: null, homes: null, last: null }), { kind: 'locate' })
    assert.deepEqual(decideStart({ loggedIn: false, favorites: null, homes: null, last }), { kind: 'resume', place: last })
  })

  it('로그인 — 관심이 먼저, 없으면 내 집, 둘 다 없으면 손님처럼', () => {
    assert.deepEqual(decideStart({ loggedIn: true, favorites: 2, homes: 1, last }), { kind: 'mine', list: 'favorites' })
    assert.deepEqual(decideStart({ loggedIn: true, favorites: 0, homes: 1, last }), { kind: 'mine', list: 'homes' })
    assert.deepEqual(decideStart({ loggedIn: true, favorites: 0, homes: 0, last }), { kind: 'resume', place: last })
    assert.deepEqual(decideStart({ loggedIn: true, favorites: 0, homes: 0, last: null }), { kind: 'locate' })
  })

  it('받는 중이면 기다린다 — 관심이 있으면 내 집은 기다리지 않는다', () => {
    assert.equal(decideStart({ loggedIn: true, favorites: null, homes: 1, last }), null)
    assert.equal(decideStart({ loggedIn: true, favorites: 0, homes: null, last }), null)
    assert.deepEqual(decideStart({ loggedIn: true, favorites: 1, homes: null, last }), { kind: 'mine', list: 'favorites' })
  })
})

describe('보던 곳 읽기', () => {
  it('저장한 그대로 읽는다', () => {
    const place = { sido: '서울특별시', code: '11710', area: '1123064', item: 'AUCTION:12' }
    assert.deepEqual(parsePlace(JSON.stringify(place)), place)
    assert.equal(placeItem(place, 'AUCTION'), '12')
    // 다른 탭에서 연 것은 그 지역까지만
    assert.equal(placeItem(place, 'COMPLEX'), null)
    // 예전 모양 (단지만 적던 때)
    assert.equal(parsePlace('{"sido":"경기도","code":"41450","area":null,"complexId":"c1"}')?.item, 'COMPLEX:c1')
  })

  it('시군구가 없으면 동·단지는 버리고, 깨진 값은 처음 온 것으로', () => {
    assert.deepEqual(parsePlace('{"sido":"경기도","area":"1","complexId":"c"}'), { sido: '경기도', code: null, area: null, item: null })
    for (const raw of [null, '', '{', 'null', '3', '{}', '{"sido":3}', '{"sido":""}']) assert.equal(parsePlace(raw), null, String(raw))
  })
})

const complex = (id: string, p: Partial<ComplexSummary> = {}) =>
  ({ id, aptNm: `${id}단지`, sggName: '경기도 하남시', umdNm: '망월동', jibun: '1', buildYear: 2018, lat: 37.5, lng: 127.2, stats: { price: 123_000, growth1mPct: 1.2 }, ...p }) as ComplexSummary
const view = (targetType: FavoriteView['targetType'], targetId: string, p: Partial<FavoriteView> = {}) =>
  ({ targetType, targetId, createdAt: '', title: null, subtitle: null, address: null, lat: null, lng: null, dueDate: null, ...p }) as FavoriteView

describe('내 목록', () => {
  const byId = new Map([['a', complex('a')]])

  it('시세를 아는 단지는 시세로, 모르는 단지와 다른 종류는 담을 때 적어 둔 것으로', () => {
    const [a, b, auction] = favoriteItems([view('COMPLEX', 'a', { title: '옛 이름' }), view('COMPLEX', 'b', { title: '나단지', subtitle: '아파트' }), view('AUCTION', '7', { title: '토지', dueDate: '2026-12-30', lat: 35, lng: 129 })], byId)
    assert.deepEqual([a.title, a.price, a.change, a.lat], ['a단지', '12억 3,000만원', 1.2, 37.5])
    assert.deepEqual([b.title, b.sub, b.price, b.complex], ['나단지', '아파트', null, null])
    assert.deepEqual([auction.key, auction.dueDate, auction.lat], ['AUCTION:7', '2026-12-30', 35])
  })

  it('내 집은 사는 집부터, 같은 단지에 두 채여도 이름(key)이 다르다', () => {
    const asset = (id: string, residence: boolean) => ({ property: { id, name: `집 ${id}`, residence, tenure: 'OWN', complexId: 'a', address: null, lat: null, lng: null }, value: 1_230_000_000 }) as unknown as AssetItem
    const items = homeItems([asset('1', false), asset('2', true)], byId)
    assert.deepEqual(items.map((i) => i.key), ['HOME:2', 'HOME:1'])
    assert.equal(items[0].sub, '현거주지 · 자가 · a단지')
    assert.deepEqual([items[0].price, items[0].lng], ['12억 3,000만원', 127.2])

    // 현거주지를 최근 실거래와 견주면 최근 평균과 내 계약 대비를 보인다
    const recent = { avg: 52_000, count: 3, deposit: null, monthlyRent: null }
    const [home, other] = homeItems([asset('1', false), asset('2', true)], byId, { contract: 'jeonse', mine: 48_000, recent, pct: 8.3, scope: 'complex', town: null })
    assert.deepEqual([home.price, home.change, home.changeTitle], ['5억 2,000만원', 8.3, '내 전세 대비 (최근 6개월 같은 평형 평균)'])
    assert.equal(other.price, '12억 3,000만원')
  })

  it('좌표가 있는 것만 담는 상자 — 하나뿐이어도 동네가 보이게', () => {
    assert.equal(boxOfItems([{ lat: null, lng: null }]), null)
    const [w, s, e, n] = boxOfItems([{ lat: 37, lng: 127 }, { lat: null, lng: 1 }], 0.1)!
    assert.ok(Math.abs(e - w - 0.1) < 1e-9 && Math.abs(n - s - 0.1) < 1e-9)
    assert.deepEqual(boxOfItems([{ lat: 35, lng: 127 }, { lat: 37, lng: 129 }]), [127, 35, 129, 37])
  })
})

describe('옆으로 밀기', () => {
  it('왼쪽으로 밀면 다음, 오른쪽이면 앞. 짧거나 위아래로 더 밀었으면 그대로', () => {
    assert.equal(swipeStep(-80, 10), 1)
    assert.equal(swipeStep(80, -10), -1)
    assert.equal(swipeStep(-30, 0), 0)
    assert.equal(swipeStep(-80, 70), 0)
  })

  it('맨 끝에서 다음은 맨 처음, 맨 처음에서 앞은 맨 끝', () => {
    assert.equal(nextIndex(5, 1, 6), 0)
    assert.equal(nextIndex(0, -1, 6), 5)
    assert.equal(nextIndex(2, 1, 6), 3)
    assert.equal(nextIndex(1, 1, 2), 0)
  })
})
