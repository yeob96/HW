// 로그인 토큰 만료 시각 읽기 — npm test
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { isTokenExpired, tokenExpiresAt } from '../src/utils/jwt.ts'

/** 서명 없이 본문만 맞춘 토큰 (화면은 서명을 보지 않는다) */
const token = (payload: object) =>
  `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.sig`

describe('토큰 만료', () => {
  it('exp(초)를 ms 로', () => {
    assert.equal(tokenExpiresAt(token({ sub: 'a', exp: 1_800_000_000 })), 1_800_000_000_000)
  })
  it('base64url 의 -·_ 와 빠진 = 도 읽는다', () => {
    // '?' 가 많은 이름은 base64 로 '/'·'+' 가 생기고 url 판에서는 '_'·'-' 가 된다
    const t = token({ name: '???>>>~~~', exp: 1_900_000_000 })
    assert.match(t.split('.')[1], /[-_]/)
    assert.equal(tokenExpiresAt(t), 1_900_000_000_000)
  })
  it('읽을 수 없거나 exp 가 없으면 null — 끝나지 않은 것으로 본다', () => {
    assert.equal(tokenExpiresAt('not-a-jwt'), null)
    assert.equal(tokenExpiresAt('a.%%%.c'), null)
    assert.equal(tokenExpiresAt(token({ sub: 'a' })), null)
    assert.equal(isTokenExpired('not-a-jwt'), false)
  })
  it('30초 일찍 끝난 것으로 본다', () => {
    const exp = 1_800_000_000
    const t = token({ exp })
    assert.equal(isTokenExpired(t, exp * 1000 - 60_000), false)
    assert.equal(isTokenExpired(t, exp * 1000 - 10_000), true)
    assert.equal(isTokenExpired(t, exp * 1000 + 1), true)
  })
})
