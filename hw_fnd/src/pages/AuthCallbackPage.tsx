import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import type { SocialProvider } from '../api/client'
import type { ProfileNotice } from '../components/PendingSocialLinker'
import { useAuthStore } from '../store/authStore'
import { aiConnectReturn, forgetAiConnect } from '../utils/aiConnect'
import { useUiStore } from '../store/uiStore'
import { confirmSocialLogin } from '../utils/lastLogin'
import { SOCIAL_NAMES, pendingMessage, readPendingSocial, savePendingSocial } from '../utils/pendingSocial'

/**
 * 소셜 로그인·연동이 끝나면 백엔드가 여기로 돌려보낸다.
 *   /auth/callback#token=...            로그인 성공
 *   /auth/callback?joined=kakao#token=  처음 보는 소셜 계정 — 간편 회원가입 (소셜에서 받은 닉네임·이메일만 넣고 나머지는 빈 칸)
 *   /auth/callback?linked=kakao#token=  계정 연동 성공
 *   /auth/callback?pending=naver#code=  같은 이메일로 가입한 계정이 있음 — 새로 만들지 않고 기존 계정 로그인 → 연결 (utils/pendingSocial)
 *   /auth/callback?error=...            실패
 * 토큰은 서버 로그에 남지 않도록 # 뒤(프래그먼트)로 받는다.
 */
export function AuthCallbackPage() {
  const navigate = useNavigate()
  const acceptToken = useAuthStore((s) => s.acceptToken)
  const openAuthModal = useUiStore((s) => s.openAuthModal)
  const [error, setError] = useState<string | null>(null)
  const handled = useRef(false)

  useEffect(() => {
    if (handled.current) return
    handled.current = true
    const params = new URLSearchParams(window.location.search)
    const fragment = new URLSearchParams(window.location.hash.slice(1))
    const failure = params.get('error')
    const token = fragment.get('token')
    // 주소창에서 토큰을 지운다
    window.history.replaceState(null, '', window.location.pathname)

    if (failure) {
      // 로그인 결과(주소 조각)는 한 번만 읽고 지우는 바깥 상태라 처음 한 번 effect 에서 받아 화면에 옮긴다
      // eslint-disable-next-line react/set-state-in-effect
      setError(failure)
      return
    }
    const pending = params.get('pending') as SocialProvider | null
    const code = fragment.get('code')
    if (pending && code && pending in SOCIAL_NAMES) {
      savePendingSocial(code, pending)
      // 이미 로그인한 상태면 App 의 PendingSocialLinker 가 바로 연결하고, 아니면 로그인 창을 띄운다
      if (!useAuthStore.getState().me) openAuthModal(pendingMessage(readPendingSocial()!))
      navigate(aiConnectReturn() ?? '/', { replace: true })
      forgetAiConnect()
      return
    }
    if (!token) {
      setError('로그인 정보를 받지 못했어요.')
      return
    }
    acceptToken(token).then((result) => {
      if (!result.ok) {
        setError(result.error)
        return
      }
      const joined = params.get('joined')
      const linked = params.get('linked')
      // 로그인 창의 '최근 로그인' 표시 — 연동(linked)은 이미 로그인한 상태에서 붙인 것이라 로그인 방법으로 세지 않는다
      if (!linked) confirmSocialLogin(joined)
      // AI 연결을 허락하러 로그인한 것이면 그 화면으로 — 회원정보를 채우는 것보다 먼저다 (계정 연동은 회원정보에서 시작한 것)
      const back = linked ? null : aiConnectReturn()
      forgetAiConnect()
      // 간편 회원가입이면 회원정보로 — 비어 있는 칸을 지금 채우거나 나중에 고칠 수 있다고 알려 준다
      if (back) navigate(back, { replace: true })
      else if (joined || linked) {
        const notice: ProfileNotice = { kind: joined ? 'welcome' : 'linked', provider: (joined ?? linked)! }
        navigate('/profile', { replace: true, state: { notice } })
      } else navigate('/', { replace: true })
    })
  }, [acceptToken, navigate, openAuthModal])

  return (
    <div className="mx-auto max-w-md px-6 py-20 text-center">
      {error ? (
        <>
          <p className="text-sm text-red-600">{error}</p>
          <Link to={aiConnectReturn() ?? '/'} className="mt-4 inline-block text-sm text-emerald-700 hover:underline">
            {aiConnectReturn() ? 'AI 연결 화면으로 돌아가기' : '처음으로'}
          </Link>
        </>
      ) : (
        <p className="text-sm text-slate-500">로그인 처리 중…</p>
      )}
    </div>
  )
}
