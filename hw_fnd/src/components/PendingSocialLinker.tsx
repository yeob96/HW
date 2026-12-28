import { useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { ApiError, linkPendingSocial } from '../api/client'
import { useAuthStore } from '../store/authStore'
import { AI_CONNECT_PATH } from '../utils/aiConnect'
import { SOCIAL_NAMES, clearPendingSocial, readPendingSocial } from '../utils/pendingSocial'

/** 회원정보 화면 위에 한 번 띄우는 안내 (navigate state) */
export type ProfileNotice = { kind: 'welcome' | 'linked'; provider: string } | { kind: 'error'; text: string }

/**
 * 연결을 기다리는 소셜 계정(utils/pendingSocial)이 있고 로그인이 되면 그 계정에 연결한다.
 * 로그인은 비밀번호든 이미 연결해 둔 다른 소셜이든 상관없다 — 어느 쪽이든 기존 계정의 주인임이 확인된 뒤라서.
 */
export function PendingSocialLinker() {
  const me = useAuthStore((s) => s.me)
  const refreshMe = useAuthStore((s) => s.refreshMe)
  const navigate = useNavigate()
  const busy = useRef(false)

  useEffect(() => {
    if (!me || busy.current) return
    const pending = readPendingSocial()
    if (!pending) return
    busy.current = true
    clearPendingSocial()
    // AI 연결을 허락하던 중이면 회원정보로 데려가지 않는다 — 연결 요청의 값을 잃지 않게
    const show = (notice: ProfileNotice) => {
      const { pathname, search } = window.location
      if (pathname === AI_CONNECT_PATH) navigate(pathname + search, { replace: true, state: { notice } })
      else navigate('/profile', { state: { notice } })
    }
    linkPendingSocial(pending.code)
      .then(async () => {
        await refreshMe()
        show({ kind: 'linked', provider: pending.provider })
      })
      .catch((err) => {
        const text = err instanceof ApiError && err.message ? err.message : `${SOCIAL_NAMES[pending.provider]} 계정을 연결하지 못했어요.`
        show({ kind: 'error', text })
      })
      .finally(() => {
        busy.current = false
      })
  }, [me, refreshMe, navigate])

  return null
}
