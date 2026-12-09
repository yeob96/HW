/** 로그인 토큰(JWT)의 만료 시각(ms). 서명은 서버가 확인하고, 화면은 언제 끝나는지만 읽는다. 읽을 수 없으면 null */
export function tokenExpiresAt(token: string): number | null {
  const payload = token.split('.')[1]
  if (!payload) return null
  try {
    const base64 = payload.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(payload.length / 4) * 4, '=')
    const { exp } = JSON.parse(atob(base64)) as { exp?: unknown }
    return typeof exp === 'number' && Number.isFinite(exp) ? exp * 1000 : null
  } catch {
    return null
  }
}

/** 이미 끝났는지 — 시계가 조금 어긋나도 마지막 요청이 401 로 튕기지 않게 30초 일찍 끝난 것으로 본다 */
export function isTokenExpired(token: string, now = Date.now(), skewMs = 30_000): boolean {
  const exp = tokenExpiresAt(token)
  return exp != null && exp - skewMs <= now
}
