import type { AiRequest } from '../api/ai.ts'

/** 허락 화면의 주소 */
export const AI_CONNECT_PATH = '/ai/connect'

/** 주소의 OAuth 값들 → 서버에 보낼 모양. 없는 값은 null */
export function aiRequestFrom(search: string): AiRequest {
  const params = new URLSearchParams(search)
  return {
    clientId: params.get('client_id'),
    redirectUri: params.get('redirect_uri'),
    responseType: params.get('response_type'),
    state: params.get('state'),
    codeChallenge: params.get('code_challenge'),
    codeChallengeMethod: params.get('code_challenge_method'),
    resource: params.get('resource'),
  }
}

// ── 소셜 로그인을 다녀오는 동안 돌아올 곳 ──
// 소셜 로그인은 사이트를 떠났다가 /auth/callback 으로 돌아온다. 그동안 연결 요청의 값을 이 탭에 적어 둔다

const KEY = 'hw-ai-connect'
/** 이보다 오래된 것은 버린다 — 그만두고 한참 뒤 다른 일로 로그인했는데 허락 화면이 뜨지 않게 */
const KEEP_MS = 10 * 60_000

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

/** 소셜 로그인으로 떠나기 전에 부른다. 허락 화면이 아닌 곳에서 떠나면 적어 둔 것을 지운다 */
export function rememberAiConnect(pathname: string, search: string, now = Date.now(), store: Store = sessionStorage) {
  if (pathname === AI_CONNECT_PATH) store.setItem(KEY, JSON.stringify({ search, at: now }))
  else store.removeItem(KEY)
}

/** 돌아갈 허락 화면 주소. 없으면 null. 지우지는 않는다 */
export function aiConnectReturn(now = Date.now(), store: Store = sessionStorage): string | null {
  try {
    const saved = JSON.parse(store.getItem(KEY) ?? 'null') as { search?: unknown; at?: unknown } | null
    if (!saved || typeof saved.search !== 'string' || typeof saved.at !== 'number' || now - saved.at > KEEP_MS) return null
    // 앞에 ? 가 붙은 것만 — 저장소의 값이 바뀌어도 다른 곳으로 가지 않는다
    return AI_CONNECT_PATH + (saved.search.startsWith('?') ? saved.search : '')
  } catch {
    return null
  }
}

export function forgetAiConnect(store: Store = sessionStorage) {
  store.removeItem(KEY)
}
