/** 목적별 화면이 함께 쓰는 버튼·상자 모양 */
export const primaryButton = 'btn-accent inline-flex h-10 cursor-pointer items-center justify-center rounded-lg px-5 text-sm font-semibold whitespace-nowrap disabled:cursor-default'
export const plainButton =
  'inline-flex h-10 cursor-pointer items-center justify-center rounded-lg border border-neutral-200 px-4 text-sm whitespace-nowrap text-neutral-700 hover:border-neutral-400 disabled:cursor-default disabled:opacity-50 dark:border-neutral-700 dark:text-neutral-200 dark:hover:border-neutral-500'
export const smallButton =
  'inline-flex h-8 cursor-pointer items-center justify-center rounded-lg border border-neutral-200 px-3 text-xs whitespace-nowrap text-neutral-700 hover:border-neutral-400 disabled:cursor-default disabled:opacity-50 dark:border-neutral-700 dark:text-neutral-200 dark:hover:border-neutral-500'
export const cardBox = 'rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-800/40'
export const mutedText = 'text-xs text-neutral-500 dark:text-neutral-400'
/** 막대의 색 — 밝은·어두운 화면 모두에서 색약에도 갈리는지 셈해 고른 셋: 내 몫 · 대출 · 받아 둔 보증금 */
export const PARTS = { net: '#ea580c', loan: '#0891b2', held: '#8b5cf6' }
