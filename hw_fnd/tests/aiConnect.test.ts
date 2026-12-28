import assert from 'node:assert/strict'
import { test } from 'node:test'
import { aiConnectReturn, aiRequestFrom, forgetAiConnect, rememberAiConnect } from '../src/utils/aiConnect.ts'

function memory() {
  const map = new Map<string, string>()
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
  }
}

test('주소의 OAuth 값을 서버 모양으로 — 없는 값은 null', () => {
  const r = aiRequestFrom('?client_id=claude&redirect_uri=https%3A%2F%2Fclaude.ai%2Fapi%2Fmcp%2Fauth_callback&response_type=code&code_challenge=abc&code_challenge_method=S256')
  assert.equal(r.clientId, 'claude')
  assert.equal(r.redirectUri, 'https://claude.ai/api/mcp/auth_callback')
  assert.equal(r.responseType, 'code')
  assert.equal(r.codeChallenge, 'abc')
  assert.equal(r.codeChallengeMethod, 'S256')
  assert.equal(r.state, null)
  assert.equal(r.resource, null)
})

test('소셜 로그인을 다녀오면 허락 화면으로 — 값은 그대로', () => {
  const store = memory()
  rememberAiConnect('/ai/connect', '?client_id=claude&state=x%20y', 1000, store)
  assert.equal(aiConnectReturn(2000, store), '/ai/connect?client_id=claude&state=x%20y')
  forgetAiConnect(store)
  assert.equal(aiConnectReturn(2000, store), null)
})

test('다른 화면에서 떠나면 지우고, 오래된 것은 버린다', () => {
  const store = memory()
  rememberAiConnect('/ai/connect', '?client_id=claude', 0, store)
  assert.equal(aiConnectReturn(11 * 60_000, store), null)
  rememberAiConnect('/find', '', 0, store)
  assert.equal(aiConnectReturn(1, store), null)
})

test('저장된 값이 이상해도 다른 곳으로 가지 않는다', () => {
  const store = memory()
  store.setItem('hw-ai-connect', JSON.stringify({ search: '//evil.example', at: 0 }))
  assert.equal(aiConnectReturn(1, store), '/ai/connect')
  store.setItem('hw-ai-connect', 'not json')
  assert.equal(aiConnectReturn(1, store), null)
})
