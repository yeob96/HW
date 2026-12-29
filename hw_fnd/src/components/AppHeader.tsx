import { motion } from 'framer-motion'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuthStore, useCurrentUser } from '../store/authStore'
import { switchMode, useMode } from '../store/mode'
import { useUiStore } from '../store/uiStore'
import { useUnreadStore, useUnreadWatch } from '../store/unreadStore'
import { ADMIN_PAGES } from '../utils/adminPages'
import { journeyAt } from '../utils/journey'
import { HOME_OF, ICONS, MENUS, type MenuKey, TABS, menuAt } from '../utils/menus'
import { missingProfileFields } from '../utils/profileFields'
import { useDismiss } from '../utils/useDismiss'
import { useHeaderFit } from '../utils/useHeaderFit'
import { JourneyBar } from './journey/JourneyBar'
import { ModeSwitch } from './ModeSwitch'
import { NavIcon } from './NavIcon'
import { LegalLinks } from './safety/TermsConsent'
import { SettingsMenu } from './SettingsMenu'

const SELLER_ONLY = /^\/(sell|customers)\b/

/**
 * 맨 위 메뉴 줄 — 왼쪽에 구매자·판매자 바꾸기(판매자만), 가운데에 탭, 오른쪽에 관심·채팅·알림·설정·계정.
 * 창이 좁아지면 계정 이름 → 탭의 그림 순서로 빠지고, 그래도 모자라면 탭이 아랫줄로 내려가 폭을 고르게 나눈다 (useHeaderFit).
 * 그 아래 한 줄은 지금 몇 번째 단계인지 (JourneyBar)
 */
export function AppHeader() {
  const mode = useMode()
  const { pathname, search } = useLocation()
  const active = menuAt(pathname, mode)
  /** 위 메뉴는 지금 어느 목적의 흐름인지를 가리킨다 — 관심 비교·물어보기·계약 준비에서도 그 탭이 켜져 있다 */
  const activeTab = (mode === 'BUYER' && journeyAt(pathname, search)?.kind) || active
  const ref = useRef<HTMLDivElement>(null)
  useUnreadWatch(pathname)

  // 판매자에게만 있는 화면을 주소·알림으로 바로 열면 메뉴도 판매자 것으로. 단추로 화면을 바꾸는 중에는 주소가 뒤따라 바뀌므로 주소가 바뀔 때만 본다
  const canSwitch = useAuthStore((s) => s.me?.seller?.canSwitch ?? false)
  useEffect(() => {
    if (canSwitch && SELLER_ONLY.test(pathname)) void switchMode('SELLER')
  }, [pathname, canSwitch])

  useHeaderFit(ref)

  return (
    // 지도 위 창들(단지 창 z-60·검색창 z-70)보다 위 — 계정 메뉴가 그 아래로 깔리지 않게. 사진·신고 창(z-100)부터는 이 줄을 덮는다
    <header className="relative z-[80]">
    <div
      ref={ref}
      className="relative z-10 flex flex-wrap items-center gap-x-2 border-b border-neutral-100 bg-white px-3 pt-2.5 sm:px-5 bar:h-[57px] bar:flex-nowrap bar:gap-x-3 bar:pt-0 lg:bar:gap-x-4 lg:bar:px-6 dark:border-neutral-800 dark:bg-neutral-900"
    >
      <div className="flex shrink-0 items-center gap-2 lg:gap-4">
        <Link to={HOME_OF[mode]} aria-label="첫 화면" className="text-base font-bold tracking-tight text-neutral-900 hover:text-neutral-600 dark:text-neutral-100 dark:hover:text-neutral-300">
          HW
        </Link>
        <ModeSwitch />
      </div>
      <nav aria-label="메뉴" className="order-last mt-1.5 flex w-full min-w-0 bar:order-none bar:mt-0 bar:h-full bar:w-auto bar:shrink-0 lg:bar:gap-1">
        {TABS[mode].map((key) => (
          <Tab key={key} name={key} active={key === activeTab} />
        ))}
      </nav>
      <div className="ml-auto flex shrink-0 items-center gap-0.5">
        {ICONS[mode].map((key) => (
          <IconLink key={key} name={key} active={key === active} />
        ))}
        <SettingsMenu />
        <Account />
      </div>
    </div>
    <JourneyBar />
    </header>
  )
}

function Tab({ name, active }: { name: MenuKey; active: boolean }) {
  const chats = useUnreadStore((s) => (name === 'chat' ? s.chat : 0))
  return (
    <Link
      to={MENUS[name].to}
      aria-current={active ? 'page' : undefined}
      className={`relative flex flex-1 flex-col items-center justify-center gap-0.5 rounded-t-lg px-1 pt-1 pb-2 transition-colors bar:flex-none bar:flex-row bar:gap-1.5 bar:rounded-none bar:px-3 bar:py-0 ${
        active ? 'text-orange-600 dark:text-orange-400' : 'text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100'
      }`}
    >
      <span className="unpictured:hidden">
        <NavIcon name={name} size={18} />
      </span>
      <span className="text-[11px] font-medium whitespace-nowrap bar:text-sm bar:font-semibold">{MENUS[name].label}</span>
      {chats > 0 && <Count n={chats} className="absolute top-0 left-1/2 ml-1.5 bar:static bar:ml-0" />}
      {active && <motion.span layoutId="tab-line" transition={{ type: 'spring', stiffness: 520, damping: 42 }} className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-[#ea580c] bar:inset-x-3" />}
    </Link>
  )
}

function IconLink({ name, active }: { name: MenuKey; active: boolean }) {
  const count = useUnreadStore((s) => (name === 'chat' ? s.chat : name === 'alerts' ? s.alerts : 0))
  // 탭의 '채팅하기' 와 달리 여기서는 그림만 보여 이름을 짧게
  const label = name === 'chat' ? '채팅' : MENUS[name].label
  return (
    <Link
      to={MENUS[name].to}
      aria-label={count > 0 ? `${label} — 새 소식 ${count}개` : label}
      aria-current={active ? 'page' : undefined}
      className={`group relative rounded-lg p-2 transition-colors ${
        active ? 'text-orange-600 dark:text-orange-400' : 'text-neutral-500 hover:bg-neutral-100 hover:text-neutral-800 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100'
      }`}
    >
      <NavIcon name={name} size={18} />
      {count > 0 && <Count n={count} className="absolute top-0 right-0" />}
      <span
        role="tooltip"
        className="pointer-events-none absolute top-full left-1/2 z-50 mt-1.5 hidden -translate-x-1/2 rounded-md bg-neutral-900 px-2 py-1 text-xs font-medium whitespace-nowrap text-white opacity-0 shadow transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 sm:block dark:bg-neutral-100 dark:text-neutral-900"
      >
        {label}
      </span>
    </Link>
  )
}

function Count({ n, className }: { n: number; className: string }) {
  return <span className={`min-w-4 rounded-full bg-[#dc2626] px-1 text-center text-[10px] leading-4 font-bold text-white tabular-nums ${className}`}>{n > 99 ? '99+' : n}</span>
}

function Account() {
  const navigate = useNavigate()
  const user = useCurrentUser()
  const logout = useAuthStore((s) => s.logout)
  const openAuthModal = useUiStore((s) => s.openAuthModal)
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const close = useCallback(() => setOpen(false), [])
  useDismiss(open, ref, close)

  if (!user) {
    return (
      <button
        type="button"
        onClick={() => openAuthModal()}
        className="ml-1 cursor-pointer rounded-lg border border-neutral-200 px-3 py-1.5 text-sm font-medium whitespace-nowrap text-neutral-600 hover:border-neutral-300 dark:border-neutral-700 dark:text-neutral-300 dark:hover:border-neutral-500"
      >
        로그인
      </button>
    )
  }
  const missing = missingProfileFields(user)
  const seller = user.seller
  const items: { label: string; note?: string; run: () => void }[] = [
    { label: '회원정보 수정', note: missing.length > 0 ? `${missing.join('·')} 채우기` : undefined, run: () => navigate('/profile') },
    { label: '이용 가이드', run: () => useUiStore.getState().openGuide() },
    { label: seller ? '판매자 정보' : '판매자 등록', run: () => navigate('/profile?tab=seller') },
    { label: '차단·신고', note: user.stop ? '이용이 정지된 상태예요' : undefined, run: () => navigate('/profile?tab=safety') },
    ...(user.admin
      ? ADMIN_PAGES.map((p) => ({ label: `${p.label} (관리자)`, run: () => navigate(p.to) }))
      : []),
    {
      label: '로그아웃',
      run: () => {
        logout()
        navigate('/')
      },
    },
  ]
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`${user.id}님 메뉴`}
        className="relative flex cursor-pointer items-center gap-1.5 rounded-lg p-1 text-sm font-medium text-neutral-700 hover:bg-neutral-100 sm:px-2 dark:text-neutral-200 dark:hover:bg-neutral-800"
      >
        <span aria-hidden className="flex h-6.5 w-6.5 items-center justify-center rounded-full bg-orange-500/15 text-xs font-bold text-orange-700">
          {[...user.id][0]?.toUpperCase()}
        </span>
        <span className="hidden max-w-32 truncate roomy:block">{user.id}님</span>
        {missing.length > 0 && <span className="absolute top-0.5 right-0.5 h-1.5 w-1.5 rounded-full bg-orange-500" title={`비어 있는 회원정보: ${missing.join('·')}`} />}
      </button>
      {open && (
        <div role="menu" className="absolute right-0 z-50 mt-1 w-48 overflow-hidden rounded-xl border border-neutral-200 bg-white py-1 shadow-lg dark:border-neutral-700 dark:bg-neutral-900">
          <p className="truncate px-3 py-2 text-xs text-neutral-500 roomy:hidden dark:text-neutral-400">{user.id}님</p>
          {items.map((i) => (
            <button
              key={i.label}
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false)
                i.run()
              }}
              className="block w-full cursor-pointer px-3 py-2 text-left text-sm text-neutral-700 hover:bg-neutral-50 dark:text-neutral-200 dark:hover:bg-neutral-800"
            >
              {i.label}
              {i.note && <span className="mt-0.5 block text-[11px] text-orange-600 dark:text-orange-400">{i.note}</span>}
            </button>
          ))}
          <LegalLinks className="border-t border-neutral-100 px-3 pt-2.5 pb-1.5 dark:border-neutral-800" />
        </div>
      )}
    </div>
  )
}
