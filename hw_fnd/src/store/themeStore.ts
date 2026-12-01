import { useEffect, useState } from 'react'
import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export type Theme = 'light' | 'dark'

/**
 * 화면 테마. 우선순위는 1) 사용자가 고른 값 2) OS 설정(prefers-color-scheme).
 * 사용자가 "시스템 설정"을 고르면(choice = null) OS 설정이 바뀔 때 바로 따라간다.
 *
 * 다크 색은 src/dark-palette.css(회색·색상 변수를 바꿔 끼움)와 화면별 dark: 변형으로 칠한다.
 */
interface ThemeState {
  /** 사용자가 고른 테마. null 이면 시스템 설정을 따른다 */
  choice: Theme | null
  choose: (choice: Theme | null) => void
}

export const useThemeStore = create<ThemeState>()(
  persist(
    (set) => ({
      choice: null,
      choose: (choice) => set({ choice }),
    }),
    { name: 'hw-theme', version: 1, migrate: () => ({ choice: null }) },
  ),
)

const QUERY = '(prefers-color-scheme: dark)'

function systemTheme(): Theme {
  try {
    return window.matchMedia(QUERY).matches ? 'dark' : 'light'
  } catch {
    return 'light'
  }
}

/** OS 설정 — 바뀌면 다시 그린다 */
export function useSystemTheme(): Theme {
  const [theme, setTheme] = useState<Theme>(systemTheme)
  useEffect(() => {
    let media: MediaQueryList
    try {
      media = window.matchMedia(QUERY)
    } catch {
      return
    }
    const onChange = () => setTheme(media.matches ? 'dark' : 'light')
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [])
  return theme
}

/** 실제로 적용할 테마 — 사용자 선택이 있으면 그것, 없으면 OS 설정 */
export function useEffectiveTheme(): Theme {
  const choice = useThemeStore((s) => s.choice)
  const system = useSystemTheme()
  return choice ?? system
}
