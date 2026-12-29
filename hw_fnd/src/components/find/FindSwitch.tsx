import { Link } from 'react-router-dom'
import { FIND_MAP, type FindKind } from '../../utils/menus'

/**
 * 보는 방법 — [추천 | 지도]. 매물구하기의 지도는 아파트 시세, 올라온 매물, 원룸 월세 셋이다.
 * 어느 화면에서나 왼쪽 위 카드의 첫 줄, 같은 크기로 — 눌러 바꿔도 손이 같은 자리에 있다
 */
export function FindSwitch({ kind, at }: { kind: FindKind; at: 'deck' | 'map' | 'listings' | 'studio' }) {
  const items: { to: string; text: string; on: boolean }[] = [
    { to: `/find/${kind}`, text: '추천', on: at === 'deck' },
    { to: FIND_MAP[kind], text: kind === 'home' ? '시세' : '지도', on: at === 'map' },
  ]
  if (kind === 'home') items.push({ to: '/listings', text: '매물', on: at === 'listings' }, { to: '/studio', text: '원룸', on: at === 'studio' })
  return (
    <nav aria-label="보는 방법" className="grid min-w-0 flex-1 auto-cols-fr grid-flow-col gap-0.5 rounded-xl bg-neutral-500/12 p-0.5">
      {items.map(({ to, text, on }) => (
        <Link
          key={to}
          to={to}
          aria-current={on ? 'page' : undefined}
          className={`flex h-8 min-w-0 items-center justify-center rounded-[10px] px-2 text-[13px] whitespace-nowrap transition-colors ${
            on ? 'bg-white font-bold text-orange-600 shadow-sm dark:bg-neutral-700 dark:text-orange-400' : 'font-medium text-neutral-600 hover:text-neutral-900 dark:text-neutral-300 dark:hover:text-neutral-50'
          }`}
        >
          {text}
        </Link>
      ))}
    </nav>
  )
}
