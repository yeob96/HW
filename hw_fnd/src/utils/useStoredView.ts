import { useState } from 'react'

/** 카드 · 갤러리(달력) · 목록 · 지도 보기 */
export type View = 'card' | 'calendar' | 'list' | 'map'

/** 보기 방식을 브라우저에 기억한다 (화면마다 key 를 따로) */
export function useStoredView(key: string, allowed: readonly View[] = ['card', 'list', 'map']): [View, (v: View) => void] {
  const [view, setView] = useState<View>(() => {
    try {
      const saved = localStorage.getItem(key) as View | null
      return saved && allowed.includes(saved) ? saved : allowed[0]
    } catch {
      return allowed[0]
    }
  })
  const change = (v: View) => {
    setView(v)
    try {
      localStorage.setItem(key, v)
    } catch {
      // 저장이 막혀 있어도 화면은 그대로 바뀐다
    }
  }
  return [view, change]
}
