import { Fragment, useEffect, useRef } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useAuthStore } from '../../store/authStore'
import { useFind } from '../../store/findStore'
import { useMode } from '../../store/mode'
import { useUiStore } from '../../store/uiStore'
import { useUnreadStore } from '../../store/unreadStore'
import { JOURNEYS, JOURNEY_FAVORITES, type JourneyStepId, journeyAt, stepAfter } from '../../utils/journey'
import type { FindKind } from '../../utils/menus'

/** 단계마다 이미 해 둔 것 — 조건을 정했는지, 관심이 몇 개인지, 읽지 않은 채팅 */
function useProgress(kind: FindKind): Partial<Record<JourneyStepId, { done?: boolean; count?: number; alert?: boolean }>> {
  const { wish } = useFind()
  const favorites = useAuthStore((s) => s.favorites)
  const chat = useUnreadStore((s) => s.chat)
  const kept = JOURNEY_FAVORITES[kind].reduce((n, t) => n + favorites[t].length, 0)
  return { wish: { done: wish != null }, keep: { done: kept > 0, count: kept }, talk: { count: chat, alert: true } }
}

/**
 * 위 메뉴 아래 한 줄 — 지금 어느 단계인지, 다음은 무엇인지. 어느 화면에서든 같은 자리라 길을 잃지 않는다.
 * 흐름에 들지 않는 화면(알림·회원정보·부동산 관리·판매자)에는 없다
 */
export function JourneyBar() {
  const { pathname, search } = useLocation()
  const mode = useMode()
  const at = mode === 'BUYER' ? journeyAt(pathname, search) : null
  return at && <Steps kind={at.kind} now={at.step} />
}

function Steps({ kind, now }: { kind: FindKind; now: JourneyStepId }) {
  const steps = JOURNEYS[kind]
  const progress = useProgress(kind)
  const index = steps.findIndex((s) => s.id === now)
  const next = stepAfter(kind, now)
  const pointed = useUiStore((s) => s.journeyPointed)
  const unpoint = useUiStore((s) => s.unpointJourney)
  const list = useRef<HTMLOListElement>(null)
  // 아주 좁은 화면에서는 옆으로 밀린다 — 지금 단계가 보이게
  useEffect(() => {
    const el = list.current?.querySelector<HTMLElement>('[aria-current]')
    if (el && list.current) list.current.scrollLeft = Math.max(0, el.offsetLeft - 48)
  }, [kind, now])

  return (
    <nav aria-label="진행 순서" className="relative flex h-10 items-center gap-4 border-b border-neutral-100 bg-white px-3 sm:px-5 lg:px-6 dark:border-neutral-800 dark:bg-neutral-900">
      <ol ref={list} className="relative flex min-w-0 flex-1 items-center gap-1 overflow-x-auto [scrollbar-width:none] max-sm:justify-between sm:gap-2 xl:flex-none">
        {steps.map((s, i) => {
          const current = s.id === now
          const { done, count = 0, alert } = progress[s.id] ?? {}
          return (
            <Fragment key={s.id}>
              {i > 0 && (
                <li aria-hidden className="shrink-0 text-neutral-300 dark:text-neutral-600">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                    <path d="m9 6 6 6-6 6" />
                  </svg>
                </li>
              )}
              <li className="shrink-0">
                <Link
                  to={s.to}
                  title={s.about}
                  aria-current={current ? 'step' : undefined}
                  className={`flex items-center gap-1 rounded-full py-1 text-xs whitespace-nowrap transition-colors max-sm:[html:lang(en)_&]:text-[11px] max-sm:[html:lang(en)_&]:tracking-tight sm:gap-1.5 sm:pr-1.5 sm:text-[13px] ${
                    current ? 'font-bold text-neutral-900 dark:text-neutral-50' : 'font-medium text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100'
                  }`}
                >
                  <StepMark n={i + 1} state={current ? 'now' : done ? 'done' : i < index ? 'past' : 'ahead'} />
                  <span className="sm:hidden">{s.short}</span>
                  <span className="hidden sm:inline">{s.label}</span>
                  {count > 0 && <span className={`rounded-full px-1.5 text-[11px] leading-4 font-bold tabular-nums ${alert ? 'bg-[#dc2626] text-white' : 'bg-orange-500/15 text-orange-700 dark:text-orange-400'}`}>{count > 99 ? '99+' : count}</span>}
                </Link>
              </li>
            </Fragment>
          )
        })}
      </ol>
      <p className="hidden min-w-0 flex-1 truncate text-right text-xs text-neutral-500 xl:block dark:text-neutral-400">{steps[index]?.about}</p>
      {next && (
        <Link
          to={next.to}
          className="hidden h-7 shrink-0 items-center gap-1 rounded-full border border-neutral-200 px-3 text-xs font-semibold whitespace-nowrap text-neutral-600 transition-colors hover:border-orange-500 hover:text-orange-700 md:flex dark:border-neutral-700 dark:text-neutral-300 dark:hover:border-orange-400 dark:hover:text-orange-400"
        >
          <span className="[html:lang(en)_&]:after:content-[':']">다음</span>
          <span>{next.label}</span>
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M5 12h14M13 6l6 6-6 6" />
          </svg>
        </Link>
      )}
      {pointed && <Pointer onDone={unpoint} />}
    </nav>
  )
}

/** 가이드를 마친 뒤 한 번 — 이 줄이 무엇인지. 아무 데나 누르거나 잠시 지나면 사라진다 */
function Pointer({ onDone }: { onDone: () => void }) {
  useEffect(() => {
    const t = setTimeout(onDone, 8000)
    window.addEventListener('pointerdown', onDone, { once: true })
    return () => {
      clearTimeout(t)
      window.removeEventListener('pointerdown', onDone)
    }
  }, [onDone])
  return (
    <p role="status" className="absolute top-full left-3 z-10 mt-1.5 rounded-xl bg-neutral-900 px-3.5 py-2 text-[13px] font-medium text-white shadow-2xl transition-[translate,opacity] duration-300 sm:left-5 dark:bg-neutral-100 dark:text-neutral-900 starting:-translate-y-2 starting:opacity-0">
      <span aria-hidden className="absolute -top-1 left-3 h-3 w-3 rotate-45 bg-neutral-900 dark:bg-neutral-100" />
      지금 몇 단계인지 여기에 보여요
    </p>
  )
}

/** 단계 번호 — 지금은 채운 동그라미, 해 둔 것은 체크, 나머지는 테두리 */
export function StepMark({ n, state, big = false }: { n: number; state: 'now' | 'done' | 'past' | 'ahead'; big?: boolean }) {
  const size = big ? 'h-7 w-7 text-sm' : 'h-[18px] w-[18px] text-[11px]'
  const look = {
    now: 'bg-[#ea580c] text-white',
    done: 'bg-orange-500/15 text-orange-700 dark:text-orange-400',
    past: 'bg-neutral-500/15 text-neutral-500 dark:text-neutral-400',
    ahead: 'border border-neutral-300 text-neutral-500 dark:border-neutral-600 dark:text-neutral-400',
  }[state]
  return (
    <span aria-hidden className={`flex shrink-0 items-center justify-center rounded-full font-bold tabular-nums ${size} ${look}`}>
      {state === 'done' ? (
        <svg width={big ? 14 : 10} height={big ? 14 : 10} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round">
          <path d="m5 12.5 4.5 4.5L19 7.5" />
        </svg>
      ) : (
        n
      )}
    </span>
  )
}
