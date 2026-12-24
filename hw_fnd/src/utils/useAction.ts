import { useState } from 'react'

/** 버튼 하나로 서버에 무언가 시킬 때 — 진행 중이면 다시 못 누르게 하고, 실패하면 까닭을 보인다 */
export function useAction() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  /** 성공하면 true */
  const run = async (action: () => Promise<unknown>): Promise<boolean> => {
    if (busy) return false
    setBusy(true)
    setError(null)
    try {
      await action()
      return true
    } catch (e) {
      setError(e instanceof Error ? e.message : '요청을 처리하지 못했어요.')
      return false
    } finally {
      setBusy(false)
    }
  }
  return { busy, error, run, setError }
}
