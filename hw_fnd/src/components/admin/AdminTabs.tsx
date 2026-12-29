import { NavLink } from 'react-router-dom'
import { ADMIN_PAGES } from '../../utils/adminPages'

/** 관리자 화면끼리 오가는 탭 */
export function AdminTabs() {
  return (
    <nav aria-label="관리자 화면" className="flex gap-4 border-b border-neutral-200 dark:border-neutral-800">
      {ADMIN_PAGES.map((p) => (
        <NavLink
          key={p.to}
          to={p.to}
          className={({ isActive }) =>
            `-mb-px border-b-2 px-1 pb-2 text-sm whitespace-nowrap ${isActive ? 'border-orange-500 font-semibold text-orange-700' : 'border-transparent text-neutral-500 hover:text-neutral-800 dark:text-neutral-400 dark:hover:text-neutral-100'}`
          }
        >
          {p.label}
        </NavLink>
      ))}
    </nav>
  )
}
