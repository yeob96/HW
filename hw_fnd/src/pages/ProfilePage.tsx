import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { login as verifyPassword } from '../api/client'
import { AuctionFavoriteList } from '../components/AuctionFavoriteList'
import { MemberInfoEditor } from '../components/MemberInfoEditor'
import { SocialLinkSection } from '../components/SocialLinkSection'
import { useAuthStore, useCurrentUser } from '../store/authStore'

const inputClass =
  'w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 outline-none focus:border-slate-400'

type Tab = 'profile' | 'info' | 'auctions'

const TABS: { key: Tab; label: string }[] = [
  { key: 'profile', label: '회원정보 수정' },
  { key: 'info', label: '추가 정보 (임대·분양)' },
  { key: 'auctions', label: '관심 공매 물건' },
]

export function ProfilePage() {
  const navigate = useNavigate()
  const user = useCurrentUser()
  const updateProfile = useAuthStore((s) => s.updateProfile)
  const deleteAccount = useAuthStore((s) => s.deleteAccount)
  const logout = useAuthStore((s) => s.logout)
  const toggleLikeAuction = useAuthStore((s) => s.toggleLikeAuction)

  const [activeTab, setActiveTab] = useState<Tab>('profile')
  const [unlocked, setUnlocked] = useState(false)
  const [gatePassword, setGatePassword] = useState('')
  const [gateError, setGateError] = useState('')

  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [address, setAddress] = useState('')
  const [saveMessage, setSaveMessage] = useState('')
  const [saveError, setSaveError] = useState('')

  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const [deleteError, setDeleteError] = useState('')

  useEffect(() => {
    if (!user) navigate('/', { replace: true })
  }, [user, navigate])

  // 회원 정보가 바뀌면(처음 받을 때·저장한 뒤) 입력칸을 그 값으로 — 그리는 중에 바로 맞춘다
  const userKey = user ? `${user.email ?? ''}|${user.phone ?? ''}|${user.address ?? ''}` : null
  const [prevUserKey, setPrevUserKey] = useState<string | null>(null)
  if (user && userKey !== prevUserKey) {
    setPrevUserKey(userKey)
    setEmail(user.email ?? '')
    setPhone(user.phone ?? '')
    setAddress(user.address ?? '')
  }

  if (!user) return null

  // 소셜로만 가입한 회원은 비밀번호가 없다 — 토큰으로 이미 본인 확인이 됐으므로 바로 연다
  const isUnlocked = unlocked || !user.hasPassword

  const handleUnlock = async () => {
    setGateError('')
    try {
      await verifyPassword({ loginId: user.loginId ?? '', password: gatePassword })
      setUnlocked(true)
    } catch {
      setGateError('비밀번호가 일치하지 않아요.')
    }
  }

  const handleSave = async () => {
    setSaveMessage('')
    setSaveError('')
    const result = await updateProfile(gatePassword, {
      email: email.trim(),
      phone: phone.trim(),
      address: address.trim(),
    })
    if (!result.ok) {
      setSaveError(result.error)
      return
    }
    setSaveMessage('저장했어요.')
  }

  const handleDelete = async () => {
    setDeleteError('')
    const result = await deleteAccount(gatePassword)
    if (!result.ok) {
      setDeleteError(result.error)
      return
    }
    navigate('/', { replace: true })
  }

  return (
    <div className={`mx-auto px-6 py-10 ${activeTab === 'info' ? 'max-w-3xl' : 'max-w-lg'}`}>
      <h1 className="text-lg font-semibold text-slate-900">회원정보 수정</h1>

      {!isUnlocked ? (
        <div className="mt-6 space-y-3 rounded-lg border border-slate-200 p-4">
          <p className="text-sm text-slate-500">계속하려면 비밀번호를 다시 입력해주세요.</p>
          <input
            className={inputClass}
            type="password"
            placeholder="비밀번호"
            value={gatePassword}
            onChange={(e) => setGatePassword(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleUnlock()}
          />
          {gateError && <p className="text-xs text-red-500">{gateError}</p>}
          <button
            onClick={handleUnlock}
            className="w-full cursor-pointer rounded-lg bg-slate-900 py-2.5 text-sm font-medium text-white hover:bg-slate-800"
          >
            확인
          </button>
        </div>
      ) : (
        <>
          <div className="mt-6 flex gap-4 border-b border-slate-100">
            {TABS.map((tab) => (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key)}
                className={[
                  '-mb-px cursor-pointer border-b-2 px-1 py-2 text-sm font-medium transition-colors',
                  activeTab === tab.key
                    ? 'border-emerald-600 text-emerald-700'
                    : 'border-transparent text-slate-400 hover:text-slate-600',
                ].join(' ')}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {activeTab === 'profile' && (
            <>
              <SocialLinkSection user={user} />
              <div className="mt-6 space-y-3 rounded-lg border border-slate-200 p-4">
                <p className="text-sm font-medium text-slate-700">
                  <span className="text-slate-900">{user.id}</span> 님
                </p>
                <div>
                  <label className="mb-1 block text-xs text-slate-500">이메일</label>
                  <input
                    className={inputClass}
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-500">전화번호</label>
                  <input className={inputClass} value={phone} onChange={(e) => setPhone(e.target.value)} />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-500">주소</label>
                  <input className={inputClass} value={address} onChange={(e) => setAddress(e.target.value)} />
                </div>
                {saveMessage && <p className="text-xs text-emerald-600">{saveMessage}</p>}
                {saveError && <p className="text-xs text-red-500">{saveError}</p>}
                <button
                  onClick={handleSave}
                  className="w-full cursor-pointer rounded-lg bg-slate-900 py-2.5 text-sm font-medium text-white hover:bg-slate-800"
                >
                  저장
                </button>
              </div>

              <div className="mt-6 flex items-center justify-between">
                <button
                  onClick={() => {
                    logout()
                    navigate('/')
                  }}
                  className="cursor-pointer text-sm text-slate-500 hover:text-slate-700"
                >
                  로그아웃
                </button>

                {!confirmingDelete ? (
                  <button
                    onClick={() => setConfirmingDelete(true)}
                    className="cursor-pointer text-sm text-red-500 hover:text-red-600"
                  >
                    회원 탈퇴
                  </button>
                ) : (
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-slate-500">정말 탈퇴하시겠어요?</span>
                    <button
                      onClick={handleDelete}
                      className="cursor-pointer rounded-lg bg-red-500 px-2.5 py-1 text-xs font-medium text-white hover:bg-red-600"
                    >
                      탈퇴
                    </button>
                    <button
                      onClick={() => setConfirmingDelete(false)}
                      className="cursor-pointer rounded-lg border border-slate-200 px-2.5 py-1 text-xs text-slate-500 hover:border-slate-300"
                    >
                      취소
                    </button>
                  </div>
                )}
              </div>
              {deleteError && <p className="mt-2 text-right text-xs text-red-500">{deleteError}</p>}
            </>
          )}

          {activeTab === 'info' && <MemberInfoEditor />}

          {activeTab === 'auctions' && <AuctionFavoriteList ids={user.likedAuctionIds} onRemove={toggleLikeAuction} />}
        </>
      )}
    </div>
  )
}
