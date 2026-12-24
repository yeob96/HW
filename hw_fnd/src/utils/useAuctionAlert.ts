import { useEffect, useState } from 'react'
import { type AlertSubscription, fetchSubscriptions, saveSubscription, setSubscriptionEnabled } from '../api/client'
import { useCurrentUser } from '../store/authStore'
import { AUTH_REQUIRED_MESSAGE, useUiStore } from '../store/uiStore'
import { type Filters, subscriptionFrom } from './auctionFilters'

/**
 * 새 물건 알림 — 켜진 관심조건이 있으면 켜진 것, 누르면 모두 끈다. 꺼져 있을 때 누르면 켠다:
 * 꺼 둔 조건이 있으면 다시 켜고, 하나도 없으면 지금 검색 조건으로 하나 만든다. 조건 수정은 알림 화면에서.
 */
export function useAuctionAlert() {
  const user = useCurrentUser()
  const openAuthModal = useUiStore((s) => s.openAuthModal)
  const [subs, setSubs] = useState<AlertSubscription[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  useEffect(() => {
    if (!user) return
    let alive = true
    fetchSubscriptions()
      .then((list) => alive && setSubs(list))
      .catch(() => alive && setSubs([]))
    return () => {
      alive = false
    }
  }, [user])

  useEffect(() => {
    if (!message) return
    const t = setTimeout(() => setMessage(null), 4000)
    return () => clearTimeout(t)
  }, [message])

  const on = !!user && (subs ?? []).some((s) => s.enabled)

  const toggle = async (filters: Filters) => {
    if (!user) {
      openAuthModal(AUTH_REQUIRED_MESSAGE)
      return
    }
    if (busy || subs === null) return
    setBusy(true)
    try {
      if (on) {
        await Promise.all(subs.filter((s) => s.enabled).map((s) => setSubscriptionEnabled(s.id, false)))
        setMessage('새 물건 알림을 껐어요')
      } else if (subs.length > 0) {
        await Promise.all(subs.map((s) => setSubscriptionEnabled(s.id, true)))
        setMessage(`관심조건 ${subs.length}개로 새 물건 알림을 다시 받아요`)
      } else {
        await saveSubscription(subscriptionFrom(filters))
        setMessage('지금 검색 조건으로 새 물건 알림을 받아요')
      }
      setSubs(await fetchSubscriptions())
    } catch (e) {
      setMessage(e instanceof Error ? e.message : '알림 설정을 바꾸지 못했어요')
    } finally {
      setBusy(false)
    }
  }

  return { on, busy, message, label: on ? '알림 끄기' : '새 물건 알림 받기', toggle }
}
