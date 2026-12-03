import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuthStore } from '../store/authStore'

/**
 * 소셜 로그인·연동이 끝나면 백엔드가 여기로 돌려보낸다.
 *   /auth/callback#token=...            로그인 성공
 *   /auth/callback?linked=kakao#token=  계정 연동 성공
 *   /auth/callback?error=...            실패
 * 토큰은 서버 로그에 남지 않도록 # 뒤(프래그먼트)로 받는다.
 */
export function AuthCallbackPage() {
  const navigate = useNavigate()
  const acceptToken = useAuthStore((s) => s.acceptToken)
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
    if (!token) {
      setError('로그인 정보를 받지 못했어요.')
      return
    }
    acceptToken(token).then((result) => {
      if (!result.ok) {
        setError(result.error)
        return
      }
      navigate(params.get('linked') ? '/profile' : '/', { replace: true })
    })
  }, [acceptToken, navigate])

  return (
    <div className="mx-auto max-w-md px-6 py-20 text-center">
      {error ? (
        <>
          <p className="text-sm text-red-600">{error}</p>
          <Link to="/" className="mt-4 inline-block text-sm text-emerald-700 hover:underline">
            처음으로
          </Link>
        </>
      ) : (
        <p className="text-sm text-slate-500">로그인 처리 중…</p>
      )}
    </div>
  )
}
