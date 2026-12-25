import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { AuthModal } from './components/AuthModal'
import { NavIcon } from './components/NavIcon'
import { PendingSocialLinker } from './components/PendingSocialLinker'
import { PurposeMenu } from './components/PurposeMenu'
import { ThemeMenu } from './components/ThemeMenu'
import { AlertsPage } from './pages/AlertsPage'
import { AnalysisPage } from './pages/AnalysisPage'
import { AptMapPage } from './pages/AptMapPage'
import { AssetPage } from './pages/AssetPage'
import { AuthCallbackPage } from './pages/AuthCallbackPage'
import { BrokerPage } from './pages/BrokerPage'
import { BuyPage } from './pages/BuyPage'
import { ComplexDetailPage } from './pages/ComplexDetailPage'
import { FavoritesPage } from './pages/FavoritesPage'
import { HealthPage } from './pages/HealthPage'
import { InquiriesPage } from './pages/InquiriesPage'
import { InvestPage } from './pages/InvestPage'
import { JevSearchPage } from './pages/JevSearchPage'
import { ListingDetailPage } from './pages/ListingDetailPage'
import { ListingFormPage } from './pages/ListingFormPage'
import { ListingsPage } from './pages/ListingsPage'
import { NotFoundPage } from './pages/NotFoundPage'
import { OnbidDetailPage } from './pages/OnbidDetailPage'
import { OnbidListPage } from './pages/OnbidListPage'
import { PresaleDetailPage } from './pages/PresaleDetailPage'
import { PresalePage } from './pages/PresalePage'
import { RentalDetailPage } from './pages/RentalDetailPage'
import { RentalNoticePage } from './pages/RentalNoticePage'
import { ProfilePage } from './pages/ProfilePage'
import { HomePage, PurposePage } from './pages/PurposePage'
import { SellPage } from './pages/SellPage'
import { TestPage } from './pages/TestPage'
import { useAuthStore, useCurrentUser } from './store/authStore'
import { usePurpose } from './store/purposeStore'
import { useUiStore } from './store/uiStore'
import { missingProfileFields } from './utils/profileFields'
import { MENUS, menusOf } from './utils/purpose'

function AuthArea() {
  const navigate = useNavigate()
  const user = useCurrentUser()
  const logout = useAuthStore((s) => s.logout)
  const openAuthModal = useUiStore((s) => s.openAuthModal)
  const [menuOpen, setMenuOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!menuOpen) return
    const onClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false)
    }
    window.addEventListener('mousedown', onClickOutside)
    return () => window.removeEventListener('mousedown', onClickOutside)
  }, [menuOpen])

  const missing = user ? missingProfileFields(user) : []

  if (!user) {
    return (
      <button
        onClick={() => openAuthModal()}
        className="cursor-pointer rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-medium whitespace-nowrap text-slate-600 hover:border-slate-300 dark:border-neutral-700 dark:text-neutral-300 dark:hover:border-neutral-500"
      >
        로그인
      </button>
    )
  }

  return (
    <div ref={menuRef} className="relative">
      <button
        onClick={() => setMenuOpen((v) => !v)}
        className="max-w-40 cursor-pointer truncate whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:text-neutral-200 dark:hover:bg-neutral-800"
      >
        {user.id}님
        {missing.length > 0 && <span className="ml-1 inline-block h-1.5 w-1.5 rounded-full bg-orange-500 align-middle" title={`비어 있는 회원정보: ${missing.join('·')}`} />}
      </button>
      {menuOpen && (
        <div className="absolute right-0 z-50 mt-1 w-40 overflow-hidden rounded-lg border border-slate-200 bg-white py-1 shadow-lg">
          <button
            onClick={() => {
              setMenuOpen(false)
              navigate('/profile')
            }}
            className="block w-full cursor-pointer px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50"
          >
            회원정보 수정
            {missing.length > 0 && <span className="mt-0.5 block text-[11px] text-orange-600">{missing.join('·')} 채우기</span>}
          </button>
          <button
            onClick={() => {
              setMenuOpen(false)
              logout()
              navigate('/')
            }}
            className="block w-full cursor-pointer px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50"
          >
            로그아웃
          </button>
        </div>
      )}
    </div>
  )
}

/**
 * 라우트가 바뀌면 맨 위부터 보여준다.
 * 목록 아래쪽 카드를 눌러 상세로 들어가면 스크롤 위치가 그대로 남아
 * 상세 페이지가 중간부터 보이는 문제를 막는다.
 */
function ScrollToTop() {
  const { pathname } = useLocation()

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])

  return null
}

function App() {
  // 상단 메뉴 — 목적마다 다르다. 아이콘만 보이고 마우스를 올리면 이름이 뜬다
  const menus = menusOf(usePurpose())
  const refreshMe = useAuthStore((s) => s.refreshMe)
  useEffect(() => {
    void refreshMe()
  }, [refreshMe])

  const authModalOpen = useUiStore((s) => s.authModalOpen)
  const authModalMessage = useUiStore((s) => s.authModalMessage)
  const closeAuthModal = useUiStore((s) => s.closeAuthModal)

  return (
    <>
      {/* 위 메뉴 줄은 지도 위 창들(단지 창 z-60·검색창 z-70)보다 위 — 테마·계정 메뉴가 그 아래로 깔리지 않게. 사진·신고 창(z-100)부터는 이 줄을 덮는다 */}
      <div className="relative z-[80] flex flex-wrap items-center gap-x-2 border-b border-slate-100 px-3 pt-3 pb-1.5 sm:flex-nowrap sm:gap-x-5 sm:px-6 sm:pb-3 dark:border-neutral-800 dark:bg-neutral-900">
        <div className="flex min-w-0 items-center gap-2 sm:gap-5">
          <Link to="/" className="text-base font-bold tracking-tight text-slate-900 hover:text-slate-700 dark:text-neutral-100">
            HW
          </Link>
          <PurposeMenu />
        </div>
        {/* 좁은 화면에서는 아랫줄로 내려 아이콘 밑에 이름을 붙인다 (손가락으로는 이름을 띄울 수 없다). 넘치면 옆으로 민다 */}
        <nav className="order-last mt-1.5 flex w-full min-w-0 items-center overflow-x-auto [scrollbar-width:none] sm:order-none sm:mt-0 sm:w-auto sm:gap-1 sm:overflow-visible">
          {menus.map((key) => (
            <NavLink
              key={key}
              to={MENUS[key].to}
              aria-label={MENUS[key].label}
              className={({ isActive }) =>
                [
                  'group relative flex min-w-14 flex-auto shrink-0 flex-col items-center gap-0.5 rounded-lg px-2 py-1.5 transition-colors sm:min-w-0 sm:flex-none sm:p-2',
                  isActive
                    ? 'text-orange-600 dark:text-orange-400'
                    : 'text-neutral-500 hover:bg-neutral-100 hover:text-neutral-800 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100',
                ].join(' ')
              }
            >
              <NavIcon name={key} />
              <span className="text-[11px] whitespace-nowrap sm:hidden">{MENUS[key].label}</span>
              {/* 마우스를 올리면 메뉴 이름 */}
              <span
                role="tooltip"
                className="pointer-events-none absolute top-full left-1/2 z-50 mt-1.5 hidden -translate-x-1/2 rounded-md bg-neutral-900 px-2 py-1 text-xs font-medium whitespace-nowrap text-white opacity-0 shadow transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 sm:block dark:bg-neutral-100 dark:text-neutral-900"
              >
                {MENUS[key].label}
              </span>
            </NavLink>
          ))}
        </nav>
        <div className="ml-auto flex shrink-0 items-center gap-1">
          <ThemeMenu />
          <AuthArea />
        </div>
      </div>
      <ScrollToTop />
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/purpose" element={<PurposePage />} />
        <Route path="/asset" element={<AssetPage />} />
        <Route path="/buy" element={<BuyPage />} />
        <Route path="/sell" element={<SellPage />} />
        <Route path="/broker" element={<BrokerPage />} />
        <Route path="/invest" element={<InvestPage />} />
        <Route path="/listings" element={<ListingsPage />} />
        <Route path="/listings/new" element={<ListingFormPage />} />
        <Route path="/listings/:id" element={<ListingDetailPage />} />
        <Route path="/listings/:id/edit" element={<ListingFormPage />} />
        <Route path="/inquiries" element={<InquiriesPage />} />
        <Route path="/inquiries/:id" element={<InquiriesPage />} />
        <Route path="/apt" element={<AptMapPage />} />
        <Route path="/apt/:id" element={<ComplexDetailPage />} />
        <Route path="/jev" element={<JevSearchPage />} />
        <Route path="/rental" element={<RentalNoticePage />} />
        <Route path="/rental/:id" element={<RentalDetailPage />} />
        <Route path="/presale" element={<PresalePage />} />
        <Route path="/presale/:id" element={<PresaleDetailPage />} />
        <Route path="/auction" element={<OnbidListPage />} />
        <Route path="/auction/:id" element={<OnbidDetailPage />} />
        <Route path="/favorites" element={<FavoritesPage />} />
        <Route path="/auth/callback" element={<AuthCallbackPage />} />
        <Route path="/profile" element={<ProfilePage />} />
        <Route path="/alerts" element={<AlertsPage />} />
        <Route path="/analysis" element={<AnalysisPage />} />
        <Route path="/health" element={<HealthPage />} />
        <Route path="/TEST" element={<TestPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
      <AuthModal open={authModalOpen} onClose={closeAuthModal} message={authModalMessage} />
      <PendingSocialLinker />
    </>
  )
}

export default App
