import { type ReactNode, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { type SocialProvider, fetchSocialProviders, signupPendingSocial, socialLoginUrl } from '../api/client'
import { useAuthStore } from '../store/authStore'
import { AI_CONNECT_PATH, rememberAiConnect } from '../utils/aiConnect'
import { markSocialTry, readLastLogin, saveLastLogin } from '../utils/lastLogin'
import { useConsent } from '../utils/useConsent'
import { SOCIAL_NAMES, clearPendingSocial, readPendingSocial } from '../utils/pendingSocial'
import type { ProfileNotice } from './PendingSocialLinker'
import { LegalLinks, TermsConsent } from './safety/TermsConsent'

/** 간편 로그인 아이콘 — 동그라미 안에 각 서비스 표시. 보이는 순서는 SOCIAL_ORDER */
const SOCIAL_STYLE: Record<SocialProvider, { name: string; circle: string; icon: ReactNode }> = {
  kakao: {
    name: '카카오',
    circle: 'bg-[#FEE500]',
    icon: (
      <svg viewBox="0 0 24 24" className="size-7" aria-hidden>
        <path fill="#3C1E1E" d="M12 3.5C6.75 3.5 2.5 6.86 2.5 11c0 2.67 1.77 5.01 4.43 6.34l-.9 3.29c-.08.29.25.52.5.35l3.93-2.6c.5.06 1.01.09 1.54.09 5.25 0 9.5-3.36 9.5-7.47S17.25 3.5 12 3.5z" />
      </svg>
    ),
  },
  google: {
    name: '구글',
    // 다크 모드에서도 흰 동그라미 (bg-white 는 다크 모드가 어둡게 바꾼다)
    circle: 'border border-slate-200 bg-[#ffffff]',
    icon: (
      <svg viewBox="0 0 48 48" className="size-7" aria-hidden>
        <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
        <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
        <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
        <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
      </svg>
    ),
  },
  naver: {
    name: '네이버',
    circle: 'bg-[#03C75A]',
    icon: (
      <svg viewBox="0 0 24 24" className="size-5" aria-hidden>
        <path fill="#fff" d="M16.27 12.84 7.46 0H0v24h7.73V11.16L16.54 24H24V0h-7.73z" />
      </svg>
    ),
  },
}
/** 간편 로그인 순서 — 카카오, 구글, 네이버 */
const SOCIAL_ORDER: SocialProvider[] = ['kakao', 'google', 'naver']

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
  /** 마지막으로 로그인한 방법 (쿠키) — 그릴 때마다 읽는다 (쿠키 한 줄이라 가볍다) */
  const lastLogin = open ? readLastLogin() : null

  const [loginId, setLoginId] = useState('')
  const [loginPassword, setLoginPassword] = useState('')

  const [signupId, setSignupId] = useState('')
  const [signupPassword, setSignupPassword] = useState('')
  const [signupPasswordConfirm, setSignupPasswordConfirm] = useState('')
  const [signupEmail, setSignupEmail] = useState('')
  const [signupPhone, setSignupPhone] = useState('')
  const [signupAddress, setSignupAddress] = useState('')
  const consent = useConsent()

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
      consent.setOn([])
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
    saveLastLogin('id')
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
    if (!consent.all) {
      setError('약관에 모두 동의해야 가입할 수 있어요.')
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
              placeholder="이메일 (선택)"
              value={signupEmail}
              onChange={(e) => setSignupEmail(e.target.value)}
            />
            <input
              className={inputClass}
              placeholder="전화번호 (선택)"
              value={signupPhone}
              onChange={(e) => setSignupPhone(e.target.value)}
            />
            <input
              className={inputClass}
              placeholder="주소 (선택)"
              value={signupAddress}
              onChange={(e) => setSignupAddress(e.target.value)}
            />
            <p className="text-xs text-slate-400">아이디는 영문 소문자·숫자·밑줄 4~20자, 비밀번호는 8자 이상</p>
            <TermsConsent consent={consent} />
            {error && <p role="alert" className="text-xs text-red-500">{error}</p>}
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
                  // AI 연결을 허락하던 중이면 그 화면에 그대로
                  if (window.location.pathname !== AI_CONNECT_PATH) navigate('/profile', { state: { notice: { kind: 'welcome', provider: pending.provider } satisfies ProfileNotice } })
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
              {mode === 'login' ? '간편 로그인' : '간편 회원가입 — 약관은 들어온 뒤에 물어볼게요'}
            </p>
            {providers === null ? null : providers.length === 0 ? (
              <p className="text-center text-xs text-slate-400">
                소셜 로그인은 백엔드에 네이버·구글·카카오 키를 넣으면 켜져요 (docs/setup-keys.md)
              </p>
            ) : (
              // 동그란 아이콘 셋을 가로로 (카카오·구글·네이버). 마지막으로 로그인한 소셜에는 주황 '최근 로그인'
              <div className="grid grid-cols-3 gap-2 pt-3">
                {/* 연결을 기다리는 소셜은 빼고 — 다시 누르면 같은 안내로 돌아온다 */}
                {SOCIAL_ORDER.filter((p) => providers.includes(p) && p !== pending?.provider).map((p) => {
                  const recent = lastLogin === p
                  return (
                    <a
                      key={p}
                      href={socialLoginUrl(p)}
                      onClick={() => {
                        markSocialTry(p)
                        // AI 연결 허락 화면에서 떠나면 로그인하고 그리로 돌아온다
                        rememberAiConnect(window.location.pathname, window.location.search)
                      }}
                      aria-label={`${SOCIAL_STYLE[p].name}로 ${mode === 'login' ? '로그인' : '가입하기'}${recent ? ' (최근 로그인)' : ''}`}
                      className={[
                        'relative flex flex-col items-center gap-1.5 rounded-2xl border py-3 transition-colors',
                        recent ? 'border-orange-500 ring-1 ring-orange-500' : 'border-slate-200 hover:border-slate-300 hover:bg-slate-50',
                      ].join(' ')}
                    >
                      {recent && (
                        <span className="absolute -top-2.5 left-1/2 -translate-x-1/2 rounded-md bg-orange-500 px-1.5 py-0.5 text-[10px] leading-3 font-semibold whitespace-nowrap text-white shadow-sm after:absolute after:top-full after:left-1/2 after:-translate-x-1/2 after:border-4 after:border-transparent after:border-t-orange-500">
                          최근 로그인
                        </span>
                      )}
                      <span className={['flex size-12 items-center justify-center rounded-full', SOCIAL_STYLE[p].circle].join(' ')}>{SOCIAL_STYLE[p].icon}</span>
                      <span className="text-xs font-medium text-slate-700">{SOCIAL_STYLE[p].name}</span>
                    </a>
                  )
                })}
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

        {mode !== 'signupDone' && <LegalLinks className="mt-4 justify-center" />}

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
