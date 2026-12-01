import { useEffect, useRef, useState } from 'react'
import { fetchOnbidEmds } from '../api/client'

/**
 * 시도를 찾는 사람이 많은 순서로 — 수도권(서울·경기·인천) → 광역시·세종 → 도(북쪽부터) → 제주.
 * 서버는 가나다순으로 주고 이름이 바뀌기도 하므로(강원도 → 강원특별자치도, 전남광주통합특별시) 앞글자로 맞춘다.
 * 광주가 들어간 통합시는 광역시 자리에 둔다. 목록에 없는 이름은 맨 뒤에 가나다순.
 */
const SIDO_ORDER = ['서울', '경기', '인천', '부산', '대구', '대전', '광주', '전남광주', '울산', '세종', '강원', '충청북', '충북', '충청남', '충남', '전북', '전라북', '전남', '전라남', '경상북', '경북', '경상남', '경남', '제주']

function sidoRank(name: string) {
  // 더 긴 접두어가 먼저 맞도록 ("전남광주" 가 "전남" 보다 우선)
  let best = -1
  let bestLen = 0
  SIDO_ORDER.forEach((prefix, i) => {
    if (name.startsWith(prefix) && prefix.length > bestLen) {
      best = i
      bestLen = prefix.length
    }
  })
  return best === -1 ? SIDO_ORDER.length : best
}

export function sortSido(names: string[]) {
  return [...names].sort((a, b) => sidoRank(a) - sidoRank(b) || a.localeCompare(b, 'ko'))
}

/**
 * 지역 복수 선택 — 시도 · 시군구 · 읍면동 세 칸에서 고른다.
 *
 * 값은 "시도", "시도>시군구", "시도>시군구>읍면동" 경로 목록이다 (시군구 이름은 시도마다 겹친다: 중구·동구).
 * 상위 지역을 고르면 그 안의 하위 선택은 지운다 — 상위가 이미 모두 포함한다.
 */
export function RegionMultiPicker({
  regions,
  value,
  onChange,
}: {
  /** 시도 → 시군구 목록 (/api/auction-items/regions) */
  regions: Record<string, string[]>
  value: string[]
  onChange: (paths: string[]) => void
}) {
  const [open, setOpen] = useState(false)
  const [sd, setSd] = useState<string | null>(null)
  const [sgg, setSgg] = useState<string | null>(null)
  const [emds, setEmds] = useState<Record<string, string[]>>({})
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('mousedown', onClick)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('mousedown', onClick)
      window.removeEventListener('keydown', onKey)
    }
  }, [open])

  // 시군구를 열면 그 읍면동을 한 번만 불러 둔다
  useEffect(() => {
    if (!sd || !sgg) return
    const key = `${sd}>${sgg}`
    if (emds[key]) return
    fetchOnbidEmds(sd, sgg)
      .then((list) => setEmds((m) => ({ ...m, [key]: list })))
      .catch(() => setEmds((m) => ({ ...m, [key]: [] })))
  }, [sd, sgg, emds])

  const covered = (path: string) => value.some((v) => path === v || path.startsWith(v + '>'))
  const coveredByAncestor = (path: string) => value.some((v) => path.startsWith(v + '>'))

  const toggle = (path: string) => {
    if (value.includes(path)) {
      onChange(value.filter((v) => v !== path))
    } else {
      onChange([...value.filter((v) => !v.startsWith(path + '>')), path])
    }
  }

  const label =
    value.length === 0
      ? '전국'
      : value.length === 1
        ? value[0].split('>').join(' ')
        : `${value[0].split('>').at(-1)} 외 ${value.length - 1}곳`

  const sdList = sortSido(Object.keys(regions))
  const sggList = sd ? (regions[sd] ?? []) : []
  const emdList = sd && sgg ? (emds[`${sd}>${sgg}`] ?? null) : null

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className={`${fieldClass} flex w-full min-w-0 items-center justify-between gap-2 text-left`}
      >
        <span className="truncate">
          <span className="mr-1.5 text-neutral-400">지역</span>
          {label}
        </span>
        <Chevron />
      </button>

      {open && (
        <div className="absolute left-0 z-40 mt-1 w-[min(640px,calc(100vw-3.5rem))] overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-xl dark:border-neutral-700 dark:bg-neutral-900">
          <div className="grid grid-cols-3 divide-x divide-neutral-100 text-sm dark:divide-neutral-800">
            <Column title="시도">
              {sdList.map((name) => (
                <Row
                  key={name}
                  label={name}
                  checked={covered(name)}
                  disabled={false}
                  active={sd === name}
                  hasChildren
                  onCheck={() => toggle(name)}
                  onOpen={() => (setSd(name), setSgg(null))}
                />
              ))}
            </Column>
            <Column title="시군구">
              {!sd && <Hint>시도를 먼저 고르세요</Hint>}
              {sggList.map((name) => {
                const path = `${sd}>${name}`
                return (
                  <Row
                    key={path}
                    label={name}
                    checked={covered(path)}
                    disabled={coveredByAncestor(path)}
                    active={sgg === name}
                    hasChildren
                    onCheck={() => toggle(path)}
                    onOpen={() => setSgg(name)}
                  />
                )
              })}
            </Column>
            <Column title="읍면동">
              {!sgg && <Hint>시군구를 먼저 고르세요</Hint>}
              {sgg && emdList === null && <Hint>불러오는 중…</Hint>}
              {emdList?.map((name) => {
                const path = `${sd}>${sgg}>${name}`
                return (
                  <Row
                    key={path}
                    label={name}
                    checked={covered(path)}
                    disabled={coveredByAncestor(path)}
                    active={false}
                    hasChildren={false}
                    onCheck={() => toggle(path)}
                    onOpen={() => toggle(path)}
                  />
                )
              })}
            </Column>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 border-t border-neutral-100 px-3 py-2.5 dark:border-neutral-800">
            {value.length === 0 && <span className="text-xs text-neutral-400">선택한 지역이 없으면 전국을 봅니다</span>}
            {value.map((path) => (
              <button
                key={path}
                type="button"
                onClick={() => toggle(path)}
                className="flex cursor-pointer items-center gap-1 rounded-full border border-orange-300 bg-orange-50 px-2 py-0.5 text-xs text-orange-700 hover:bg-orange-100 dark:border-orange-500/40 dark:bg-orange-500/10 dark:text-orange-300"
                aria-label={`${path.split('>').join(' ')} 빼기`}
              >
                {path.split('>').join(' ')}
                <span aria-hidden>×</span>
              </button>
            ))}
            <div className="ml-auto flex gap-1.5">
              {value.length > 0 && (
                <button
                  type="button"
                  onClick={() => onChange([])}
                  className="cursor-pointer rounded-md px-2 py-1 text-xs text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800"
                >
                  모두 지우기
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="btn-accent cursor-pointer rounded-md px-3 py-1 text-xs font-semibold"
              >
                확인
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function Column({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col">
      <p className="border-b border-neutral-100 px-3 py-2 text-xs font-semibold text-neutral-400 dark:border-neutral-800">
        {title}
      </p>
      <div className="max-h-72 overflow-y-auto py-1">{children}</div>
    </div>
  )
}

function Row({
  label,
  checked,
  disabled,
  active,
  hasChildren,
  onCheck,
  onOpen,
}: {
  label: string
  checked: boolean
  disabled: boolean
  active: boolean
  hasChildren: boolean
  onCheck: () => void
  onOpen: () => void
}) {
  return (
    <div
      className={[
        'flex items-center gap-2 px-3 py-1.5',
        active ? 'bg-neutral-100 dark:bg-neutral-800' : 'hover:bg-neutral-50 dark:hover:bg-neutral-800/60',
      ].join(' ')}
    >
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={onCheck}
        aria-label={`${label} 선택`}
        className="h-3.5 w-3.5 shrink-0 cursor-pointer accent-orange-600 disabled:cursor-default"
      />
      <button
        type="button"
        onClick={onOpen}
        className={[
          'flex min-w-0 flex-1 cursor-pointer items-center justify-between text-left',
          checked ? 'font-medium text-orange-700 dark:text-orange-300' : 'text-neutral-700 dark:text-neutral-200',
        ].join(' ')}
      >
        <span className="truncate">{label}</span>
        {hasChildren && <span className="text-neutral-300 dark:text-neutral-600">›</span>}
      </button>
    </div>
  )
}

function Hint({ children }: { children: React.ReactNode }) {
  return <p className="px-3 py-2 text-xs text-neutral-400">{children}</p>
}

function Chevron() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="shrink-0 text-neutral-400" aria-hidden>
      <path d="m6 9 6 6 6-6" />
    </svg>
  )
}

/** 목록 화면 입력칸과 같은 모양 */
export const fieldClass =
  'h-10 rounded-lg border border-neutral-200 bg-white px-3 text-sm text-neutral-800 outline-none hover:border-neutral-300 focus:border-orange-500 disabled:opacity-40 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-100 dark:hover:border-neutral-600 dark:focus:border-orange-400'
