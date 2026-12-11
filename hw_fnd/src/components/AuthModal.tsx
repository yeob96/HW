import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { type SocialProvider, fetchSocialProviders, signupPendingSocial, socialLoginUrl } from '../api/client'
import { useAuthStore } from '../store/authStore'
import { SOCIAL_NAMES, clearPendingSocial, readPendingSocial } from '../utils/pendingSocial'
import type { ProfileNotice } from './PendingSocialLinker'

const SOCIAL_STYLE: Record<SocialProvider, { name: string; className: string }> = {
  naver: { name: '네이버', className: 'bg-[#03C75A] text-white hover:brightness-95' },
  kakao: { name: '카카오', className: 'bg-[#FEE500] text-[#191919] hover:brightness-95' },
  google: { name: 'Google', className: 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50' },
}

interface AuthModalProps {
  open: boolean
  onClose: () => void
  /** 로그인이 필요한 기능을 시도하다 열린 경우, 상단에 보여줄 안내 문구 */
  message?: string
}

type Mode = 'login' | 'signup' | 'signupDone'

const inputClass =
  'w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 outline-none focus:border-slate-400'

export function AuthModal({ open, onClose, message }: AuthModalProps) {
  const login = useAuthStore((s) => s.login)
  const signup = useAuthStore((s) => s.signup)
  const acceptToken = useAuthStore((s) => s.acceptToken)
  const navigate = useNavigate()
  /** 같은 이메일 계정이 있어 연결을 기다리는 소셜 계정 — 로그인하면 App 의 PendingSocialLinker 가 연결한다 */
  const [pending, setPending] = useState(() => readPendingSocial())

  const [mode, setMode] = useState<Mode>('login')
  /** 닫히는 중 — 흐려지는 동안(0.2초)만 판을 남긴다. 열려 있으면 늘 띄우므로 남은 타이머가 열린 창을 내리지 못한다 */
  const [closing, setClosing] = useState(false)
  const [visible, setVisible] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [providers, setProviders] = useState<SocialProvider[] | null>(null)

  const [loginId, setLoginId] = useState('')
  const [loginPassword, setLoginPassword] = useState('')

  const [signupId, setSignupId] = useState('')
  const [signupPassword, setSignupPassword] = useState('')
  const [signupPasswordConfirm, setSignupPasswordConfirm] = useState('')
  const [signupEmail, setSignupEmail] = useState('')
  const [signupPhone, setSignupPhone] = useState('')
  const [signupAddress, setSignupAddress] = useState('')

  // 열리고 닫히는 순간 — 그리는 중에 바로 맞춘다 (effect 에서 상태를 바꾸면 한 번 더 그린다).
  // 열 때마다 입력을 비우고 판을 띄우며, 닫을 때는 먼저 흐리게 한 뒤 아래 effect 가 판을 내린다
  const [prevOpen, setPrevOpen] = useState(open)
  if (open !== prevOpen) {
    setPrevOpen(open)
    if (open) {
      setPending(readPendingSocial())
      setMode('login')
      setError('')
      setLoginId('')
      setLoginPassword('')
      setSignupId('')
      setSignupPassword('')
      setSignupPasswordConfirm('')
      setSignupEmail('')
      setSignupPhone('')
      setSignupAddress('')
      setClosing(false)
    } else {
      setVisible(false)
      setClosing(true)
    }
  }

  useEffect(() => {
    if (!open) return
    fetchSocialProviders()
      .then(setProviders)
      .catch(() => setProviders([]))
  }, [open])

  // 띄운 다음 프레임에 보이게(서서히 나타남), 닫히면 흐려지는 시간(0.2초) 뒤에 내린다
  useEffect(() => {
    if (open) {
      const raf = requestAnimationFrame(() => setVisible(true))
      return () => cancelAnimationFrame(raf)
    }
    if (!closing) return
    const timeout = setTimeout(() => setClosing(false), 200)
    return () => clearTimeout(timeout)
  }, [open, closing])
  const mounted = open || closing

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!mounted) return null

  const switchMode = (next: Mode) => {
    setError('')
    setMode(next)
  }

  const handleLogin = async () => {
    if (busy) return
    setError('')
    setBusy(true)
    const result = await login(loginId.trim(), loginPassword)
    setBusy(false)
    if (!result.ok) {
      setError(result.error)
      return
    }
    onClose()
  }

  const handleSignup = async () => {
    if (busy) return
    setError('')
    if (!signupId.trim() || !signupPassword) {
      setError('아이디와 비밀번호를 입력해주세요.')
      return
    }
    if (signupPassword !== signupPasswordConfirm) {
      setError('비밀번호가 서로 일치하지 않아요.')
      return
    }
    setBusy(true)
    const result = await signup({
      id: signupId.trim(),
      password: signupPassword,
      email: signupEmail.trim(),
      phone: signupPhone.trim(),
      address: signupAddress.trim(),
    })
    setBusy(false)
    if (!result.ok) {
      setError(result.error)
      return
    }
    setMode('signupDone')
  }

  // 가입하면 바로 로그인 상태가 된다 (서버가 토큰을 함께 준다)
  const handleLoginAfterSignup = () => {
    onClose()
  }

  return (
    <div
      className={[
        'fixed inset-0 z-[1000] flex items-start justify-center overflow-y-auto px-4 py-8 sm:items-center',
        'transition-colors duration-200 ease-out',
        visible ? 'bg-slate-900/40' : 'bg-slate-900/0',
      ].join(' ')}
      onClick={onClose}
    >
      <div
        className={[
          'w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl',
          'transition duration-200 ease-out',
          visible ? 'translate-y-0 scale-100 opacity-100' : '-translate-y-2 scale-95 opacity-0',
        ].join(' ')}
        onClick={(e) => e.stopPropagation()}
      >
        {message && mode !== 'signupDone' && (
          <p className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-xs font-medium text-amber-700">{message}</p>
        )}

        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-slate-900">
            {mode === 'signupDone' ? '회원가입 완료' : mode === 'signup' ? '회원가입' : '로그인'}
          </h2>
          <button
            onClick={onClose}
            className="cursor-pointer rounded-lg px-2 py-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
            aria-label="닫기"
          >
            ✕
          </button>
        </div>

        {mode === 'login' && (
          <div className="mt-5 space-y-3">
            <input
              className={inputClass}
              placeholder="아이디"
              value={loginId}
              onChange={(e) => setLoginId(e.target.value)}
            />
            <input
              className={inputClass}
              type="password"
              placeholder="비밀번호"
              value={loginPassword}
              onChange={(e) => setLoginPassword(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleLogin()}
            />
            {error && <p className="text-xs text-red-500">{error}</p>}
            <button
              onClick={handleLogin}
              disabled={busy}
              className="w-full cursor-pointer rounded-lg bg-slate-900 py-2.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
            >
              {busy ? '확인 중…' : '로그인'}
            </button>
            <button
              onClick={() => switchMode('signup')}
              className="w-full cursor-pointer rounded-lg border border-slate-200 py-2.5 text-sm font-medium text-slate-600 hover:border-slate-300"
            >
              회원가입
            </button>
          </div>
        )}

        {mode === 'signup' && (
          <div className="mt-5 space-y-3">
            <input
              className={inputClass}
              placeholder="아이디"
              value={signupId}
              onChange={(e) => setSignupId(e.target.value)}
            />
            <input
              className={inputClass}
              type="password"
              placeholder="비밀번호"
              value={signupPassword}
              onChange={(e) => setSignupPassword(e.target.value)}
            />
            <input
              className={inputClass}
              type="password"
              placeholder="비밀번호 확인"
              value={signupPasswordConfirm}
              onChange={(e) => setSignupPasswordConfirm(e.target.value)}
            />
            <input
              className={inputClass}
              type="email"
              placeholder="이메일"
              value={signupEmail}
              onChange={(e) => setSignupEmail(e.target.value)}
            />
            <input
              className={inputClass}
              placeholder="전화번호"
              value={signupPhone}
              onChange={(e) => setSignupPhone(e.target.value)}
            />
            <input
              className={inputClass}
              placeholder="주소"
              value={signupAddress}
              onChange={(e) => setSignupAddress(e.target.value)}
            />
            {error && <p className="text-xs text-red-500">{error}</p>}
            <p className="text-xs text-slate-400">아이디는 영문 소문자·숫자·밑줄 4~20자, 비밀번호는 8자 이상</p>
            <button
              onClick={handleSignup}
              disabled={busy}
              className="w-full cursor-pointer rounded-lg bg-slate-900 py-2.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
            >
              회원가입
            </button>
            <button
              onClick={() => switchMode('login')}
              className="w-full cursor-pointer rounded-lg border border-slate-200 py-2.5 text-sm font-medium text-slate-600 hover:border-slate-300"
            >
              로그인으로 돌아가기
            </button>
          </div>
        )}

        {mode === 'login' && pending && (
          <div className="mt-4 rounded-lg bg-slate-50 px-3 py-2.5 text-xs text-slate-500">
            같은 이메일 계정이 다른 사람 것이라면{' '}
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true)
                setError('')
                try {
                  const res = await signupPendingSocial(pending.code)
                  clearPendingSocial()
                  const result = await acceptToken(res.token)
                  if (!result.ok) throw new Error(result.error)
                  onClose()
                  navigate('/profile', { state: { notice: { kind: 'welcome', provider: pending.provider } satisfies ProfileNotice } })
                } catch (e) {
                  clearPendingSocial()
                  setPending(null)
                  setError(e instanceof Error && e.message ? e.message : '가입하지 못했어요. 소셜 로그인을 다시 해 주세요.')
                } finally {
                  setBusy(false)
                }
              }}
              className="cursor-pointer font-medium text-slate-700 underline hover:text-slate-900"
            >
              {SOCIAL_NAMES[pending.provider]} 계정으로 새로 가입
            </button>
            {' · '}
            <button
              type="button"
              onClick={() => {
                clearPendingSocial()
                setPending(null)
              }}
              className="cursor-pointer underline hover:text-slate-700"
            >
              연결 안 함
            </button>
          </div>
        )}

        {(mode === 'login' || mode === 'signup') && (
          <div className="mt-5 border-t border-slate-100 pt-4">
            <p className="mb-2 text-center text-xs text-slate-400">
              {mode === 'login' ? '간편 로그인' : '간편 회원가입 — 아이디·비밀번호 없이 소셜 계정으로 바로'}
            </p>
            {providers === null ? null : providers.length === 0 ? (
              <p className="text-center text-xs text-slate-400">
                소셜 로그인은 백엔드에 네이버·구글·카카오 키를 넣으면 켜져요 (docs/setup-keys.md)
              </p>
            ) : (
              <div className="space-y-2">
                {/* 연결을 기다리는 소셜은 빼고 — 다시 누르면 같은 안내로 돌아온다 */}
                {providers
                  .filter((p) => p !== pending?.provider)
                  .map((p) => (
                    <a
                      key={p}
                      href={socialLoginUrl(p)}
                      className={['block w-full rounded-lg py-2.5 text-center text-sm font-medium', SOCIAL_STYLE[p].className].join(' ')}
                    >
                      {SOCIAL_STYLE[p].name}로 {mode === 'login' ? '로그인' : '가입하기'}
                    </a>
                  ))}
              </div>
            )}
            {mode === 'signup' && providers && providers.length > 0 && (
              <p className="mt-2 text-center text-[11px] leading-relaxed text-slate-400">
                소셜에서는 닉네임과 (주는 경우) 이메일만 받아요. 전화번호·주소는 비워 두고, 나중에 회원정보 수정에서 채울 수 있어요.
                <br />
                이미 가입했다면 로그인한 뒤 회원정보에서 소셜 계정을 연결하세요.
              </p>
            )}
          </div>
        )}

        {mode === 'signupDone' && (
          <div className="mt-5 space-y-4 text-center">
            <p className="text-sm text-slate-600">
              <span className="font-medium text-slate-900">{signupId}</span>님, 회원가입이 완료됐어요.
            </p>
            <button
              onClick={handleLoginAfterSignup}
              className="w-full cursor-pointer rounded-lg bg-slate-900 py-2.5 text-sm font-medium text-white hover:bg-slate-800"
            >
              시작하기
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
