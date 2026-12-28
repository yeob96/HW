import { useAuthStore } from '../store/authStore'
import { showsAds } from '../utils/ads'

/** 광고 자리 — 스위치(utils/ads)가 꺼져 있거나 확인된 중개사면 아무것도 그리지 않는다 */
export function AdSlot({ className = '' }: { className?: string }) {
  const seller = useAuthStore((s) => s.me?.seller)
  if (!showsAds(seller)) return null
  return (
    <aside aria-label="광고" className={`flex min-h-20 items-center justify-center rounded-xl border border-dashed border-neutral-300 text-xs text-neutral-400 dark:border-neutral-700 ${className}`}>
      광고
    </aside>
  )
}
