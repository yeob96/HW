import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export type Lang = 'ko' | 'en'

interface LangState {
  /** 한 번도 고르지 않았으면 null — 한국어로 보인다 */
  choice: Lang | null
  choose: (lang: Lang) => void
}

/** 화면 언어 — 이 브라우저에 남는다. 로그인하지 않아도 바꿀 수 있다 */
export const useLangStore = create<LangState>()(
  persist(
    (set) => ({
      choice: null,
      choose: (choice) => set({ choice }),
    }),
    { name: 'hw-lang' },
  ),
)

export function useLang() {
  const lang = useLangStore((s) => s.choice ?? 'ko')
  const choose = useLangStore((s) => s.choose)
  return { lang, choose }
}

/** 화면 밖(금액·날짜 쓰기)에서 */
export const isEnglish = () => useLangStore.getState().choice === 'en'
