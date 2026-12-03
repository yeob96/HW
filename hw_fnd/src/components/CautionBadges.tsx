import { type ReactNode, type SyntheticEvent, useState } from 'react'
import type { OnbidCaution } from '../api/client'
import { CAUTION_EXAMPLES, WARNING_EXAMPLES, splitLevels } from '../utils/cautionLevels'

/**
 * 입찰 전에 확인할 것 — 두 단계로 나눠 보여 준다.
 * - 경고: 빨간 삼각형 안의 굵은 "!" — 낙찰자가 돈을 더 내거나 권리를 떠안을 수 있는 것
 * - 주의: 주황 동그라미 안의 "!" — 확인하면 되는 것
 * 서버(CautionRules)가 정한 level 을 그대로 쓴다.
 */

/** 빨간 삼각형 + 굵은 ! */
export function WarningIcon({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden className="shrink-0">
      <path d="M12 2.5 23 21.5H1Z" className="fill-red-600 dark:fill-red-500" strokeLinejoin="round" />
      <path d="M12 9v5.5" stroke="white" strokeWidth="3" strokeLinecap="round" />
      <circle cx="12" cy="18" r="1.6" fill="white" />
    </svg>
  )
}

/** 주황 동그라미 + ! */
export function CautionIcon({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden className="shrink-0">
      <circle cx="12" cy="12" r="11" className="fill-orange-500" />
      <path d="M12 6.5v6.5" stroke="white" strokeWidth="2.6" strokeLinecap="round" />
      <circle cx="12" cy="17" r="1.5" fill="white" />
    </svg>
  )
}

type Pos = { left: number; top?: number; bottom?: number; width: number }

/** 마우스를 올리거나 포커스하면 화면 기준(fixed)으로 띄우는 말풍선 — 가로 스크롤 상자 안에서도 잘리지 않는다 */
function useFloating(maxWidth = 320) {
  const [pos, setPos] = useState<Pos | null>(null)
  const show = (e: SyntheticEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    const width = Math.min(maxWidth, window.innerWidth - 24)
    const left = Math.max(12, Math.min(r.left, window.innerWidth - width - 12))
    // 화면 아래쪽이면 위로 띄운다
    setPos(r.top > window.innerHeight / 2 ? { left, bottom: window.innerHeight - r.top + 6, width } : { left, top: r.bottom + 6, width })
  }
  const hide = () => setPos(null)
  return { pos, handlers: { onMouseEnter: show, onMouseLeave: hide, onFocus: show, onBlur: hide } }
}

function Floating({ pos, children }: { pos: Pos; children: ReactNode }) {
  return (
    <div
      role="tooltip"
      style={{ left: pos.left, top: pos.top, bottom: pos.bottom, width: pos.width }}
      className="pointer-events-none fixed z-50 rounded-lg border border-neutral-200 bg-white p-3 text-xs leading-relaxed text-neutral-700 shadow-lg dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200"
    >
      {children}
    </div>
  )
}

function LevelList({ level, items }: { level: 'WARNING' | 'CAUTION'; items: { key: string; text: string }[] }) {
  const warning = level === 'WARNING'
  return (
    <div>
      <p className={['mb-1 flex items-center gap-1.5 font-semibold', warning ? 'text-red-600 dark:text-red-400' : 'text-orange-600 dark:text-orange-400'].join(' ')}>
        {warning ? <WarningIcon size={14} /> : <CautionIcon size={14} />}
        {warning ? '경고 — 인수·추가 부담 위험' : '주의 — 확인 필요'}
      </p>
      <ul className="space-y-1">
        {items.map((c) => (
          <li key={c.key} className="flex gap-1.5">
            <span className={warning ? 'text-red-500' : 'text-orange-500'}>•</span>
            <span>{c.text}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

/**
 * 목록·지도의 경고/주의 아이콘. 둘 다 있으면 나란히 놓고, 어느 쪽에 마우스를 올려도 두 목록을 한 번에 보여 준다.
 */
export function CautionBadges({ cautions, size = 20 }: { cautions: OnbidCaution[] | undefined; size?: number }) {
  const { pos, handlers } = useFloating()
  const { warnings, cautions: notes } = splitLevels(cautions)
  if (warnings.length === 0 && notes.length === 0) return null
  const label = [
    warnings.length > 0 && `경고 ${warnings.length}건: ${warnings.map((c) => c.message).join(' / ')}`,
    notes.length > 0 && `주의 ${notes.length}건: ${notes.map((c) => c.message).join(' / ')}`,
  ]
    .filter(Boolean)
    .join('. ')
  return (
    <>
      <span tabIndex={0} role="img" aria-label={label} {...handlers} className="inline-flex shrink-0 cursor-help items-center gap-0.5 rounded outline-offset-2">
        {warnings.length > 0 && <WarningIcon size={size} />}
        {notes.length > 0 && <CautionIcon size={size} />}
      </span>
      {pos && (
        <Floating pos={pos}>
          <p className="mb-2 font-semibold text-neutral-900 dark:text-neutral-100">입찰 전에 확인하세요</p>
          <div className="space-y-2.5">
            {warnings.length > 0 && <LevelList level="WARNING" items={warnings.map((c) => ({ key: c.code + c.message, text: c.message }))} />}
            {notes.length > 0 && <LevelList level="CAUTION" items={notes.map((c) => ({ key: c.code + c.message, text: c.message }))} />}
          </div>
          <p className="mt-2 text-neutral-400">온비드 공개 자료로 본 1차 신호예요. 매각물건명세서·등기부로 꼭 확인하세요.</p>
        </Floating>
      )}
    </>
  )
}

/** 상세검색 옆 회색 동그라미 — 어떤 물건이 경고/주의인지 알려 준다 */
export function LevelHint({ level }: { level: 'WARNING' | 'CAUTION' }) {
  const { pos, handlers } = useFloating(300)
  const warning = level === 'WARNING'
  return (
    <>
      <span
        tabIndex={0}
        role="img"
        aria-label={`${warning ? '경고' : '주의'} 기준: ${(warning ? WARNING_EXAMPLES : CAUTION_EXAMPLES).join(', ')}`}
        {...handlers}
        className="inline-flex size-4 shrink-0 cursor-help items-center justify-center rounded-full bg-neutral-300 text-[10px] leading-none font-bold text-white outline-offset-2 dark:bg-neutral-600 dark:text-neutral-200"
      >
        ?
      </span>
      {pos && (
        <Floating pos={pos}>
          <LevelList level={level} items={(warning ? WARNING_EXAMPLES : CAUTION_EXAMPLES).map((t) => ({ key: t, text: t }))} />
          <p className="mt-2 text-neutral-400">
            {warning
              ? '낙찰자가 돈을 더 내거나 권리를 떠안을 수 있는 물건이에요.'
              : '바로 위험하진 않지만 입찰 전에 확인해야 하는 물건이에요.'}{' '}
            임대차·권리 정보는 압류재산만 확인돼요.
          </p>
        </Floating>
      )}
    </>
  )
}
