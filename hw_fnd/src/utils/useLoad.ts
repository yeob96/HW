import { useEffect, useRef, useState } from 'react'

/**
 * 키가 바뀔 때마다 한 번 불러오기 — 불러오는 중(loading)은 "지금 키와 마지막으로 받은 키가 다른지"로 셈해,
 * effect 안에서 setLoading(true) 같은 상태를 바로 바꾸지 않는다 (react(set-state-in-effect) 경고 없이).
 * 키가 바뀌면 앞 요청은 취소한다. key 가 null 이면 부르지 않는다. delayMs 를 주면 키가 그만큼 머문 뒤에 부른다 (검색어를 칠 때마다 부르지 않게) —
 * 함수로 주면 마지막으로 받은 키를 보고 정한다 (조건이 바뀌었을 때만 기다리기 등).
 *
 * @returns data 는 지금 키의 결과(받기 전이면 앞 키의 결과를 그대로 — 목록이 깜박이지 않게), error 는 지금 키의 오류
 */
export function useLoad<T>(
  key: string | null,
  load: (signal: AbortSignal) => Promise<T>,
  delayMs: number | ((lastKey: string | null) => number) = 0,
): { data: T | undefined; error: unknown; loading: boolean } {
  const [state, setState] = useState<{ key: string | null; data?: T; error?: unknown }>({ key: null })
  /** 마지막으로 받은 키 — 기다릴지 정할 때만 effect 안에서 읽는다 */
  const lastKeyRef = useRef<string | null>(null)

  useEffect(() => {
    if (key == null) return
    const controller = new AbortController()
    const run = () =>
      load(controller.signal)
        .then((data) => {
          if (controller.signal.aborted) return
          lastKeyRef.current = key
          setState({ key, data })
        })
        .catch((error) => {
          if (controller.signal.aborted) return
          lastKeyRef.current = key
          setState((s) => ({ key, data: s.data, error }))
        })
    const wait = typeof delayMs === 'function' ? delayMs(lastKeyRef.current) : delayMs
    const timer = wait > 0 ? setTimeout(run, wait) : undefined
    if (!timer) run()
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
    // load 는 화면마다 새로 만들어지는 함수라 키로만 다시 부른다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  const current = key != null && state.key === key
  return {
    data: state.data,
    error: current ? state.error : null,
    loading: key != null && !current,
  }
}
