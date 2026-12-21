import type { SocialProvider } from '../api/client'

/**
 * 마지막으로 로그인한 방법 — 로그인 창의 간편 로그인 아이콘에 '최근 로그인' 표시를 단다.
 * 쿠키(1년)에 둔다: 로그아웃해도 남고, 다른 탭·다음 방문에도 보인다. 아이디로 로그인하면 'id' 로 덮어 소셜 표시는 사라진다.
 * 소셜은 버튼을 누를 때 잠깐 적어 두었다가(sessionStorage) 돌아와 토큰을 받으면 확정한다 — 일반 로그인 콜백에는 어느 소셜인지가 없다
 */
export type LastLogin = SocialProvider | 'id'

const COOKIE = 'hw_last_login'
const TRYING = 'hw_social_try'
const YEAR = 60 * 60 * 24 * 365

export function readLastLogin(): LastLogin | null {
  const m = document.cookie.match(new RegExp(`(?:^|; )${COOKIE}=([^;]*)`))
  const v = m ? decodeURIComponent(m[1]) : null
  return v === 'id' || v === 'kakao' || v === 'google' || v === 'naver' ? v : null
}

export function saveLastLogin(way: LastLogin): void {
  document.cookie = `${COOKIE}=${encodeURIComponent(way)}; Max-Age=${YEAR}; Path=/; SameSite=Lax`
}

/** 소셜 로그인 버튼을 누를 때 — 돌아와서 confirmSocialLogin 으로 확정한다 */
export function markSocialTry(provider: SocialProvider): void {
  try {
    sessionStorage.setItem(TRYING, provider)
  } catch {
    // 저장소를 못 쓰면 표시 없이
  }
}

/** 소셜 로그인 콜백에서 토큰을 받았을 때 — 콜백 주소에 소셜 이름이 있으면(가입·연동) 그것을, 없으면 누른 버튼을 */
export function confirmSocialLogin(fromCallback: string | null): void {
  let provider = fromCallback
  try {
    provider ??= sessionStorage.getItem(TRYING)
    sessionStorage.removeItem(TRYING)
  } catch {
    // 저장소를 못 쓰면 콜백 주소의 것만
  }
  if (provider === 'kakao' || provider === 'google' || provider === 'naver') saveLastLogin(provider)
}
