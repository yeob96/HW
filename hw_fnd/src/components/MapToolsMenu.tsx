import { type ReactNode, type RefObject, useEffect, useRef, useState } from 'react'
import { useMapViewStore } from '../store/mapViewStore'
import type { ComplexMapControls } from './ComplexMap'
import { fieldClass } from './RegionMultiPicker'

/**
 * 지도 설정 — 검색창 오른쪽 톱니 버튼. 누르면 아래로 확대(+)·축소(−)·2D/3D·철도 노선도 버튼이 하나씩 스르륵 내려온다.
 * 지도 위에 따로 두던 버튼(createIsoMap 의 오른쪽 위)을 아파트 시세 전체 화면 지도에서는 여기로 모은다 (externalControls).
 * 바깥을 누르거나 Esc 면 닫는다
 */
export function MapToolsMenu({
  controls,
  zoom = true,
  rail,
  onRail,
  railHint,
  onOpenChange,
}: {
  controls: RefObject<ComplexMapControls | null>
  /** 확대·축소 버튼 — 손으로 확대하지 못하게 한 지도(아파트 시세)는 뺀다 */
  zoom?: boolean
  /** 철도 노선도를 켜 두었는지 */
  rail: boolean
  onRail: (on: boolean) => void
  /** 켜 두었지만 지금은 안 보일 때 그 까닭 — 버튼 설명에 덧붙인다 */
  railHint?: string
  /** 버튼들이 내려오거나 들어가면 — 바로 아래에 둔 것(회전 멈춤·나침반)이 비켜 서게 */
  onOpenChange?: (open: boolean) => void
}) {
  const [open, setOpen] = useState(false)
  useEffect(() => onOpenChange?.(open), [open, onOpenChange])
  const view = useMapViewStore((s) => s.view)
  const toggleView = useMapViewStore((s) => s.toggle)
  const boxRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => {
      if (!boxRef.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const all: { key: string; label: string; hint?: string; active?: boolean; onClick: () => void; children: ReactNode }[] = [
    {
      key: 'in',
      label: '확대',
      onClick: () => controls.current?.zoomIn(),
      children: (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
          <path d="M12 5v14M5 12h14" />
        </svg>
      ),
    },
    {
      key: 'out',
      label: '축소',
      onClick: () => controls.current?.zoomOut(),
      children: (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
          <path d="M5 12h14" />
        </svg>
      ),
    },
    {
      key: 'view',
      label: view === '3d' ? '평평한 지도(2D)로 보기' : '기울여 보기(3D)로 보기',
      onClick: toggleView,
      children: <span className="text-xs font-bold tracking-tight">{view === '3d' ? '3D' : '2D'}</span>,
    },
    {
      key: 'rail',
      label: rail ? '철도 노선도 끄기' : '철도 노선도 켜기',
      hint: rail ? railHint : undefined,
      active: rail,
      onClick: () => onRail(!rail),
      children: (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <rect x="5" y="3" width="14" height="14" rx="3" />
          <path d="M5 10h14" />
          <path d="M9 14h.01M15 14h.01" />
          <path d="m8 21 1.5-4M16 21l-1.5-4" />
        </svg>
      ),
    },
  ]

  const items = zoom ? all : all.filter((it) => it.key !== 'in' && it.key !== 'out')

  return (
    <div ref={boxRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label="지도 설정"
        title="지도 설정"
        className={[
          fieldClass,
          'flex w-10 cursor-pointer items-center justify-center px-0',
          open ? 'border-orange-500 text-orange-600 dark:border-orange-400 dark:text-orange-400' : 'text-neutral-500 dark:text-neutral-400',
        ].join(' ')}
      >
        {/* 톱니 아이콘 — 열리면 살짝 돈다 */}
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={`transition-transform duration-300 ${open ? 'rotate-90' : ''}`}
          aria-hidden
        >
          <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
          <circle cx="12" cy="12" r="3" />
        </svg>
      </button>
      {/* 아래로 주르륵 — 버튼마다 조금씩 늦게 내려온다. 닫힌 동안은 inert 로 누르기·탭에서 빠진다 */}
      <div inert={!open} className={`absolute top-full right-0 z-10 mt-2 flex flex-col gap-1.5 ${open ? '' : 'pointer-events-none'}`}>
        {items.map((it, i) => (
          <button
            key={it.key}
            type="button"
            onClick={it.onClick}
            aria-label={it.label}
            aria-pressed={it.active}
            title={it.hint ? `${it.label} — ${it.hint}` : it.label}
            style={{ transitionDelay: `${(open ? i : items.length - 1 - i) * 45}ms` }}
            className={[
              'flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg border shadow-md backdrop-blur-md transition-[translate,opacity,background-color] duration-200 ease-out',
              open ? 'translate-y-0 opacity-100' : '-translate-y-2 opacity-0',
              it.active
                ? 'border-orange-500 bg-orange-500 text-white hover:bg-orange-600'
                : 'border-neutral-200 bg-white/85 text-neutral-700 hover:bg-white dark:border-neutral-700 dark:bg-neutral-800/85 dark:text-neutral-100 dark:hover:bg-neutral-800',
            ].join(' ')}
          >
            {it.children}
          </button>
        ))}
      </div>
    </div>
  )
}
