import { useMemo } from 'react'
import { type Sigungu, fetchRegions } from '../api/client'
import { useLoad } from './useLoad'

/** 시군구 목록은 바뀌지 않으므로 한 번만 받는다. 실패하면 다음에 다시 받는다 */
let cached: Promise<Sigungu[]> | null = null
function regionsOnce(): Promise<Sigungu[]> {
  cached ??= fetchRegions().catch((e) => {
    cached = null
    throw e
  })
  return cached
}

const EMPTY: Sigungu[] = []

/** 시군구코드 ↔ 이름 */
export function useSigungu() {
  const { data = EMPTY, error } = useLoad('sigungu', regionsOnce)
  return useMemo(() => {
    const byCode = new Map(data.map((r) => [r.code, r]))
    const tree: Record<string, string[]> = {}
    for (const r of data) (tree[r.sido] ??= []).push(r.name)
    return {
      regions: data,
      tree,
      error,
      /** 11680 → 서울특별시 강남구. 모르면 코드 그대로 */
      nameOf: (code: string) => {
        const r = byCode.get(code)
        return r ? `${r.sido} ${r.name}` : code
      },
      pathOf: (code: string) => {
        const r = byCode.get(code)
        return r ? `${r.sido}>${r.name}` : null
      },
      /** "시도" 나 "시도>시군구" 경로에 드는 시군구코드 — "경기도>수원시" 면 그 구들 모두 */
      codesOf: (path: string) => data.filter((r) => path === r.sido || path === `${r.sido}>${r.name}` || `${r.sido}>${r.name}`.startsWith(`${path} `)).map((r) => r.code),
    }
  }, [data, error])
}
