import { useCallback, useEffect, useState } from 'react'

/** 열어 둔 동안 되풀이해 불러오기 (채팅) — 보고 있지 않은 탭에서는 쉬고, 돌아오면 바로 한 번. key 가 null 이면 부르지 않는다 */
export function usePolling<T>(key: string | null, load: (signal: AbortSignal) => Promise<T>, everyMs: number): { data: T | undefined; error: unknown; reload: () => void; put: (data: T) => void } {
  const [state, setState] = useState<{ key: string | null; data?: T; error?: unknown }>({ key: null })
  const [turn, setTurn] = useState(0)

  useEffect(() => {
    if (key == null) return
    let controller = new AbortController()
    let stopped = false
    const run = () => {
      controller.abort()
      controller = new AbortController()
      const { signal } = controller
      load(signal)
        .then((data) => !signal.aborted && setState({ key, data }))
        .catch((error) => !signal.aborted && setState((s) => ({ key, data: s.key === key ? s.data : undefined, error })))
    }
    const tick = () => !stopped && document.visibilityState === 'visible' && run()
    run()
    const timer = setInterval(tick, everyMs)
    document.addEventListener('visibilitychange', tick)
    return () => {
      stopped = true
      clearInterval(timer)
      document.removeEventListener('visibilitychange', tick)
      controller.abort()
    }
    // load 는 화면마다 새로 만들어지는 함수라 키로만 다시 부른다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, everyMs, turn])

  const reload = useCallback(() => setTurn((t) => t + 1), [])
  // 방금 보낸 것의 답을 바로 보이고, 가던 요청(그보다 앞선 내용)은 버린다
  const put = useCallback(
    (data: T) => {
      setState({ key, data })
      setTurn((t) => t + 1)
    },
    [key],
  )
  const current = state.key === key
  return { data: current ? state.data : undefined, error: current ? state.error : null, reload, put }
}
