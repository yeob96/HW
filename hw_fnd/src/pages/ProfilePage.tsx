import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { login as verifyPassword } from '../api/client'
import { AiConnectSection } from '../components/AiConnectSection'
import { AuctionFavoriteList } from '../components/AuctionFavoriteList'
import { MemberInfoEditor } from '../components/MemberInfoEditor'
import type { ProfileNotice } from '../components/PendingSocialLinker'
import { SellerSection } from '../components/platform/SellerSection'
import { SafetySection } from '../components/safety/SafetySection'
import { LegalLinks } from '../components/safety/TermsConsent'
import { SocialLinkSection } from '../components/SocialLinkSection'
import { SOCIAL_NAMES } from '../utils/pendingSocial'
import { missingProfileFields } from '../utils/profileFields'
import { useAuthStore, useCurrentUser } from '../store/authStore'
import { pass } from '../store/findStore'
import { AUTH_REQUIRED_MESSAGE, useUiStore } from '../store/uiStore'

const inputClass =
  'w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 outline-none focus:border-slate-400'

type Tab = 'profile' | 'info' | 'seller' | 'safety' | 'auctions' | 'ai'

const TABS: { key: Tab; label: string }[] = [
  { key: 'profile', label: '기본 정보' },
  { key: 'info', label: '청약·임대 정보' },
  { key: 'seller', label: '판매자' },
  { key: 'safety', label: '차단·신고' },
  { key: 'auctions', label: '관심 공매' },
  { key: 'ai', label: '연결한 AI' },
]

/** 비밀번호를 다시 묻는 탭 — 개인 정보를 고치거나 보는 곳 */
const LOCKED: readonly Tab[] = ['profile', 'info']

function NoticeBanner({ notice, missing }: { notice?: ProfileNotice; missing: string[] }) {
  const name = (p: string) => SOCIAL_NAMES[p as keyof typeof SOCIAL_NAMES] ?? p
  if (notice?.kind === 'error') return <p className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-600">{notice.text}</p>
  if (notice?.kind === 'linked')
    return (
      <p className="mt-4 rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-700">
        {name(notice.provider)} 계정을 연결했어요. 이제 연결된 어느 버튼으로 로그인해도 이 계정으로 들어와요.
      </p>
    )
  if (notice?.kind === 'welcome')
    return (
      <p className="mt-4 rounded-lg bg-emerald-50 px-3 py-2 text-xs leading-relaxed break-keep text-emerald-700">
        {name(notice.provider)} 계정으로 가입했어요. 소셜에서는 로그인에 필요한 정보(닉네임{missing.includes('이메일') ? '' : '·이메일'})만 받았어요.
        {missing.length > 0 && <> {missing.join('·')}은(는) 비워 뒀어요 — 지금 아래에서 채우거나 나중에 언제든 회원정보 수정에서 고칠 수 있어요.</>}
      </p>
    )
  return null
}

export function ProfilePage() {
  const navigate = useNavigate()
  const location = useLocation()
  const notice = (location.state as { notice?: ProfileNotice } | null)?.notice
  const user = useCurrentUser()
  const updateProfile = useAuthStore((s) => s.updateProfile)
  const deleteAccount = useAuthStore((s) => s.deleteAccount)
  const logout = useAuthStore((s) => s.logout)
  const toggleLikeAuction = useAuthStore((s) => s.toggleLikeAuction)
  const dropLikeAuction = (id: string) => {
    toggleLikeAuction(id)
    pass('AUCTION', id) // 한 번 좋아요했던 것이 추천에 다시 나오지 않게
  }
  const openAuthModal = useUiStore((s) => s.openAuthModal)

  // 탭은 주소(?tab=)에 — 계정 메뉴의 '판매자 등록' 이나 공고 상세의 '판정 기록 남기기' 가 바로 그 탭을 연다
  const [params, setParams] = useSearchParams()
  const wanted = params.get('tab')
  // 'AI 연결' 은 서버에서 켠 때만 (꺼져 있으면 me.aiAccess 가 false)
  const tabs = TABS.filter((x) => x.key !== 'ai' || user?.aiAccess)
  const activeTab: Tab = tabs.find((x) => x.key === wanted)?.key ?? 'profile'
  const setActiveTab = (tab: Tab) => setParams(tab === 'profile' ? {} : { tab }, { replace: true })
  // 휴대폰에서는 탭 줄이 옆으로 넘친다 — 열린 탭이 보이게 밀어 둔다 (세로 위치는 그대로)
  const tabRow = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const row = tabRow.current
    const on = row?.querySelector<HTMLElement>('[aria-current]')
    if (row && on) row.scrollLeft = on.offsetLeft - row.offsetLeft - (row.clientWidth - on.offsetWidth) / 2
  }, [activeTab, tabs.length])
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

  // 이 화면에서 로그아웃·탈퇴하면 홈으로. 처음부터 로그아웃 상태로 들어오면 아래에서 로그인 안내를 보여 준다
  const [wasLoggedIn, setWasLoggedIn] = useState(!!user)
  if (user && !wasLoggedIn) setWasLoggedIn(true)
  useEffect(() => {
    if (!user && wasLoggedIn) navigate('/', { replace: true })
  }, [user, wasLoggedIn, navigate])

  // 회원 정보가 바뀌면(처음 받을 때·저장한 뒤) 입력칸을 그 값으로 — 그리는 중에 바로 맞춘다
  const userKey = user ? `${user.email ?? ''}|${user.phone ?? ''}|${user.address ?? ''}` : null
  const [prevUserKey, setPrevUserKey] = useState<string | null>(null)
  if (user && userKey !== prevUserKey) {
    setPrevUserKey(userKey)
    setEmail(user.email ?? '')
    setPhone(user.phone ?? '')
    setAddress(user.address ?? '')
  }

  if (!user) {
    if (wasLoggedIn) return null
    return (
      <div className="mx-auto max-w-xl px-6 py-20 text-center">
        <h1 className="text-lg font-semibold text-slate-900">회원정보 수정</h1>
        <p className="mt-2 text-sm text-slate-500">회원정보를 보려면 로그인이 필요합니다.</p>
        <button
          onClick={() => openAuthModal(AUTH_REQUIRED_MESSAGE)}
          className="mt-4 cursor-pointer rounded-lg btn-accent px-4 py-2 text-sm font-medium"
        >
          로그인
        </button>
      </div>
    )
  }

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
    <div className="mx-auto max-w-2xl px-4 py-6 sm:px-6 sm:py-10">
      <h1 className="text-lg font-semibold text-slate-900">회원정보 수정</h1>
      <NoticeBanner notice={notice} missing={missingProfileFields(user)} />

      <div ref={tabRow} className="mt-6 flex gap-4 overflow-x-auto border-b border-slate-100 [scrollbar-width:none]">
        {tabs.map((tab) => (
          <button
            key={tab.key}
            onClick={() => setActiveTab(tab.key)}
            aria-current={activeTab === tab.key ? 'page' : undefined}
            className={[
              'cursor-pointer border-b-2 px-1 py-2 text-sm font-medium whitespace-nowrap transition-colors',
              activeTab === tab.key
                ? 'border-orange-500 text-orange-700'
                : 'border-transparent text-slate-400 hover:text-slate-600',
            ].join(' ')}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {LOCKED.includes(activeTab) && !isUnlocked ? (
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
          {activeTab === 'profile' && (
            <>
              <SocialLinkSection user={user} />
              <div className="mt-6 space-y-3 rounded-lg border border-slate-200 p-4">
                <p className="text-sm font-medium text-slate-700">
                  <span className="text-slate-900">{user.id}</span> 님
                </p>
                {missingProfileFields(user).length > 0 && (
                  <p className="rounded-md bg-amber-50 px-2.5 py-1.5 text-xs text-amber-700">
                    비어 있는 정보: {missingProfileFields(user).join('·')} — 채워 두면 연락·알림에 쓸 수 있어요 (선택)
                  </p>
                )}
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

          {activeTab === 'seller' && <SellerSection />}

          {activeTab === 'safety' && <SafetySection />}

          {activeTab === 'auctions' && <AuctionFavoriteList ids={user.likedAuctionIds} onRemove={dropLikeAuction} />}

          {activeTab === 'ai' && <AiConnectSection />}
        </>
      )}
      <LegalLinks className="mt-10 justify-center" />
    </div>
  )
}
