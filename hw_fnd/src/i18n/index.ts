import { useLangStore } from '../store/langStore'

/**
 * 영어 모드 켜기 — 앱을 그리기 전에 한 번 부른다 (main.tsx). 한국어면 아무것도 하지 않고 사전도 받지 않는다.
 * 언어를 바꾸면 화면을 새로 연다: 지도 글자까지 한꺼번에 바뀌고, 바꾸던 중간 상태가 남지 않는다
 */
export async function startLanguage() {
  useLangStore.subscribe((now, before) => {
    if ((now.choice ?? 'ko') !== (before.choice ?? 'ko')) window.location.reload()
  })
  if (useLangStore.getState().choice !== 'en') return
  const [{ EN }, { NAMES }, { createTranslator }, { translateDom }] = await Promise.all([import('./en'), import('./names'), import('./translate'), import('./dom')])
  document.documentElement.lang = 'en'
  const missed = new Set<string>()
  /** 소리 나는 대로만 옮긴 말 — 뜻이 있는 낱말이 섞였는지 개발할 때 훑어본다 */
  const named = new Map<string, string>()
  const translate = createTranslator({ phrases: EN, names: NAMES }, (text) => missed.add(text), import.meta.env.DEV ? (text, shown) => named.set(text, shown) : undefined)
  if (import.meta.env.DEV) Object.assign(window, { hwMissed: missed, hwNamed: named })
  setTextTranslator(translate)
  document.title = translate(document.title) ?? document.title
  translateDom(document.body, translate)
}

let toEnglish: ((text: string) => string | null) | null = null
const setTextTranslator = (t: typeof toEnglish) => (toEnglish = t)

/** 화면 요소가 아닌 곳(지도 캔버스의 글자)에 쓸 말 — 한국어면 그대로 */
export const shown = (text: string) => toEnglish?.(text) ?? text
