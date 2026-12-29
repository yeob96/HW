import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react'
import { type Lang, useLang, useLangStore } from '../store/langStore'
import { type Theme, useEffectiveTheme, useThemeStore } from '../store/themeStore'
import { useUiStore } from '../store/uiStore'
import { useDismiss } from '../utils/useDismiss'

const LANGS: readonly { value: Lang; label: string }[] = [
  { value: 'ko', label: '한국어' },
  { value: 'en', label: 'English' },
]
const THEMES: readonly { value: Theme | null; label: string }[] = [
  { value: 'light', label: '밝게' },
  { value: 'dark', label: '어둡게' },
  { value: null, label: '기기 설정' },
]

/**
 * 설정 — 언어와 화면 테마, 이용 가이드 다시 보기. 로그인하지 않아도 쓴다.
 * 한국어를 모르는 사람도 찾게 그림은 지구본, 언어 이름은 각자의 말로 쓴다.
 * <html class="dark"> 를 붙이고 떼는 일도 여기서 한다.
 */
export function SettingsMenu() {
  const { lang, choose } = useLang()
  // 한국어를 쓰지 않는 브라우저로 처음 온 사람에게만 한 번 — 저절로 영어로 바꾸지는 않는다 (검색 로봇이 영어 화면을 담아 가지 않게)
  const suggest = useLangStore((s) => s.choice == null) && !navigator.languages.some((l) => l.toLowerCase().startsWith('ko'))
  const theme = useThemeStore((s) => s.choice)
  const chooseTheme = useThemeStore((s) => s.choose)
  const effective = useEffectiveTheme()
  const openGuide = useUiStore((s) => s.openGuide)
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useDismiss(
    open,
    ref,
    useCallback(() => setOpen(false), []),
  )

  useEffect(() => {
    document.documentElement.classList.toggle('dark', effective === 'dark')
  }, [effective])

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label="설정 — 언어(Language)·화면 테마"
        className="group relative flex cursor-pointer rounded-lg p-2 text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-800 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <circle cx="12" cy="12" r="9" />
          <path d="M3 12h18M12 3c2.6 2.6 3.8 5.600 3.800 9s-1.200 6.400-3.800 9c-2.600-2.600-3.800-5.600-3.800-9S9.400 5.600 12 3z" />
        </svg>
        {!open && !suggest && (
          <span role="tooltip" className="pointer-events-none absolute top-full left-1/2 z-50 mt-1.5 hidden -translate-x-1/2 rounded-md bg-neutral-900 px-2 py-1 text-xs font-medium whitespace-nowrap text-white opacity-0 shadow transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 sm:block dark:bg-neutral-100 dark:text-neutral-900">
            설정
          </span>
        )}
      </button>
      {suggest && !open && (
        <div translate="no" lang="en" className="absolute top-full right-0 z-50 mt-1.5 flex items-center gap-1 rounded-xl bg-neutral-900 py-1 pr-1 pl-3 text-xs whitespace-nowrap text-white shadow-lg max-sm:fixed max-sm:top-14 max-sm:right-3 max-sm:mt-0">
          <button type="button" className="h-8 cursor-pointer font-semibold" onClick={() => choose('en')}>
            View in English
          </button>
          <button type="button" aria-label="Stay in Korean" className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-neutral-300 hover:text-white" onClick={() => choose('ko')}>
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden>
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>
      )}
      {open && (
        <div role="dialog" aria-label="설정" className="absolute right-0 z-50 mt-1 w-64 space-y-4 rounded-2xl border border-neutral-200 bg-white p-4 shadow-xl max-sm:fixed max-sm:top-14 max-sm:right-3 dark:border-neutral-700 dark:bg-neutral-900">
          <Group label="언어 · Language">
            {LANGS.map((l) => (
              <Option key={l.value} on={l.value === lang} onClick={() => choose(l.value)}>
                <span translate="no" lang={l.value}>
                  {l.label}
                </span>
              </Option>
            ))}
          </Group>
          <Group label="화면 테마">
            {THEMES.map((t) => (
              <Option key={t.label} on={t.value === theme} onClick={() => chooseTheme(t.value)}>
                {t.label}
              </Option>
            ))}
          </Group>
          <button
            type="button"
            onClick={() => {
              setOpen(false)
              openGuide()
            }}
            className="flex h-10 w-full cursor-pointer items-center justify-between rounded-xl border border-neutral-200 px-3 text-sm font-medium hover:border-neutral-400 dark:border-neutral-700 dark:hover:border-neutral-500"
          >
            이용 가이드
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="m9 6 6 6-6 6" />
            </svg>
          </button>
        </div>
      )}
    </div>
  )
}

function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="radiogroup" aria-label={label}>
      <p className="mb-1.5 text-xs font-semibold text-neutral-500 dark:text-neutral-400">{label}</p>
      <div className="flex rounded-xl bg-neutral-500/12 p-1">{children}</div>
    </div>
  )
}

function Option({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      onClick={onClick}
      className={`h-9 min-w-0 flex-1 cursor-pointer rounded-lg px-1 text-[13px] whitespace-nowrap transition-colors ${on ? 'bg-white font-bold text-orange-700 shadow-sm dark:bg-neutral-700 dark:text-orange-400' : 'font-medium text-neutral-600 hover:text-neutral-900 dark:text-neutral-300 dark:hover:text-white'}`}
    >
      {children}
    </button>
  )
}
