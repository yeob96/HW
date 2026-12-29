import { useMemo } from 'react'
import type { Wish } from '../api/home'
import { fetchAssets } from '../api/platform'
import { useAuthStore } from '../store/authStore'
import { useLoad } from './useLoad'

/** 현거주지의 자리 — 부동산 관리에 적은 '지금 사는 집'이 먼저, 없으면 인터뷰에서 답한 지금 사는 곳 */
export function useResidence(now: Wish['now']): { lat: number; lng: number } | null {
  const member = useAuthStore((s) => s.me?.id ?? null)
  const assets = useLoad(member ? `assets|${member}` : null, (signal) => fetchAssets(signal).catch(() => null))
  const waiting = member != null && assets.loading
  const kept = member == null ? undefined : assets.data?.items.find((a) => a.property.residence)?.property
  const [lat, lng] = waiting ? [null, null] : kept?.lat != null && kept.lng != null ? [kept.lat, kept.lng] : [now.lat, now.lng]
  return useMemo(() => (lat != null && lng != null ? { lat, lng } : null), [lat, lng])
}
