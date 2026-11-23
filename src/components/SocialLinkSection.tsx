import { useEffect, useState } from 'react'
import { type SocialProvider, fetchSocialProviders, startSocialLink } from '../api/client'
import { type CurrentUser, useAuthStore } from '../store/authStore'

const ALL: { key: SocialProvider; label: string }[] = [
  { key: 'naver', label: '네이버' },
  { key: 'google', label: '구글' },
  { key: 'kakao', label: '카카오' },
]

const inputClass =
  'w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 outline-none focus:border-slate-400'

/** 회원정보 화면의 "계정 연동" — 네이버·구글·카카오 연결/해제, 소셜 전용 회원의 아이디 만들기 */
export function SocialLinkSection({ user }: { user: CurrentUser }) {
  const unlinkSocial = useAuthStore((s) => s.unlinkSocial)
  const createCredentials = useAuthStore((s) => s.createCredentials)
  const [enabled, setEnabled] = useState<SocialProvider[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [newId, setNewId] = useState('')
  const [newPassword, setNewPassword] = useState('')

  useEffect(() => {
    fetchSocialProviders()
      .then(setEnabled)
      .catch(() => setEnabled([]))
  }, [])

  const link = async (provider: SocialProvider) => {
    setError('')
    setBusy(provider)
    try {
      await startSocialLink(provider)
    } catch (err) {
      setError(err instanceof Error ? err.message : '연동을 시작하지 못했어요.')
      setBusy(null)
    }
  }

  const unlink = async (provider: SocialProvider) => {
    setError('')
    setBusy(provider)
    const result = await unlinkSocial(provider)
    setBusy(null)
    if (!result.ok) setError(result.error)
  }

  const makeCredentials = async () => {
    setError('')
    setBusy('credentials')
    const result = await createCredentials(newId.trim(), newPassword)
    setBusy(null)
    if (!result.ok) setError(result.error)
  }

  return (
    <div className="mt-6 space-y-3 rounded-lg border border-slate-200 p-4">
      <p className="text-sm font-medium text-slate-700">계정 연동</p>
      <ul className="space-y-2">
        {ALL.map(({ key, label }) => {
          const linked = user.socialAccounts.find((a) => a.provider === key)
          const available = enabled.includes(key)
          return (
            <li key={key} className="flex items-center justify-between text-sm">
              <div>
                <span className="font-medium text-slate-800">{label}</span>
                <span className="ml-2 text-xs text-slate-400">
                  {linked ? `연결됨 ${linked.nickname ?? linked.email ?? ''}` : available ? '연결 안 됨' : '서버 키 미설정'}
                </span>
              </div>
              {linked ? (
                <button
                  onClick={() => unlink(key)}
                  disabled={busy !== null}
                  className="cursor-pointer rounded-lg border border-slate-200 px-3 py-1 text-xs text-slate-600 hover:border-slate-300 disabled:opacity-50"
                >
                  해제
                </button>
              ) : (
                <button
                  onClick={() => link(key)}
                  disabled={!available || busy !== null}
                  className="cursor-pointer rounded-lg bg-slate-900 px-3 py-1 text-xs text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  연결
                </button>
              )}
            </li>
          )
        })}
      </ul>

      {!user.hasPassword && (
        <div className="space-y-2 border-t border-slate-100 pt-3">
          <p className="text-xs text-slate-500">
            소셜 계정으로만 가입했어요. 아이디·비밀번호를 만들면 소셜 연결을 해제해도 로그인할 수 있어요.
          </p>
          <input className={inputClass} placeholder="아이디" value={newId} onChange={(e) => setNewId(e.target.value)} />
          <input
            className={inputClass}
            type="password"
            placeholder="비밀번호 (8자 이상)"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
          />
          <button
            onClick={makeCredentials}
            disabled={busy !== null}
            className="w-full cursor-pointer rounded-lg bg-slate-900 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
          >
            아이디 만들기
          </button>
        </div>
      )}
      {error && <p className="text-xs text-red-500">{error}</p>}
    </div>
  )
}
