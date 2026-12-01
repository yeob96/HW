import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export type Theme = 'light' | 'dark'

/**
 * 화면 테마. 처음에는 OS 설정(prefers-color-scheme)을 따르고, 한 번 바꾸면 그 값을 기억한다.
 *
 * 다크 모드는 아직 일부 화면만 지원한다({@link DARK_READY_ROUTES}). 나머지 화면은 다크 스타일이 없어
 * 글자가 안 보이므로 늘 라이트로 보여준다.
 */
interface ThemeState {
  theme: Theme
  toggle: () => void
}

function systemTheme(): Theme {
  try {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  } catch {
    return 'light'
  }
}

export const useThemeStore = create<ThemeState>()(
  persist(
    (set) => ({
      theme: systemTheme(),
      toggle: () => set((s) => ({ theme: s.theme === 'dark' ? 'light' : 'dark' })),
    }),
    { name: 'hw-theme' },
  ),
)

/** 다크 모드 스타일을 갖춘 화면 (경로 앞부분) */
export const DARK_READY_ROUTES = ['/auction']

export function isDarkReady(pathname: string): boolean {
  return DARK_READY_ROUTES.some((p) => pathname === p)
}
