import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { AuthModal } from './components/AuthModal'
import { NavIcon, type NavIconName } from './components/NavIcon'
import { AuctionDetailPage } from './pages/AuctionDetailPage'
import { AuctionListPage } from './pages/AuctionListPage'
import { AlertsPage } from './pages/AlertsPage'
import { AnalysisPage } from './pages/AnalysisPage'
import { AptMapPage } from './pages/AptMapPage'
import { AuthCallbackPage } from './pages/AuthCallbackPage'
import { ComplexDetailPage } from './pages/ComplexDetailPage'
import { HealthPage } from './pages/HealthPage'
import { InputPage } from './pages/InputPage'
import { JevSearchPage } from './pages/JevSearchPage'
import { OnbidDetailPage } from './pages/OnbidDetailPage'
import { OnbidListPage } from './pages/OnbidListPage'
import { PresalePage } from './pages/PresalePage'
import { ProfilePage } from './pages/ProfilePage'
import { RegionDetailPage } from './pages/RegionDetailPage'
import { ResultsPage } from './pages/ResultsPage'
import { TestPage } from './pages/TestPage'
import { useAuthStore, useCurrentUser } from './store/authStore'
import { isDarkReady, useThemeStore } from './store/themeStore'
import { useUiStore } from './store/uiStore'

/** 상단 메뉴 — 아이콘만 보이고 마우스를 올리면 이름이 뜬다 */
const NAV_MENUS: Array<{ to: string; label: string; icon: NavIconName }> = [
  { to: '/', label: '아파트 시세', icon: 'apt' },
  { to: '/jev', label: 'JEV 검색', icon: 'jev' },
  { to: '/presale', label: '분양', icon: 'presale' },
  { to: '/auction', label: '공매·경매', icon: 'auction' },
  { to: '/analysis', label: 'AI 등기분석', icon: 'analysis' },
  { to: '/alerts', label: '알림', icon: 'alerts' },
]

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
        className="cursor-pointer rounded-lg px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:text-neutral-200 dark:hover:bg-neutral-800"
      >
        {user.id}님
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
 * 다크 모드 — 다크 스타일을 갖춘 화면에서만 <html class="dark"> 를 붙이고 전환 버튼을 보여준다.
 * 다른 화면은 다크 스타일이 없어 늘 라이트로 둔다.
 */
function ThemeToggle() {
  const { pathname } = useLocation()
  const theme = useThemeStore((s) => s.theme)
  const toggle = useThemeStore((s) => s.toggle)
  const ready = isDarkReady(pathname)

  useEffect(() => {
    document.documentElement.classList.toggle('dark', ready && theme === 'dark')
  }, [ready, theme])

  if (!ready) return null
  const dark = theme === 'dark'
  return (
    <button
      onClick={toggle}
      aria-label={dark ? '라이트 모드로' : '다크 모드로'}
      title={dark ? '라이트 모드로' : '다크 모드로'}
      className="cursor-pointer rounded-lg p-2 text-slate-500 hover:bg-slate-50 hover:text-slate-800 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
    >
      {dark ? (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
        </svg>
      ) : (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
        </svg>
      )}
    </button>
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
  const refreshMe = useAuthStore((s) => s.refreshMe)
  useEffect(() => {
    void refreshMe()
  }, [refreshMe])

  const authModalOpen = useUiStore((s) => s.authModalOpen)
  const authModalMessage = useUiStore((s) => s.authModalMessage)
  const closeAuthModal = useUiStore((s) => s.closeAuthModal)

  return (
    <>
      <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-3 py-3 sm:px-6 dark:border-neutral-800 dark:bg-neutral-900">
        <div className="flex min-w-0 items-center gap-2 sm:gap-5">
          <Link to="/" className="text-base font-bold tracking-tight text-slate-900 hover:text-slate-700 dark:text-neutral-100">
            HW
          </Link>
          <nav className="flex items-center sm:gap-1">
            {NAV_MENUS.map((menu) => (
              <NavLink
                key={menu.to}
                to={menu.to}
                end={menu.to === '/'}
                aria-label={menu.label}
                className={({ isActive }) =>
                  [
                    'group relative rounded-lg p-1.5 transition-colors sm:p-2',
                    isActive
                      ? 'text-orange-600 dark:text-orange-400'
                      : 'text-neutral-500 hover:bg-neutral-100 hover:text-neutral-800 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100',
                  ].join(' ')
                }
              >
                <NavIcon name={menu.icon} />
                {/* 마우스를 올리면 메뉴 이름 */}
                <span
                  role="tooltip"
                  className="pointer-events-none absolute top-full left-1/2 z-50 mt-1.5 -translate-x-1/2 rounded-md bg-neutral-900 px-2 py-1 text-xs font-medium whitespace-nowrap text-white opacity-0 shadow transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 dark:bg-neutral-100 dark:text-neutral-900"
                >
                  {menu.label}
                </span>
              </NavLink>
            ))}
          </nav>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <ThemeToggle />
          <AuthArea />
        </div>
      </div>
      <ScrollToTop />
      <Routes>
        <Route path="/" element={<AptMapPage />} />
        <Route path="/apt/:id" element={<ComplexDetailPage />} />
        <Route path="/jev" element={<JevSearchPage />} />
        <Route path="/presale" element={<PresalePage />} />
        <Route path="/auction" element={<OnbidListPage />} />
        <Route path="/auction/:id" element={<OnbidDetailPage />} />
        <Route path="/auth/callback" element={<AuthCallbackPage />} />
        {/* 예전 목업 화면 (지역 찾기·법원경매). 실데이터 화면으로 대체되어 메뉴에서는 뺐다 */}
        <Route path="/legacy/region" element={<InputPage />} />
        <Route path="/results" element={<ResultsPage />} />
        <Route path="/results/:dongCode" element={<RegionDetailPage />} />
        <Route path="/legacy/auction" element={<AuctionListPage />} />
        <Route path="/legacy/auction/:id" element={<AuctionDetailPage />} />
        <Route path="/profile" element={<ProfilePage />} />
        <Route path="/alerts" element={<AlertsPage />} />
        <Route path="/analysis" element={<AnalysisPage />} />
        <Route path="/health" element={<HealthPage />} />
        <Route path="/TEST" element={<TestPage />} />
      </Routes>
      <AuthModal open={authModalOpen} onClose={closeAuthModal} message={authModalMessage} />
    </>
  )
}

export default App
