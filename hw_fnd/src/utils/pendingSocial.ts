import type { SocialProvider } from '../api/client'

/**
 * 연결을 기다리는 소셜 계정 — 소셜 첫 로그인인데 같은 이메일로 가입한 회원이 있을 때 백엔드가 준 일회용 코드(5분).
 * 기존 계정으로 로그인하면(비밀번호든 이미 연결한 다른 소셜이든) App 의 PendingSocialLinker 가 연결한다.
 * 다른 소셜 로그인은 브라우저가 페이지를 떠났다 돌아오므로 sessionStorage 에 둔다 (탭을 닫으면 사라짐).
 */
export interface PendingSocial {
  code: string
  provider: SocialProvider
  at: number
}

const KEY = 'pendingSocial'
const TTL_MS = 5 * 60 * 1000

export const SOCIAL_NAMES: Record<SocialProvider, string> = { naver: '네이버', kakao: '카카오', google: '구글' }

export function savePendingSocial(code: string, provider: SocialProvider) {
  sessionStorage.setItem(KEY, JSON.stringify({ code, provider, at: Date.now() } satisfies PendingSocial))
}

export function readPendingSocial(): PendingSocial | null {
  try {
    const p = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as PendingSocial | null
    if (!p || Date.now() - p.at > TTL_MS || !(p.provider in SOCIAL_NAMES)) {
      clearPendingSocial()
      return null
    }
    return p
  } catch {
    clearPendingSocial()
    return null
  }
}

export function clearPendingSocial() {
  sessionStorage.removeItem(KEY)
}

export function pendingMessage(p: PendingSocial): string {
  const name = SOCIAL_NAMES[p.provider]
  return `${name} 계정과 같은 이메일로 가입한 계정이 있어요. 원래 쓰던 방법으로 로그인하면 ${name} 계정이 연결돼, 다음부터는 어느 버튼으로도 같은 계정에 로그인돼요.`
}
