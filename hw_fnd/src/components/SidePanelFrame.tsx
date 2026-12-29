import { type PointerEvent as ReactPointerEvent, type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { swipeStep } from '../utils/myPlaces'
import { type PanelPager, type PanelSwipe, type SheetPos, decided, leaning, narrowPeekRem, panelIconBtn, panelTopStyle, slid } from '../utils/sidePanel'

/** 옆으로 밀어도 넘기지 않을 곳 — 끌어서 쓰는 그래프·작은 지도·글 쓰는 칸 */
const OWN_DRAG = '.recharts-wrapper, .maplibregl-map, input, textarea, select'

/**
 * 지도 옆 창의 틀 — 시세 지도에서 단지나 내 목록의 물건을 고르면 뜬다. 넓은 화면은 오른쪽 옆 창, 좁은 화면(휴대폰·태블릿 세로)은 아래 반.
 * 좁은 화면은 손잡이나 머리 부분을 위·아래로 밀어 펼침 ↔ 반 ↔ 이름·주소만을 오간다.
 * pager 를 주면 옆으로 밀거나(손가락) ‹ › 단추, ← → 키로 목록의 앞·다음 것을 본다. 맨 끝 다음은 맨 처음이다 (돌고 돈다).
 * swipe 를 주면 창이 통째로 카드가 된다 — 옆으로 밀면(마우스로도) 기울며 따라오고, 놓으면 좋아요·넘기기로 날아간다. ← → 키도 같다.
 */
export function SidePanelFrame({
  label,
  noun = '창',
  top,
  narrow = false,
  leaving = false,
  pos = 'half',
  onMove,
  onClose,
  busy = false,
  pager,
  swipe,
  header,
  children,
  actions,
  overlay,
}: {
  /** 창 이름 (스크린 리더) */
  label: string
  /** 손잡이 안내에 쓸 이름 — '단지 창 펼치기' */
  noun?: string
  /** 창 위 끝 (px) — 좁은 화면에서는 위까지 펼쳤을 때의 위 끝 */
  top: number
  narrow?: boolean
  /** 닫히는 중 — 옆으로 스르륵 빠진다 (다 빠지면 부르는 쪽이 치운다) */
  leaving?: boolean
  pos?: SheetPos
  onMove?: (pos: SheetPos) => void
  onClose: () => void
  /** 창 위에 다른 창(지도 크게 보기)이 떠 있다 — Esc·← → 를 그 창에 맡긴다 */
  busy?: boolean
  pager?: PanelPager
  swipe?: PanelSwipe
  /** 늘 위에 보이는 머리 부분 (이름·주소) */
  header: ReactNode
  /** 끌어 내려 보는 내용 */
  children: ReactNode
  /** 맨 아래 늘 보이는 '다음 할 일' 줄 (PanelActions) — 넘겨 보는 카드에서는 카드의 단추가 대신한다 */
  actions?: ReactNode
  /** 창 안에 띄우는 것 (토스트·큰 지도) */
  overlay?: ReactNode
}) {
  const down = narrow && pos === 'down'
  /** 누른 자리와 끄는 방향 — 처음 8px 로 옆인지 위아래인지 정한다 */
  const drag = useRef<{ x: number; y: number; at: number; axis: 'x' | 'y' | null } | null>(null)
  const slide = useRef<HTMLDivElement>(null)
  const card = useRef<HTMLElement>(null)
  /** 옆으로 밀 수 있는지 */
  const sideways = pager != null || swipe != null
  /** 이 창이 처음 뜰 때 어느 쪽에서 왔는지 — 넘겨서 온 것이면 창은 그대로 두고 내용만 미끄러져 들어온다 */
  const [from] = useState(pager?.from ?? 0)

  /** 내용을(카드면 창을 통째로 기울이며) 손가락 따라 옆으로 — 프레임마다 바뀌므로 다시 그리지 않고 바로 옮긴다 */
  const shift = (dx: number) => {
    if (swipe) {
      const el = card.current
      if (!el) return
      el.style.transition = dx ? 'none' : ''
      el.style.transform = dx ? `translate(${dx}px, ${Math.abs(dx) * 0.05}px) rotate(${Math.max(-9, Math.min(9, dx * 0.025))}deg)` : ''
      el.style.setProperty('--lean', String(leaning(dx)))
      return
    }
    const el = slide.current
    if (!el) return
    el.style.transition = dx ? 'none' : ''
    el.style.translate = dx ? `${dx}px` : ''
  }
  const start = (e: ReactPointerEvent) => {
    drag.current = { x: e.clientX, y: e.clientY, at: e.timeStamp, axis: null }
  }
  const move = (e: ReactPointerEvent) => {
    const d = drag.current
    if (!d) return
    const dx = e.clientX - d.x
    const dy = e.clientY - d.y
    if (!d.axis) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) <= 8) return
      d.axis = sideways && Math.abs(dx) > Math.abs(dy) ? 'x' : 'y'
    }
    if (d.axis === 'x') shift(dx)
  }
  const cancel = () => {
    drag.current = null
    shift(0)
  }
  /** 뗐을 때 — 옆으로 밀었으면 넘기고, 위아래로 밀었으면(vertical) 창을 올리고 내린다. 그냥 누른 것이면 false */
  const finish = (e: ReactPointerEvent, vertical: boolean) => {
    const d = drag.current
    drag.current = null
    if (!d) return false
    const dx = e.clientX - d.x
    const dy = e.clientY - d.y
    if (d.axis === 'x' && swipe) {
      const side = decided(dx, e.timeStamp - d.at)
      if (side) swipe.decide(side > 0)
      else shift(0)
      return true
    }
    if (d.axis === 'x' && pager) {
      const step = swipeStep(dx, dy)
      if (step) pager.go(step)
      else shift(0)
      return true
    }
    if (!vertical || Math.abs(dy) <= 24) return d.axis != null
    onMove?.(slid(pos, dy))
    return true
  }
  const tapped = () => onMove?.(pos === 'half' ? 'up' : 'half')

  // Esc 로 닫고, ← → 로 앞·다음 — 글을 쓰거나 고르는 칸에서 누른 것은 그 칸이 맡는다
  useEffect(() => {
    if (busy || leaving) return
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      if ((!pager && !swipe) || e.altKey || e.ctrlKey || e.metaKey || e.defaultPrevented) return
      const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
      if (!step || (e.target instanceof Element && e.target.closest(`${OWN_DRAG}, [role=radio], [role=slider], [role=dialog], [contenteditable=true]`))) return
      if (swipe) swipe.decide(step > 0)
      else pager?.go(step)
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [busy, leaving, onClose, pager, swipe])

  // 정해진 카드는 그쪽으로 날아간다 — 밀던 자리에서 이어서
  const flying = swipe?.flying ?? null
  useLayoutEffect(() => {
    const el = card.current
    if (!el || !flying) return
    el.style.transition = 'transform 460ms cubic-bezier(0.3, 0.1, 0.5, 1), opacity 460ms ease-in'
    el.style.transform = `translate(${flying * Math.max(window.innerWidth * (narrow ? 1.2 : 0.55), el.offsetWidth)}px, 6vh) rotate(${flying * 14}deg)`
    el.style.opacity = '0'
    el.style.setProperty('--lean', String(flying))
    // 날아가는 중에 되돌리면 그 자리에서 돌아온다
    return () => {
      for (const name of ['transition', 'transform', 'opacity', '--lean']) el.style.removeProperty(name)
    }
  }, [flying, narrow])

  return (
    <aside
      ref={card}
      aria-label={label}
      inert={leaving}
      // 좁은 화면은 아래 반(위 50%)에서 시작 — 가로로 눕힌 휴대폰처럼 낮은 화면에서도 240px 은 보이게.
      // 아래 끝은 넓은 화면처럼 12px — 지도 축척·정보(i) 단추까지 덮는다 (그동안 부르는 쪽이 숨긴다)
      style={{ top: panelTopStyle(top, narrow, pos, narrowPeekRem(pager != null, swipe != null)) }}
      className={[
        'absolute right-3 bottom-3 left-3 flex flex-col overflow-clip rounded-2xl border shadow-2xl duration-500 ease-out',
        swipe
          ? // 카드는 비치지 않는다 — 뒤에 다음 카드가 겹쳐 있다
            `border-neutral-200 bg-white transition-[translate,scale,rotate,transform,opacity,top] dark:border-neutral-700 dark:bg-neutral-900 ${flying ? 'pointer-events-none z-[62]' : 'z-[61]'}`
          : 'z-[60] border-white/50 bg-white/45 backdrop-blur-md transition-[translate,opacity,top] dark:border-neutral-700/50 dark:bg-neutral-900/45',
        // 좁은 화면(휴대폰·태블릿 세로)은 가로를 다 쓰는 아래 반, 넓으면 오른쪽 옆 창
        narrow ? 'sm:left-4' : 'sm:left-auto sm:w-[min(var(--side-w),calc(100vw-var(--list-w)-7rem))]',
        swipe
          ? // 뒤에 겹쳐 있던 자리에서 앞으로, 되돌린 것은 날아갔던 쪽에서
            swipe.back
            ? swipe.back > 0
              ? 'starting:translate-x-[120%] starting:rotate-12'
              : 'starting:-translate-x-[120%] starting:-rotate-12'
            : 'origin-top starting:-translate-y-2 starting:scale-[0.96]'
          : from !== 0 ? '' : narrow ? 'starting:translate-x-[110%]' : 'starting:translate-x-6 starting:opacity-0',
        leaving && !swipe ? (narrow ? 'pointer-events-none translate-x-[110%]' : 'pointer-events-none translate-x-6 opacity-0') : '',
      ].join(' ')}
    >
      {/* 좁은 화면 손잡이 — 누르면 펼치고 접는다. 위·아래로 밀면(키보드는 ↑·↓) 한 단계씩: 펼침 ↔ 반 ↔ 이름·주소만 */}
      {narrow && (
        <button
          type="button"
          aria-expanded={!down}
          aria-label={pos === 'up' ? `${noun} 접기` : down ? `${noun} 올리기` : `${noun} 펼치기`}
          onPointerDown={(e) => {
            start(e)
            e.currentTarget.setPointerCapture(e.pointerId)
          }}
          onPointerMove={move}
          onPointerUp={(e) => {
            if (!finish(e, true)) tapped()
          }}
          onPointerCancel={cancel}
          // 키보드(Enter·Space)는 click 만 온다 — 포인터로 누른 것은 pointerup 이 맡았다
          onClick={(e) => e.detail === 0 && tapped()}
          onKeyDown={(e) => {
            if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
            e.preventDefault()
            onMove?.(slid(pos, e.key === 'ArrowUp' ? -1 : 1))
          }}
          className={`flex w-full shrink-0 cursor-grab touch-none items-center justify-center active:cursor-grabbing ${pager ? 'h-7' : 'h-5'}`}
        >
          <span className="h-1 w-10 rounded-full bg-neutral-400/70 dark:bg-neutral-500/70" />
        </button>
      )}
      {pager && <PagerBar pager={pager} narrow={narrow} />}
      <div
        ref={slide}
        className={[
          'flex min-h-0 flex-1 flex-col transition-[translate,opacity] duration-300 ease-out',
          from === 1 ? 'starting:translate-x-16 starting:opacity-0' : from === -1 ? 'starting:-translate-x-16 starting:opacity-0' : '',
        ].join(' ')}
      >
        {/* 이름·주소 — 아래를 끌어 내려도 늘 위에 (스크롤 영역 밖). 좁은 화면은 여기를 밀어도 창이 오르내린다 — 손잡이가 얇아서. 안의 단추를 누르는 것은 그대로 */}
        <header
          className={`shrink-0 border-b px-4 pb-2 ${narrow ? 'touch-none pt-0 select-none' : pager ? 'pt-1' : 'pt-3'} ${swipe ? 'cursor-grab touch-none select-none active:cursor-grabbing' : ''} ${down ? 'border-transparent' : 'border-neutral-500/20'}`}
          {...((narrow || swipe) && {
            onPointerDown: (e: ReactPointerEvent) => {
              start(e)
              if (!(e.target as Element).closest('button')) e.currentTarget.setPointerCapture(e.pointerId)
            },
            onPointerMove: (e: ReactPointerEvent) => {
              move(e)
              // 단추에서 밀기 시작했으면 민 것이 분명해진 뒤에 붙잡는다 — 그냥 누른 것은 단추가 받게
              if (drag.current?.axis) e.currentTarget.setPointerCapture(e.pointerId)
            },
            onPointerUp: (e: ReactPointerEvent) => {
              if (!finish(e, narrow) && down && !(e.target as Element).closest('button')) onMove?.('half')
            },
            onPointerCancel: cancel,
          })}
        >
          {header}
        </header>
        {/* 내용은 위아래로만 끌린다 — 손가락으로 옆으로 밀면 앞·다음 것으로 (그래프처럼 끌어 쓰는 곳은 빼고) */}
        <div
          inert={down}
          className={`min-h-0 flex-1 overflow-y-auto px-4 pt-2 pb-4 ${sideways ? 'touch-pan-y' : ''} ${swipe ? 'select-none' : ''}`}
          {...(sideways && {
            // 카드는 마우스로 끌어도 넘어간다
            onPointerDown: (e: ReactPointerEvent) => {
              if ((swipe ? e.button === 0 : e.pointerType !== 'mouse') && !(e.target as Element).closest(OWN_DRAG)) start(e)
            },
            onPointerMove: (e: ReactPointerEvent) => {
              move(e)
              // 민 것이 분명해지면 붙잡는다 — 창 밖으로 나가도 따라오고, 뗄 때 그 아래 단추가 눌리지 않게
              if (swipe && drag.current?.axis === 'x') e.currentTarget.setPointerCapture(e.pointerId)
            },
            onPointerUp: (e: ReactPointerEvent) => void finish(e, false),
            onPointerCancel: cancel,
          })}
        >
          {swipe?.lead}
          {children}
        </div>
      </div>
      {!swipe && actions && !down && <div className="shrink-0 border-t border-neutral-500/15 bg-white/70 px-3 py-2.5 sm:px-4 dark:bg-neutral-900/70">{actions}</div>}
      {swipe && (
        <>
          <div className="shrink-0 border-t border-neutral-500/15 px-3 py-2.5 sm:px-4">{swipe.actions}</div>
          <Stamp side={1} text="좋아요" />
          <Stamp side={-1} text="넘기기" />
        </>
      )}
      {overlay}
    </aside>
  )
}

/** 미는 쪽으로 또렷해지는 도장 */
function Stamp({ side, text }: { side: 1 | -1; text: string }) {
  return (
    <p
      aria-hidden
      style={{ opacity: `clamp(0, calc(var(--lean, 0) * ${side}), 1)` }}
      className={`pointer-events-none absolute top-16 z-20 rounded-xl border-4 bg-white/90 px-4 py-1 text-2xl font-black tracking-tight transition-opacity duration-150 dark:bg-neutral-900/90 ${side > 0 ? 'left-6 -rotate-12 border-orange-500 text-orange-500' : 'right-6 rotate-12 border-neutral-500 text-neutral-500'}`}
    >
      {text}
    </p>
  )
}

/** '관심 2 / 7 ‹ ›' — 좁은 화면은 손잡이 줄 위에 겹쳐, 넓은 화면은 맨 위 한 줄 */
function PagerBar({ pager, narrow }: { pager: PanelPager; narrow: boolean }) {
  const btn = 'pointer-events-auto flex h-7 w-9 cursor-pointer items-center justify-center rounded-md text-neutral-500 transition-colors hover:bg-neutral-500/15 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-50'
  const arrow = (d: string) => (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={d} />
    </svg>
  )
  return (
    <div className={`flex items-center justify-between pr-2 pl-4 ${narrow ? 'pointer-events-none absolute inset-x-0 top-0 z-10 h-7' : 'h-9 shrink-0 pt-1.5'}`}>
      <p aria-live="polite" className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
        {pager.label} <span className="font-bold text-neutral-800 tabular-nums dark:text-neutral-100">{pager.index + 1}</span>
        <span className="tabular-nums"> / {pager.total}</span>
      </p>
      <div className="flex items-center">
        <button type="button" className={btn} onClick={() => pager.go(-1)} aria-label="앞 물건" title="앞 물건 (←)">
          {arrow('m15 6-6 6 6 6')}
        </button>
        <button type="button" className={btn} onClick={() => pager.go(1)} aria-label="다음 물건" title="다음 물건 (→)">
          {arrow('m9 6 6 6-6 6')}
        </button>
      </div>
    </div>
  )
}

/** 닫기 단추 */
export function PanelClose({ onClose, label }: { onClose: () => void; label: string }) {
  return (
    <button type="button" onClick={onClose} aria-label={label} title="닫기" className={panelIconBtn}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
        <path d="M6 6l12 12M18 6 6 18" />
      </svg>
    </button>
  )
}

/** 창 아래에 잠깐 뜨는 한 줄 */
export function PanelToast({ text }: { text: string | null }) {
  return text ? (
    <p role="status" className="pointer-events-none absolute bottom-20 left-1/2 z-10 -translate-x-1/2 rounded-full bg-neutral-900/85 px-3 py-1.5 text-xs whitespace-nowrap text-white shadow dark:bg-neutral-100/90 dark:text-neutral-900">
      {text}
    </p>
  ) : null
}

