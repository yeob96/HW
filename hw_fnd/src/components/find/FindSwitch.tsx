import { Link } from 'react-router-dom'
import { FIND_MAP, type FindKind } from '../../utils/menus'

/** [추천 | 지도] — 같은 자리에서 보는 방법만 바꾼다 */
export function FindSwitch({ kind, at }: { kind: FindKind; at: 'deck' | 'map' }) {
  const item = (to: string, text: string, on: boolean, icon: string) => (
    <Link
      to={to}
      aria-current={on ? 'page' : undefined}
      className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold whitespace-nowrap transition-colors ${on ? 'bg-orange-500 text-white' : 'text-neutral-600 hover:text-neutral-900 dark:text-neutral-300 dark:hover:text-neutral-50'}`}
    >
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d={icon} />
      </svg>
      {text}
    </Link>
  )
  return (
    <nav aria-label="보는 방법" className="flex shrink-0 rounded-full bg-white/85 p-0.5 shadow-sm backdrop-blur-md dark:bg-neutral-900/85">
      {item(`/find/${kind}`, '추천', at === 'deck', 'M12 20s-7-4.4-9-8.6C1.6 8.4 3.4 5 6.7 5 9 5 10.9 6.2 12 8c1.1-1.8 3-3 5.3-3 3.3 0 5.1 3.4 3.7 6.400C19 15.6 12 20 12 20z')}
      {item(FIND_MAP[kind], '지도', at === 'map', 'M9 4 3 6.500v13.5l6-2.500 6 2.500 6-2.500V4l-6 2.500zM9 4v13.500M15 6.500V20')}
    </nav>
  )
}
