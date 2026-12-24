/** 쪽 넘기기 — ‹ 1 2 3 4 5 › (가운데 쪽을 중심으로 다섯 개) */
export function Pager({ page, count, onPage }: { page: number; count: number; onPage: (p: number) => void }) {
  const from = Math.max(0, Math.min(page - 2, count - 5))
  const pages = Array.from({ length: Math.min(5, count) }, (_, i) => from + i)
  const btn = 'flex h-7 min-w-7 cursor-pointer items-center justify-center rounded-md px-1.5 text-xs transition-colors disabled:cursor-default disabled:opacity-30'
  return (
    <nav aria-label="목록 쪽" className="flex items-center justify-center gap-1 border-t border-neutral-500/15 px-2 py-2">
      <button type="button" className={`${btn} hover:bg-neutral-500/15`} disabled={page === 0} onClick={() => onPage(page - 1)} aria-label="앞 쪽">
        ‹
      </button>
      {pages.map((p) => (
        <button
          key={p}
          type="button"
          onClick={() => onPage(p)}
          aria-current={p === page ? 'page' : undefined}
          className={`${btn} ${p === page ? 'bg-orange-500 font-semibold text-white' : 'hover:bg-neutral-500/15'}`}
        >
          {p + 1}
        </button>
      ))}
      <button type="button" className={`${btn} hover:bg-neutral-500/15`} disabled={page >= count - 1} onClick={() => onPage(page + 1)} aria-label="다음 쪽">
        ›
      </button>
    </nav>
  )
}
