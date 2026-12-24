import { useEffect, useState } from 'react'

export const ONBID_HOME = 'https://www.onbid.co.kr'

/** 받는 중 · 오류 · 받음 */
export type Load<T> = { state: 'loading' } | { state: 'error'; error: unknown } | { state: 'ok'; data: T }

/** 목록 하나를 따로 불러온다 — 회차 이력·입찰 결과는 실패해도 상세는 보인다 */
export function useList<T>(id: string, load: (id: string, signal: AbortSignal) => Promise<T[]>): Load<T[]> {
  const [result, setResult] = useState<{ id: string; load: Load<T[]> }>({ id, load: { state: 'loading' } })
  useEffect(() => {
    const controller = new AbortController()
    load(id, controller.signal)
      .then((data) => setResult({ id, load: { state: 'ok', data } }))
      .catch((error) => !controller.signal.aborted && setResult({ id, load: { state: 'error', error } }))
    return () => controller.abort()
  }, [id, load])
  return result.id === id ? result.load : { state: 'loading' }
}
