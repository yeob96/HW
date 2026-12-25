import type { ComplexHit } from '../api/platform'
import { searchComplexes } from '../api/platform'
import { useLoad } from '../utils/useLoad'

/** 검색창 아래에 보이는 단지 수 */
const SHOWN = 6

/**
 * 아파트 시세 검색창은 보고 있는 시군구 안에서 거른다 — 거기에 없거나 시군구를 아직 안 골랐으면,
 * 전국의 받아 둔 단지에서 이름으로 찾아 눌러 바로 가게 한다
 */
export function ComplexJump({ word, onPick }: { word: string; onPick: (hit: ComplexHit) => void }) {
  const { data, error, loading } = useLoad(word, (signal) => searchComplexes(word, null, signal), 300)
  const box = 'w-full max-w-sm rounded-xl bg-white/90 p-1 text-left shadow-md backdrop-blur-md dark:bg-neutral-900/90'
  const note = 'px-2.5 py-1.5 text-xs text-slate-500 dark:text-neutral-400'
  if (loading) return <p className={`${box} ${note}`} role="status">단지를 찾는 중</p>
  if (error) return <p className={`${box} ${note}`} role="status">지금은 단지를 찾지 못했어요</p>
  if (!data?.length) return <p className={`${box} ${note}`} role="status">‘{word}’ 이름의 단지가 없어요</p>
  return (
    <ul className={`${box} max-h-60 overflow-y-auto`} aria-label="이름으로 찾은 단지">
      {data.slice(0, SHOWN).map((hit) => (
        <li key={hit.id}>
          <button type="button" onClick={() => onPick(hit)} className="flex w-full cursor-pointer items-baseline gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-orange-50 dark:hover:bg-orange-500/15">
            <span className="min-w-0 truncate text-sm font-medium text-slate-800 dark:text-neutral-100">{hit.aptNm}</span>
            <span className="ml-auto shrink-0 text-xs text-slate-500 dark:text-neutral-400">
              {hit.sggName.split(' ').slice(1).join(' ')} {hit.umdNm}
            </span>
          </button>
        </li>
      ))}
      {data.length > SHOWN && <li className={note}>더 있어요 — 이름을 더 적으면 좁혀져요</li>}
    </ul>
  )
}
