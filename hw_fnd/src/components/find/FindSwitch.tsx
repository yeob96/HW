import { Link } from 'react-router-dom'
import { FIND_MAP, type FindKind } from '../../utils/menus'

const HEART = 'M12 20s-7-4.4-9-8.6C1.6 8.4 3.4 5 6.7 5 9 5 10.9 6.2 12 8c1.1-1.8 3-3 5.3-3 3.3 0 5.1 3.4 3.7 6.4C19 15.6 12 20 12 20z'
const MAP = 'M9 4 3 6.5V20l6-2.5 6 2.5 6-2.5V4l-6 2.5zM9 4v13.5M15 6.5V20'

/** [추천 | 지도] — 같은 것을 보는 방법만 바꾼다. 매물구하기의 지도는 시세와 올라온 매물 둘이다 */
export function FindSwitch({ kind, at }: { kind: FindKind; at: 'deck' | 'map' | 'listings' }) {
  const items: { to: string; text: string; on: boolean; icon?: string }[] = [
    { to: `/find/${kind}`, text: '추천', on: at === 'deck', icon: HEART },
    { to: FIND_MAP[kind], text: kind === 'home' ? '시세' : '지도', on: at === 'map', icon: MAP },
  ]
  if (kind === 'home') items.push({ to: '/listings', text: '매물', on: at === 'listings' })
  return (
    <nav aria-label="보는 방법" className="flex shrink-0 rounded-full bg-white/85 p-0.5 shadow-sm backdrop-blur-md dark:bg-neutral-900/85">
      {items.map(({ to, text, on, icon }) => (
        <Link
          key={to}
          to={to}
          aria-current={on ? 'page' : undefined}
          className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold whitespace-nowrap transition-colors ${on ? 'bg-orange-500 text-white' : 'text-neutral-600 hover:text-neutral-900 dark:text-neutral-300 dark:hover:text-neutral-50'}`}
        >
          {icon && (
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="max-md:hidden" aria-hidden>
              <path d={icon} />
            </svg>
          )}
          {text}
        </Link>
      ))}
    </nav>
  )
}
