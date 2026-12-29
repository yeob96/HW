import type { Lang } from '../store/langStore.ts'

/**
 * 사람이 쓴 글 옮기기 — 브라우저에 든 번역기(크롬 138 이상 PC)를 쓴다. 글이 기기 밖으로 나가지 않는다.
 * 번역기가 없는 브라우저에서는 구글 번역을 새 창으로 여는 주소를 준다 (글이 구글로 가므로 단추에 그렇게 적는다).
 */

interface OnDevice {
  availability(pair: { sourceLanguage: Lang; targetLanguage: Lang }): Promise<string>
  create(pair: { sourceLanguage: Lang; targetLanguage: Lang }): Promise<{ translate(text: string): Promise<string> }>
}
const onDevice = () => (globalThis as { Translator?: OnDevice }).Translator

const HANGUL = /[가-힣]/

/** 글이 쓰인 말 — 한글이 하나라도 있으면 한국어. 글자가 없으면(숫자·그림) 없음 */
export function textLang(text: string): Lang | null {
  if (HANGUL.test(text)) return 'ko'
  return /[a-z]{2,}.*[a-z]{2,}/is.test(text) ? 'en' : null
}

/** 화면 언어로 옮겨 볼 만한 글인가 */
export const worthTranslating = (text: string, lang: Lang) => {
  const from = textLang(text)
  return from != null && from !== lang
}

/** 이 브라우저에서 바로 옮길 수 있는가 */
export async function canTranslateHere(from: Lang, to: Lang): Promise<boolean> {
  try {
    return ((await onDevice()?.availability({ sourceLanguage: from, targetLanguage: to })) ?? 'unavailable') !== 'unavailable'
  } catch {
    return false
  }
}

const made = new Map<string, ReturnType<OnDevice['create']>>()
/** 누른 자리에서 부른다 — 처음에는 브라우저가 번역기를 내려받느라 조금 걸린다 */
export async function translateHere(text: string, from: Lang, to: Lang): Promise<string> {
  const api = onDevice()
  if (!api) throw new Error('no translator')
  const key = `${from}>${to}`
  if (!made.has(key)) {
    const making = api.create({ sourceLanguage: from, targetLanguage: to })
    making.catch(() => made.delete(key))
    made.set(key, making)
  }
  const translator = await made.get(key)!
  // 줄은 줄대로 — 한꺼번에 넣으면 줄바꿈이 사라진다
  const lines: string[] = []
  for (const l of text.split('\n')) lines.push(l.trim() ? await translator.translate(l) : l)
  return lines.join('\n')
}

export const googleTranslateUrl = (text: string, to: Lang) => `https://translate.google.com/?sl=auto&tl=${to}&op=translate&text=${encodeURIComponent(text.slice(0, 1500))}`
