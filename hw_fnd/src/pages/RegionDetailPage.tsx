import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { BannerAdPlaceholder } from '../components/BannerAdPlaceholder'
import { MapPlaceholder } from '../components/MapPlaceholder'
import { TransactionTable } from '../components/TransactionTable'
import { ALL_PROPERTY_TYPES, PROPERTY_TYPE_STYLES } from '../data/dealTypeRanges'
import { filterTransactions, generateTransactions } from '../data/mockTransactions'
import { useAuthStore, useCurrentUser } from '../store/authStore'
import { useSearchStore } from '../store/searchStore'
import { AUTH_REQUIRED_MESSAGE, useUiStore } from '../store/uiStore'
import type { PropertyType } from '../types'
import { formatManwon } from '../utils/format'

const EMPTY_IDS: string[] = []

export function RegionDetailPage() {
  const { dongCode } = useParams<{ dongCode: string }>()
  const navigate = useNavigate()
  const workplace = useSearchStore((s) => s.workplace)
  const commuteMode = useSearchStore((s) => s.commuteMode)
  const activeDealType = useSearchStore((s) => s.activeDealType)
  const budgets = useSearchStore((s) => s.budgets)
  const resultsByType = useSearchStore((s) => s.resultsByType)
  const hasSearched = useSearchStore((s) => s.hasSearched)
  const getRegionResult = useSearchStore((s) => s.getRegionResult)

  const region = dongCode ? getRegionResult(dongCode) : undefined
  const [activePropertyType, setActivePropertyType] = useState<PropertyType | '전체'>('전체')
  const [confirmingExclude, setConfirmingExclude] = useState(false)

  const user = useCurrentUser()
  const toggleLike = useAuthStore((s) => s.toggleLike)
  const toggleDislike = useAuthStore((s) => s.toggleDislike)
  const toggleLikeTransaction = useAuthStore((s) => s.toggleLikeTransaction)
  const toggleDislikeTransaction = useAuthStore((s) => s.toggleDislikeTransaction)
  const openAuthModal = useUiStore((s) => s.openAuthModal)
  const requireAuth = (fn: () => void) => () => {
    if (!user) {
      openAuthModal(AUTH_REQUIRED_MESSAGE)
      return
    }
    fn()
  }

  useEffect(() => {
    if (!hasSearched) navigate('/', { replace: true })
    else if (!region) navigate('/results', { replace: true })
  }, [hasSearched, region, navigate])

  // 동네나 거래 종류가 바뀌면 매물 종류 탭을 처음으로 — 그리는 중에 바로 맞춘다
  const viewKey = `${dongCode}|${activeDealType}`
  const [prevViewKey, setPrevViewKey] = useState(viewKey)
  if (viewKey !== prevViewKey) {
    setPrevViewKey(viewKey)
    setActivePropertyType('전체')
  }

  const budget = budgets[activeDealType]
  const transactions = useMemo(
    () => (region ? filterTransactions(generateTransactions(region, activeDealType, 40), budget) : []),
    [region, activeDealType, budget],
  )
  const dislikedTransactionIds = user?.dislikedTransactionIds ?? EMPTY_IDS
  const likedTransactionIds = user?.likedTransactionIds ?? EMPTY_IDS
  const filteredTransactions = useMemo(() => {
    // 좋아요 매물은 맨 위로, 싫어요 매물은 맨 아래로, 나머지는 그대로 둔다
    const rank = (id: string) => (likedTransactionIds.includes(id) ? -1 : dislikedTransactionIds.includes(id) ? 1 : 0)
    return transactions
      .filter((t) => activePropertyType === '전체' || t.propertyType === activePropertyType)
      .slice()
      .sort((a, b) => rank(a.id) - rank(b.id))
  }, [transactions, activePropertyType, dislikedTransactionIds, likedTransactionIds])

  if (!region) return null

  const priceLabel =
    activeDealType === '매매'
      ? formatManwon(region.avgPrice)
      : activeDealType === '전세'
        ? formatManwon(region.avgDeposit)
        : `${formatManwon(region.avgDeposit)} / 월 ${region.avgMonthlyRent.toLocaleString()}만원`

  return (
    <div className="flex min-h-screen flex-col">
      <header className="shrink-0 border-b border-slate-100 px-6 py-4">
        <div className="mx-auto flex max-w-6xl items-center gap-3">
          <button
            onClick={() => navigate('/results')}
            aria-label="목록으로 돌아가기"
            className="cursor-pointer rounded-lg border border-slate-200 px-3 py-1.5 text-sm text-slate-600 hover:border-slate-300"
          >
            ← <span className="hidden sm:inline">목록</span>
          </button>
          <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700">
            {activeDealType}
          </span>
          <h1 className="flex items-center gap-1.5 text-lg font-semibold text-slate-900">
            {region.regionName}
            <button
              onClick={requireAuth(() => toggleLike(region.dongCode))}
              aria-label={user?.likedDongCodes.includes(region.dongCode) ? '좋아요 취소' : '좋아요'}
              className="cursor-pointer text-base leading-none"
            >
              {user?.likedDongCodes.includes(region.dongCode) ? (
                <span className="text-red-500">♥</span>
              ) : (
                <span className="text-slate-300 hover:text-slate-400">♡</span>
              )}
            </button>
          </h1>
          <div className="ml-auto flex items-center gap-1.5">
            {user?.dislikedDongCodes.includes(region.dongCode) ? (
              <button
                onClick={requireAuth(() => toggleDislike(region.dongCode))}
                className="cursor-pointer rounded-full border border-blue-600 bg-blue-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-blue-700"
              >
                제외 해제
              </button>
            ) : (
              <button
                onClick={requireAuth(() => setConfirmingExclude(true))}
                className="cursor-pointer rounded-full border border-blue-600 bg-white px-2.5 py-1 text-xs font-medium text-blue-600 hover:bg-blue-50"
              >
                <span className="sm:hidden">제외</span>
                <span className="hidden sm:inline">해당지역 검색 제외 하기</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {confirmingExclude && (
        <div
          className="fixed inset-0 z-[1000] flex items-center justify-center bg-slate-900/40 px-4"
          onClick={() => setConfirmingExclude(false)}
        >
          <div className="w-full max-w-xs rounded-2xl bg-white p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <p className="text-sm text-slate-700">해당 지역을 검색 제외 대상에 추가합니다.</p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                onClick={() => setConfirmingExclude(false)}
                className="cursor-pointer rounded-lg border border-slate-200 px-3 py-1.5 text-sm text-slate-600 hover:border-slate-300"
              >
                취소
              </button>
              <button
                onClick={() => {
                  toggleDislike(region.dongCode)
                  setConfirmingExclude(false)
                  navigate('/results')
                }}
                className="cursor-pointer rounded-lg bg-red-500 px-3 py-1.5 text-sm font-medium text-white hover:bg-red-600"
              >
                확인
              </button>
            </div>
          </div>
        </div>
      )}

      <main className="mx-auto grid w-full max-w-6xl flex-1 grid-cols-1 content-start gap-6 px-6 py-6 lg:grid-cols-5 lg:min-h-0">
        <div className="lg:col-span-2 lg:flex lg:flex-col lg:gap-6 lg:min-h-0 lg:overflow-y-auto">
          <div className="h-64 lg:h-64 lg:shrink-0">
            <MapPlaceholder
              workplace={workplace}
              regions={resultsByType[activeDealType] ?? []}
              selectedDongCode={region.dongCode}
              onSelect={(dc) => navigate(`/results/${dc}`)}
            />
          </div>

          <div className="mt-6 grid grid-cols-2 gap-3 lg:mt-0 lg:shrink-0">
            <div className="rounded-lg border border-slate-200 p-4">
              <p className="text-xs text-slate-400">평균 {activeDealType === '매매' ? '매매가' : activeDealType === '전세' ? '보증금' : '월세'}</p>
              <p className="mt-1 text-base font-semibold text-slate-900">{priceLabel}</p>
            </div>
            <div className="rounded-lg border border-slate-200 p-4">
              <p className="text-xs text-slate-400">최근 거래 건수</p>
              <p className="mt-1 text-base font-semibold text-slate-900">{region.transactionCount}건</p>
            </div>
            <div className="rounded-lg border border-slate-200 p-4">
              <p className="text-xs text-slate-400">{workplace.name}까지 ({commuteMode === 'transit' ? '대중교통' : '자차'})</p>
              <p className="mt-1 text-base font-semibold text-slate-900">{region.commuteMinutes}분</p>
            </div>
            <div className="rounded-lg border border-slate-200 p-4">
              <p className="text-xs text-slate-400">대중교통 / 자차</p>
              <p className="mt-1 text-base font-semibold text-slate-900">
                {region.transitMinutes}분 / {region.carMinutes}분
              </p>
            </div>
          </div>

          <div className="mt-6 lg:mt-0 lg:min-h-0 lg:flex-1">
            <BannerAdPlaceholder regionName={region.regionName} />
          </div>
        </div>

        <div className="mt-6 flex flex-col lg:col-span-3 lg:mt-0 lg:self-start">
          <h2 className="mb-3 shrink-0 text-sm font-medium text-slate-700">최근 실거래 내역</h2>
          <div className="mb-3 flex shrink-0 items-center gap-2 border-b border-slate-100 sm:gap-4">
            <button
              onClick={() => setActivePropertyType('전체')}
              className={[
                '-mb-px cursor-pointer whitespace-nowrap border-b-2 px-0.5 py-2 text-xs font-medium transition-colors sm:px-1 sm:text-sm',
                activePropertyType === '전체'
                  ? 'border-emerald-600 text-emerald-700'
                  : 'border-transparent text-slate-400 hover:text-slate-600',
              ].join(' ')}
            >
              전체
            </button>
            {ALL_PROPERTY_TYPES.map((pt) => (
              <button
                key={pt}
                onClick={() => setActivePropertyType(pt)}
                className={[
                  '-mb-px flex cursor-pointer items-center gap-1 whitespace-nowrap border-b-2 px-0.5 py-2 text-xs font-medium transition-colors sm:gap-1.5 sm:px-1 sm:text-sm',
                  activePropertyType === pt
                    ? 'border-emerald-600 text-emerald-700'
                    : 'border-transparent text-slate-400 hover:text-slate-600',
                ].join(' ')}
              >
                <span className={`h-2 w-2 shrink-0 rounded-full ${PROPERTY_TYPE_STYLES[pt].bg}`} />
                {pt}
              </button>
            ))}
          </div>
          <TransactionTable
            transactions={filteredTransactions}
            dealType={activeDealType}
            regionName={region.regionName}
            likedIds={user?.likedTransactionIds}
            dislikedIds={user?.dislikedTransactionIds}
            onToggleLike={user ? toggleLikeTransaction : undefined}
            onToggleDislike={user ? toggleDislikeTransaction : undefined}
            onRequireAuth={user ? undefined : () => openAuthModal(AUTH_REQUIRED_MESSAGE)}
          />
        </div>
      </main>
    </div>
  )
}
