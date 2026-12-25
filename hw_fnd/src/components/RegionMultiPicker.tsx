import { useCallback, useEffect, useRef, useState } from 'react'
import { fetchOnbidEmds } from '../api/client'
import { useAuthStore } from '../store/authStore'
import { AUTH_REQUIRED_MESSAGE, useUiStore } from '../store/uiStore'
import { describeRegions, toPickerDepth } from '../utils/defaultRegions'
import { useDismiss } from '../utils/useDismiss'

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

function sortSido(names: string[]) {
  return [...names].sort((a, b) => sidoRank(a) - sidoRank(b) || a.localeCompare(b, 'ko'))
}

/**
 * 지역 복수 선택 — 시도 · 시군구 · 읍면동 세 칸에서 고른다.
 *
 * 값은 "시도", "시도>시군구", "시도>시군구>읍면동" 경로 목록이다 (시군구 이름은 시도마다 겹친다: 중구·동구).
 * 상위 지역을 고르면 그 안의 하위 선택은 지운다 — 상위가 이미 모두 포함한다.
 * 시도·시군구 이름을 한 번 누르면 그 아래 목록을 열고, 이미 열린 것을 한 번 더 누르면 통째로 체크(다시 누르면 해제)한다.
 * 창은 뒤가 비치게(75%) 띄우고, 바깥을 누르거나 Esc·마우스 휠·스크롤이면 닫힌다 (useDismiss).
 */
export function RegionMultiPicker({
  regions,
  value,
  onChange,
  sidoOnly,
  depth = 3,
  emptyHint = '선택한 지역이 없으면 전국을 봅니다',
  noneLabel = '전국',
  single,
}: {
  /** 시도 → 시군구 목록 (/api/auction-items/regions) */
  regions: Record<string, string[]>
  value: string[]
  onChange: (paths: string[]) => void
  /** 시도까지만 고르는 화면 (임대). 기본 지역을 불러올 때 시도로 줄인다 */
  sidoOnly?: boolean
  /** 몇 칸까지 — 3 은 시도·시군구·읍면동, 2 는 시도·시군구 (아파트 시세: 실거래는 시군구 단위) */
  depth?: 2 | 3
  /** 아무것도 안 골랐을 때 아래 줄 안내 */
  emptyHint?: string
  /** 아무것도 안 골랐을 때 칸에 적는 말 — 꼭 골라야 하는 입력칸에서는 '전국'이 아니다 */
  noneLabel?: string
  /**
   * 맨 아래 칸(시군구) 하나만 고른다 — 체크 칸·시도 통째 고르기·아래 칩 줄 없이, 누르면 그 하나로 바꾸고 창을 닫는다 (아파트 시세).
   * 시도는 눌러서 그 아래 목록을 열기만
   */
  single?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [sd, setSd] = useState<string | null>(null)
  const [sgg, setSgg] = useState<string | null>(null)
  const [emds, setEmds] = useState<Record<string, string[]>>({})
  const ref = useRef<HTMLDivElement>(null)

  // 고른 지역은 누를 때마다 바로 반영되므로 어떻게 닫히든 그대로 닫기만
  const close = useCallback(() => {
    setOpen(false)
    setSettingsOpen(false)
  }, [])
  useDismiss(open, ref, close)

  // 시군구를 열면 그 읍면동을 한 번만 불러 둔다
  useEffect(() => {
    if (!sd || !sgg || depth < 3) return
    const key = `${sd}>${sgg}`
    if (emds[key]) return
    fetchOnbidEmds(sd, sgg)
      .then((list) => setEmds((m) => ({ ...m, [key]: list })))
      .catch(() => setEmds((m) => ({ ...m, [key]: [] })))
  }, [sd, sgg, emds, depth])

  const covered = (path: string) => value.some((v) => path === v || path.startsWith(v + '>'))
  const coveredByAncestor = (path: string) => value.some((v) => path.startsWith(v + '>'))

  const toggle = (path: string) => {
    if (single) {
      onChange([path])
      close()
      return
    }
    if (value.includes(path)) {
      onChange(value.filter((v) => v !== path))
    } else {
      onChange([...value.filter((v) => !v.startsWith(path + '>')), path])
    }
  }

  const label =
    value.length === 0
      ? noneLabel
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
        aria-label={`지역: ${label}`}
        title={label}
        className={`${fieldClass} flex w-full min-w-0 items-center justify-between gap-2 text-left`}
      >
        {single && value.length === 1 ? (
          // 지도 위의 좁은 칸 — 휴대폰에서는 시도를 빼고(목록 창 머리에 있다) 시군구 이름이 다 보이게
          <span className="@container flex min-w-0 flex-1 gap-1">
            <span className="hidden min-w-0 shrink-[99] truncate @[8rem]:inline">{value[0].split('>')[0]}</span>
            <span className="min-w-0 truncate @max-[5.75rem]:text-xs @max-[5.75rem]:leading-5">{value[0].split('>').at(-1)}</span>
          </span>
        ) : (
          <span className="truncate">
            <span className="mr-1.5 text-neutral-400">지역</span>
            {label}
          </span>
        )}
        <Chevron />
      </button>

      {open && (
        <div
          className={`absolute left-0 z-40 mt-1 ${depth === 3 ? 'w-[min(640px,calc(100vw-3.5rem))]' : 'w-[min(460px,calc(100vw-3.5rem))]'} overflow-hidden rounded-xl border border-neutral-200 bg-white/75 shadow-xl backdrop-blur-sm dark:border-neutral-700 dark:bg-neutral-900/75`}
        >
          <div className={`grid ${depth === 3 ? 'grid-cols-3' : 'grid-cols-2'} divide-x divide-neutral-100 text-sm dark:divide-neutral-800`}>
            <Column title="시도">
              {sdList.map((name) => (
                <Row
                  key={name}
                  label={name}
                  checked={single ? value.some((v) => v.startsWith(name + '>')) : covered(name)}
                  disabled={false}
                  active={sd === name}
                  hasChildren
                  noCheck={single}
                  onCheck={() => toggle(name)}
                  // 열린 시도를 한 번 더 누르면 시도 전체 체크 (하나만 고르는 창은 열기만)
                  onOpen={() => (sd === name ? !single && toggle(name) : (setSd(name), setSgg(null)))}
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
                    hasChildren={depth === 3}
                    noCheck={single}
                    onCheck={() => toggle(path)}
                    // 열린 시군구를 한 번 더 누르면 시군구 전체 체크 (시도 전체가 이미 체크돼 있으면 그대로)
                    // 두 칸(시군구까지)이면 열 것이 없으니 바로 체크
                    onOpen={() => (depth < 3 ? !coveredByAncestor(path) && toggle(path) : sgg !== name ? setSgg(name) : !coveredByAncestor(path) && toggle(path))}
                  />
                )
              })}
            </Column>
            {depth === 3 && (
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
            )}
          </div>

          {settingsOpen && (
            <DefaultRegionMenu
              value={value}
              sidoOnly={sidoOnly ?? false}
              depth={depth}
              onApply={(paths) => onChange(paths)}
              onNeedLogin={close}
            />
          )}

          {!single && (
          <div className="flex flex-wrap items-center gap-1.5 border-t border-neutral-100 px-3 py-2.5 dark:border-neutral-800">
            {value.length === 0 && <span className="text-xs text-neutral-400">{emptyHint}</span>}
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
                onClick={() => close()}
                className="btn-accent cursor-pointer rounded-md px-3 py-1 text-xs font-semibold"
              >
                확인
              </button>
              <button
                type="button"
                onClick={() => setSettingsOpen((v) => !v)}
                aria-label="기본 지역 설정"
                aria-expanded={settingsOpen}
                title="기본 지역 설정"
                className={[
                  'flex h-[26px] w-[26px] cursor-pointer items-center justify-center rounded-md border',
                  settingsOpen
                    ? 'border-orange-300 bg-orange-50 text-orange-600 dark:border-orange-500/40 dark:bg-orange-500/10 dark:text-orange-300'
                    : 'border-neutral-200 text-neutral-500 hover:bg-neutral-100 dark:border-neutral-700 dark:text-neutral-400 dark:hover:bg-neutral-800',
                ].join(' ')}
              >
                <GearIcon />
              </button>
            </div>
          </div>
          )}
        </div>
      )}
    </div>
  )
}

/**
 * 톱니바퀴 — 로그인한 회원의 기본 지역을 정한다.
 * 정해 두면 공매·임대·분양 목록을 열 때 지역 칸이 그 값으로 채워진다.
 */
function DefaultRegionMenu({
  value,
  sidoOnly,
  depth,
  onApply,
  onNeedLogin,
}: {
  value: string[]
  sidoOnly: boolean
  depth: number
  onApply: (paths: string[]) => void
  onNeedLogin: () => void
}) {
  const me = useAuthStore((s) => s.me)
  const save = useAuthStore((s) => s.setDefaultRegions)
  const openAuthModal = useUiStore((s) => s.openAuthModal)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)

  const saved = me?.defaultRegions ?? []
  const savedHere = toPickerDepth(saved, sidoOnly, depth)
  const sameAsCurrent =
    saved.length === value.length && saved.every((p) => value.includes(p))

  const run = async (regions: string[], done: string) => {
    setBusy(true)
    setMessage(null)
    const r = await save(regions)
    setBusy(false)
    setMessage(r.ok ? { ok: true, text: done } : { ok: false, text: r.error })
  }

  const btn =
    'cursor-pointer rounded-md border border-neutral-200 px-2.5 py-1 text-xs text-neutral-700 hover:bg-neutral-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-800'

  return (
    <div className="border-t border-neutral-100 bg-neutral-50/60 px-3 py-3 dark:border-neutral-800 dark:bg-neutral-800/40">
      <div className="flex items-center gap-2">
        <span className="text-xs font-semibold text-neutral-600 dark:text-neutral-300">기본 지역</span>
        <span className="truncate text-xs text-neutral-500 dark:text-neutral-400">
          {me ? (saved.length ? describeRegions(saved) : '정해 둔 지역이 없어요 (전국)') : '로그인이 필요해요'}
        </span>
      </div>

      {!me ? (
        <div className="mt-2 flex items-center gap-2">
          <p className="text-xs text-neutral-500 dark:text-neutral-400">
            로그인하면 자주 보는 지역을 기본으로 정해 둘 수 있어요.
          </p>
          <button
            type="button"
            className="btn-accent ml-auto shrink-0 cursor-pointer rounded-md px-2.5 py-1 text-xs font-semibold"
            onClick={() => {
              onNeedLogin()
              openAuthModal(AUTH_REQUIRED_MESSAGE)
            }}
          >
            로그인
          </button>
        </div>
      ) : (
        <>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <button
              type="button"
              className={btn}
              disabled={busy || sameAsCurrent}
              onClick={() =>
                run(value, value.length ? `${describeRegions(value)}을(를) 기본 지역으로 정했어요` : '기본 지역을 전국으로 정했어요')
              }
            >
              {value.length ? '지금 고른 지역을 기본으로' : '전국을 기본으로'}
            </button>
            <button
              type="button"
              className={btn}
              disabled={busy || savedHere.length === 0}
              onClick={() => {
                onApply(savedHere)
                setMessage({ ok: true, text: '기본 지역을 불러왔어요' })
              }}
            >
              기본 지역 불러오기
            </button>
            <button
              type="button"
              className={btn}
              disabled={busy || saved.length === 0}
              onClick={() => run([], '기본 지역을 지웠어요')}
            >
              지우기
            </button>
          </div>
          {sidoOnly && saved.some((p) => p.includes('>')) && (
            <p className="mt-1.5 text-[11px] text-neutral-400">이 화면은 시도까지만 고를 수 있어 시도 단위로 불러와요.</p>
          )}
          {!sidoOnly && depth < 3 && saved.some((p) => p.split('>').length > depth) && (
            <p className="mt-1.5 text-[11px] text-neutral-400">이 화면은 시군구까지만 고를 수 있어 시군구 단위로 불러와요.</p>
          )}
        </>
      )}

      {message && (
        <p
          role="status"
          className={`mt-1.5 text-[11px] ${message.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}
        >
          {message.text}
        </p>
      )}
    </div>
  )
}

function GearIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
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
  noCheck,
  onCheck,
  onOpen,
}: {
  label: string
  checked: boolean
  disabled: boolean
  active: boolean
  hasChildren: boolean
  /** 체크 칸 없이 이름만 (하나만 고르는 창) */
  noCheck?: boolean
  onCheck: () => void
  onOpen: () => void
}) {
  return (
    <div
      className={[
        'flex items-center gap-2 px-3 py-1.5',
        // 창이 비치므로 줄 배경도 반투명으로
        active ? 'bg-neutral-500/15 dark:bg-white/10' : 'hover:bg-neutral-500/10 dark:hover:bg-white/5',
      ].join(' ')}
    >
      {!noCheck && (
        <input
          type="checkbox"
          checked={checked}
          disabled={disabled}
          onChange={onCheck}
          aria-label={`${label} 선택`}
          className="check h-3.5 w-3.5"
        />
      )}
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
