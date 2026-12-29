import { AnimatePresence } from 'framer-motion'
import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useAuthStore } from '../../store/authStore'
import { useLang } from '../../store/langStore'
import { useUiStore } from '../../store/uiStore'
import { GUIDES, type GuideKey, guideKeys, guideMayOpen } from '../../utils/guide'
import { NavIcon } from '../NavIcon'
import { Sheet } from '../safety/Sheet'
import { StepMark } from './JourneyBar'

/**
 * 이용 가이드 — 처음 로그인한 계정에 한 번 저절로 뜨고, 설정·계정 메뉴의 '이용 가이드'로 다시 연다.
 * 약관 동의와 이용 정지 안내가 먼저다
 */
export function GuideDialog() {
  const me = useAuthStore((s) => s.me)
  const asked = useUiStore((s) => s.guideOpen)
  const { pathname } = useLocation()
  const first = me != null && me.guided === false && me.termsAgreed !== false && !me.stop && guideMayOpen(pathname)
  return <AnimatePresence>{(asked || first) && <Guide key="guide" closable={asked} />}</AnimatePresence>
}

/** closable: 스스로 연 것이면 바깥을 눌러도 닫힌다. 처음 저절로 뜬 것은 잘못 눌러 사라지지 않게 '가이드 생략' 으로만 */
function Guide({ closable }: { closable: boolean }) {
  const navigate = useNavigate()
  const markGuided = useAuthStore((s) => s.markGuided)
  const { closeGuide, pointJourney } = useUiStore.getState()
  const { lang, choose } = useLang()
  const [picked, setPicked] = useState<GuideKey | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  // 화면이 바뀌면 그 제목부터 읽히게
  useEffect(() => heading.current?.focus(), [picked])

  const finish = () => {
    closeGuide()
    void markGuided()
  }
  const guide = picked && GUIDES[picked]

  return (
    <Sheet label="이용 가이드" onClose={closable ? finish : undefined}>
      <div className="flex min-h-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center gap-1 px-3">
          {guide ? (
            <button type="button" onClick={() => setPicked(null)} className="flex h-10 cursor-pointer items-center gap-1 rounded-lg px-2 text-sm font-medium text-neutral-600 hover:bg-neutral-500/10 dark:text-neutral-300">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="m15 6-6 6 6 6" />
              </svg>
              다른 목적 고르기
            </button>
          ) : (
            <button type="button" translate="no" lang={lang === 'ko' ? 'en' : 'ko'} onClick={() => choose(lang === 'ko' ? 'en' : 'ko')} className="flex h-10 cursor-pointer items-center rounded-lg px-2 text-sm font-medium text-neutral-600 hover:bg-neutral-500/10 dark:text-neutral-300">
              {lang === 'ko' ? 'View in English' : '한국어로 보기'}
            </button>
          )}
          <button type="button" onClick={finish} className="ml-auto h-10 cursor-pointer rounded-lg px-3 text-sm font-semibold text-neutral-600 hover:bg-neutral-500/10 dark:text-neutral-300">
            {closable ? '닫기' : '가이드 생략'}
          </button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5 sm:px-6">
          <h2 ref={heading} tabIndex={-1} className="text-xl font-bold break-keep outline-none">
            {guide ? guide.label : '무엇을 하러 오셨어요?'}
          </h2>
          <p className="mt-1 text-sm break-keep text-neutral-500 dark:text-neutral-400">{guide ? '이 순서대로 진행돼요. 지금 몇 번째인지는 늘 화면 위에 보여요.' : '하나를 고르면 처음부터 끝까지 어떤 순서로 하면 되는지 보여 드려요.'}</p>
          {guide ? (
            <ol className="mt-5">
              {guide.steps.map((s, i) => (
                <li key={s.label} className="relative flex gap-3 pb-5 last:pb-0">
                  {i < guide.steps.length - 1 && <span aria-hidden className="absolute top-8 bottom-1 left-3.5 w-px -translate-x-1/2 bg-neutral-200 dark:bg-neutral-700" />}
                  <StepMark big n={i + 1} state={i === 0 ? 'now' : 'ahead'} />
                  <div className="min-w-0 pt-0.5">
                    <p className="font-semibold">{s.label}</p>
                    <p className="mt-0.5 text-sm leading-relaxed break-keep text-neutral-600 dark:text-neutral-300">{s.about}</p>
                  </div>
                </li>
              ))}
            </ol>
          ) : (
            <div className="mt-5 grid grid-cols-2 gap-2.5">
              {guideKeys(lang === 'en').map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setPicked(key)}
                  className="group flex min-h-24 first:col-span-2 cursor-pointer flex-col items-start justify-between gap-3 rounded-2xl border border-neutral-200 p-4 text-left transition-colors hover:border-orange-500 dark:border-neutral-700 dark:hover:border-orange-400"
                >
                  <span className="text-orange-600 dark:text-orange-400">
                    <NavIcon name={GUIDES[key].icon} size={24} />
                  </span>
                  <span>
                    <span className="block text-[15px] font-bold">{GUIDES[key].label}</span>
                    <span className="mt-0.5 block text-xs text-neutral-500 dark:text-neutral-400">{GUIDES[key].note}</span>
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
        {guide && (
          <div className="shrink-0 border-t border-neutral-100 p-4 dark:border-neutral-800">
            <button
              type="button"
              onClick={() => {
                finish()
                pointJourney()
                navigate(guide.start.to)
              }}
              className="btn-accent h-12 w-full cursor-pointer rounded-xl text-[15px] font-bold"
            >
              {guide.start.label}
            </button>
          </div>
        )}
      </div>
    </Sheet>
  )
}
