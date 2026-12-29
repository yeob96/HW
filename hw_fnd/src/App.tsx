import { useEffect } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { AppHeader } from './components/AppHeader'
import { AuthModal } from './components/AuthModal'
import { PendingSocialLinker } from './components/PendingSocialLinker'
import { SellerChatPrompt } from './components/SellerChatPrompt'
import { GuideDialog } from './components/journey/GuideDialog'
import { AccountNotices } from './components/safety/AccountNotices'
import { SafetyDialogs } from './components/safety/SafetyDialogs'
import { AiConnectPage } from './pages/AiConnectPage'
import { AlertsPage } from './pages/AlertsPage'
import { AnalysisPage } from './pages/AnalysisPage'
import { AptMapPage } from './pages/AptMapPage'
import { AssetPage } from './pages/AssetPage'
import { AuthCallbackPage } from './pages/AuthCallbackPage'
import { BrokerReviewPage } from './pages/BrokerReviewPage'
import { ComplexDetailPage } from './pages/ComplexDetailPage'
import { CustomersPage } from './pages/CustomersPage'
import { FavoritesPage } from './pages/FavoritesPage'
import { FindHome, FindPage } from './pages/FindPage'
import { HealthPage } from './pages/HealthPage'
import { InquiriesPage } from './pages/InquiriesPage'
import { InvestPage } from './pages/InvestPage'
import { ReadyPage } from './pages/ReadyPage'
import { JevSearchPage } from './pages/JevSearchPage'
import { LegalPage } from './pages/LegalPage'
import { ListingDetailPage } from './pages/ListingDetailPage'
import { ListingFormPage } from './pages/ListingFormPage'
import { ListingsPage } from './pages/ListingsPage'
import { StudioPage } from './pages/StudioPage'
import { NotFoundPage } from './pages/NotFoundPage'
import { OnbidDetailPage } from './pages/OnbidDetailPage'
import { OnbidListPage } from './pages/OnbidListPage'
import { PresaleDetailPage } from './pages/PresaleDetailPage'
import { PresalePage } from './pages/PresalePage'
import { RentalDetailPage } from './pages/RentalDetailPage'
import { RentalNoticePage } from './pages/RentalNoticePage'
import { ProfilePage } from './pages/ProfilePage'
import { ReportReviewPage } from './pages/ReportReviewPage'
import { SellPage } from './pages/SellPage'
import { TestPage } from './pages/TestPage'
import { VisitStatsPage } from './pages/VisitStatsPage'
import { useAuthStore } from './store/authStore'
import { useMode } from './store/mode'
import { useUiStore } from './store/uiStore'
import { HOME_OF } from './utils/menus'
import { useVisitLog } from './utils/useVisitLog'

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

/** 첫 화면 — 쓰던 화면(구매자·판매자)의 처음으로 */
function Home() {
  return <Navigate to={HOME_OF[useMode()]} replace />
}

function App() {
  const refreshMe = useAuthStore((s) => s.refreshMe)
  useEffect(() => {
    void refreshMe()
  }, [refreshMe])
  useVisitLog()

  const authModalOpen = useUiStore((s) => s.authModalOpen)
  const authModalMessage = useUiStore((s) => s.authModalMessage)
  const closeAuthModal = useUiStore((s) => s.closeAuthModal)

  return (
    <>
      <AppHeader />
      <ScrollToTop />
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/find" element={<FindHome />} />
        <Route path="/find/:kind" element={<FindPage />} />
        <Route path="/asset" element={<AssetPage />} />
        <Route path="/sell" element={<SellPage />} />
        <Route path="/customers" element={<CustomersPage />} />
        <Route path="/admin" element={<Navigate to="/admin/visits" replace />} />
        <Route path="/admin/visits" element={<VisitStatsPage />} />
        <Route path="/admin/brokers" element={<BrokerReviewPage />} />
        <Route path="/admin/reports" element={<ReportReviewPage />} />
        <Route path="/legal/:doc" element={<LegalPage />} />
        {/* 예전 주소 */}
        <Route path="/buy" element={<Navigate to="/find" replace />} />
        <Route path="/broker" element={<Navigate to="/profile?tab=seller" replace />} />
        <Route path="/purpose" element={<Navigate to="/find" replace />} />
        <Route path="/invest" element={<InvestPage />} />
        <Route path="/ready/:kind" element={<ReadyPage />} />
        <Route path="/listings" element={<ListingsPage />} />
        <Route path="/studio" element={<StudioPage />} />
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
        <Route path="/ai/connect" element={<AiConnectPage />} />
        <Route path="/profile" element={<ProfilePage />} />
        <Route path="/alerts" element={<AlertsPage />} />
        <Route path="/analysis" element={<AnalysisPage />} />
        <Route path="/health" element={<HealthPage />} />
        <Route path="/TEST" element={<TestPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
      <AuthModal open={authModalOpen} onClose={closeAuthModal} message={authModalMessage} />
      <PendingSocialLinker />
      <SellerChatPrompt />
      <SafetyDialogs />
      <AccountNotices />
      <GuideDialog />
    </>
  )
}

export default App
