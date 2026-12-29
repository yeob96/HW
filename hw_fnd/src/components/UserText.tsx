import { useEffect, useState } from 'react'
import { useLang } from '../store/langStore'
import { canTranslateHere, googleTranslateUrl, textLang, translateHere, worthTranslating } from '../utils/translateText'

/**
 * 사람이 쓴 글(채팅·설명·이야기) — 영어 모드의 사전이 건드리지 않는다.
 * 화면 언어와 다른 말로 쓰였으면 '번역'을 붙인다. 영어로 온 채팅을 받은 한국인에게도 보인다.
 */
export function UserText({ text, className = '', light = false }: { text: string; className?: string; /** 진한 바탕 위 (내가 보낸 말풍선) */ light?: boolean }) {
  const { lang } = useLang()
  const [result, setResult] = useState<string | null>(null)
  const [shown, setShown] = useState(false)
  const [busy, setBusy] = useState(false)
  const [here, setHere] = useState(false)
  const offer = worthTranslating(text, lang)

  useEffect(() => {
    if (!offer) return
    let alive = true
    void canTranslateHere(textLang(text)!, lang).then((ok) => alive && setHere(ok))
    return () => {
      alive = false
    }
  }, [offer, text, lang])

  const press = async () => {
    if (result) return setShown((v) => !v)
    setBusy(true)
    try {
      setResult(await translateHere(text, textLang(text)!, lang))
      setShown(true)
    } catch {
      setHere(false)
    } finally {
      setBusy(false)
    }
  }
  const link = `mt-1 inline-block cursor-pointer text-[11px] font-medium underline underline-offset-2 ${light ? 'text-white/85' : 'text-neutral-500 dark:text-neutral-400'}`
  return (
    <span className="block">
      <span translate="no" className={`block break-keep break-words whitespace-pre-line ${className}`}>
        {shown && result ? result : text}
      </span>
      {offer &&
        (here ? (
          <button type="button" className={link} disabled={busy} onClick={() => void press()}>
            {busy ? '옮기는 중…' : shown ? '원문 보기' : '번역 보기'}
          </button>
        ) : (
          <a className={link} href={googleTranslateUrl(text, lang)} target="_blank" rel="noopener noreferrer">
            구글 번역으로 보기
          </a>
        ))}
    </span>
  )
}
