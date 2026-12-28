import { useEffect } from 'react'
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { ApiError, type FavoriteSnapshot, type FavoriteType, addFavorite } from '../api/client'
import { type Wish, addPass, clearPasses, deleteHomeWish, fetchHomeWish, fetchPasses, hidePass, importPasses, removePass, saveHomeWish } from '../api/home'
import { useAuthStore } from './authStore'
import { useUiStore } from './uiStore'

/**
 * 집 구하기 — 인터뷰 답, 넘긴 것, 좋아요. 회원은 서버에(좋아요는 관심 목록), 로그인하지 않았으면 이 브라우저에만 둔다.
 * 로그인하면 이 브라우저에 두었던 것을 회원에게 옮긴다. 이미 저장해 둔 답이 있으면 덮어쓰지 않고 어느 쪽을 쓸지 묻는다 (otherWish)
 */
interface Like {
  type: FavoriteType
  id: string
  snapshot?: FavoriteSnapshot
}
/** 추천에서 안 보기로 한 것 — 넘긴 것과 달리 '다시 보기'로 돌아오지 않는다 (회원정보에서 하나씩 푼다) */
export interface Hidden {
  type: FavoriteType
  id: string
  title: string
}
interface Guest {
  wish: Wish | null
  /** "LISTING:id" — 최근 것이 뒤 */
  passes: string[]
  /** 최근 것이 앞 */
  hidden: Hidden[]
  likes: Like[]
}
interface FindState {
  guest: Guest
  /** 로그인한 회원의 것 — 서버에서 받은 사본 */
  mine: { id: string; wish: Wish | null; passes: string[]; hidden: Hidden[]; /** 관심으로 옮기는 중인 것 — 그동안에도 추천에 다시 나오지 않게 */ moving: string[] } | null
}

const EMPTY: Guest = { wish: null, passes: [], hidden: [], likes: [] }
/** 브라우저에 두는 수 — 서버가 한 번에 옮겨 받는 수와 같다 */
const MAX_LOCAL = 500

export const useFindStore = create<FindState>()(
  persist((): FindState => ({ guest: EMPTY, mine: null }), {
    name: 'hw-find',
    partialize: (s) => ({ guest: s.guest }),
    // 예전에 저장한 것에는 없는 칸이 있을 수 있다
    merge: (saved, now) => ({ ...now, guest: { ...EMPTY, ...(saved as Partial<FindState> | undefined)?.guest } }),
  }),
)

const setGuest = (patch: Partial<Guest>) => useFindStore.setState((s) => ({ guest: { ...s.guest, ...patch } }))
const setMine = (patch: Partial<{ wish: Wish | null; passes: string[]; hidden: Hidden[] }>) => useFindStore.setState((s) => (s.mine ? { mine: { ...s.mine, ...patch } } : {}))

export const keyOf = (type: FavoriteType, id: string) => `${type}:${id}`
const withHidden = (all: Hidden[], more: Hidden[]) => [...more.filter((h) => !all.some((x) => x.type === h.type && x.id === h.id)), ...all]
const typeOf = (key: string) => key.slice(0, key.indexOf(':')) as FavoriteType
const idOf = (key: string) => key.slice(key.indexOf(':') + 1)

let loading: string | null = null
/** 회원의 답과 넘긴 것을 한 번 받고, 이 브라우저에 두었던 것을 옮긴다 */
async function loadMine(id: string) {
  if (loading === id || useFindStore.getState().mine?.id === id) return
  loading = id
  // 못 받으면 없는 것으로 — 지도와 추천은 그대로 쓸 수 있게
  // 관심까지 받고 나서 추천을 연다 — 이미 좋아요한 것이 다시 나오지 않게
  const [wish, passes] = await Promise.all([fetchHomeWish().catch(() => null), fetchPasses().catch(() => []), useAuthStore.getState().loadFavorites()])
  loading = null
  if (useAuthStore.getState().me?.id !== id) return
  const { guest } = useFindStore.getState()
  const known = passes.filter((p) => !p.hidden).map((p) => keyOf(p.targetType, p.targetId))
  const hidden = passes.filter((p) => p.hidden).map((p): Hidden => ({ type: p.targetType, id: p.targetId, title: p.title ?? '이름 없음' }))
  const same = JSON.stringify(wish) === JSON.stringify(guest.wish)
  useFindStore.setState({
    mine: { id, wish: wish ?? guest.wish, passes: [...new Set([...known, ...guest.passes])], hidden: withHidden(hidden, guest.hidden), moving: guest.likes.map((l) => keyOf(l.type, l.id)) },
    guest: { ...EMPTY, wish: wish && !same ? guest.wish : null },
  })
  try {
    if (!wish && guest.wish) await saveHomeWish(guest.wish)
    if (guest.passes.length || guest.hidden.length)
      await importPasses([
        ...guest.hidden.map((h) => ({ targetType: h.type, targetId: h.id, hidden: true, title: h.title })),
        ...guest.passes.map((k) => ({ targetType: typeOf(k), targetId: idOf(k) })),
      ])
    if (guest.likes.length) {
      await Promise.all(guest.likes.map((l) => addFavorite(l.type, l.id, l.snapshot)))
      await useAuthStore.getState().loadFavorites()
      if (guest.likes.some((l) => l.type === 'LISTING') && useAuthStore.getState().me?.sellerChatOk === null) useUiStore.getState().askSellerChat()
    }
  } catch {
    // 옮기지 못한 것은 다음에 다시 — 화면은 옮긴 것처럼 이어 간다
    setGuest({ likes: guest.likes, passes: guest.passes, hidden: guest.hidden, ...(wish ? {} : { wish: guest.wish }) })
  }
}
useAuthStore.subscribe((s, prev) => {
  if (s.me?.id !== prev.me?.id && !s.me) useFindStore.setState({ mine: null })
})

/** 인터뷰 답과 이미 정한 것들. ready 는 서버에서 다 받았는지 — 손님은 늘 true */
export function useFind() {
  const member = useAuthStore((s) => s.me?.id ?? null)
  const guest = useFindStore((s) => s.guest)
  const mine = useFindStore((s) => s.mine)
  useEffect(() => {
    if (member) void loadMine(member)
  }, [member])
  const own = member != null && mine?.id === member ? mine : null
  return {
    member,
    ready: member == null || own != null,
    wish: member == null ? guest.wish : (own?.wish ?? null),
    passes: member == null ? guest.passes : (own?.passes ?? []),
    hidden: member == null ? guest.hidden : (own?.hidden ?? []),
    /** 로그인하기 전에 이 브라우저에서 새로 답한 것 — 저장해 둔 답과 다르다 */
    otherWish: own?.wish ? guest.wish : null,
    guestLikes: member == null ? guest.likes : [],
  }
}

/** 이미 좋아요했거나 넘겼거나 안 보기로 한 것 */
export function decidedKeys(types: readonly FavoriteType[]): string[] {
  const { me, favorites } = useAuthStore.getState()
  const { guest, mine } = useFindStore.getState()
  const liked = me ? [...types.flatMap((t) => favorites[t].map((id) => keyOf(t, id))), ...(mine?.moving ?? [])] : guest.likes.map((l) => keyOf(l.type, l.id))
  const { passes, hidden } = (me ? mine : guest) ?? EMPTY
  return [...new Set([...liked, ...passes, ...hidden.map((h) => keyOf(h.type, h.id))])].filter((k) => types.includes(typeOf(k)))
}

type Result = { ok: true } | { ok: false; error: string }

export async function saveWish(wish: Wish): Promise<Result> {
  if (!useAuthStore.getState().me) {
    setGuest({ wish })
    return { ok: true }
  }
  const before = useFindStore.getState().mine?.wish ?? null
  setMine({ wish })
  try {
    setMine({ wish: await saveHomeWish(wish) })
    return { ok: true }
  } catch (e) {
    setMine({ wish: before })
    return { ok: false, error: e instanceof ApiError ? e.message : '답을 저장하지 못했어요. 잠시 뒤 다시 해 주세요.' }
  }
}

export async function forgetWish(): Promise<Result> {
  if (useAuthStore.getState().me) {
    try {
      await deleteHomeWish()
    } catch (e) {
      return { ok: false, error: e instanceof ApiError ? e.message : '답을 지우지 못했어요. 잠시 뒤 다시 해 주세요.' }
    }
    setMine({ wish: null })
  }
  setGuest({ wish: null })
  return { ok: true }
}

/** 로그인하기 전에 답한 것을 어떻게 할지 — 쓰면 저장해 둔 답을 바꾼다 */
export async function settleOtherWish(use: boolean): Promise<Result> {
  const { wish } = useFindStore.getState().guest
  if (use && wish) {
    const saved = await saveWish(wish)
    if (!saved.ok) return saved
  }
  setGuest({ wish: null })
  return { ok: true }
}

// ── 좋아요와 넘기기 — 화면은 바로 바뀌고 서버에는 뒤에서 ──

export function like({ type, id, snapshot }: Like) {
  const { me, favorites, toggleFavorite } = useAuthStore.getState()
  if (me) {
    if (!favorites[type].includes(id)) toggleFavorite(type, id, snapshot)
    return
  }
  const { likes } = useFindStore.getState().guest
  if (!likes.some((l) => l.type === type && l.id === id)) setGuest({ likes: [...likes, { type, id, snapshot }].slice(-MAX_LOCAL) })
}

export function unlike(type: FavoriteType, id: string) {
  const { me, favorites, toggleFavorite } = useAuthStore.getState()
  if (!me) setGuest({ likes: useFindStore.getState().guest.likes.filter((l) => l.type !== type || l.id !== id) })
  else if (favorites[type].includes(id)) toggleFavorite(type, id)
}

export function pass(type: FavoriteType, id: string) {
  const key = keyOf(type, id)
  const add = (passes: string[]) => [...passes.filter((k) => k !== key), key]
  if (useAuthStore.getState().me) {
    setMine({ passes: add(useFindStore.getState().mine?.passes ?? []) })
    void addPass(type, id).catch(() => {}) // 다음에 한 번 더 보일 뿐이다
  } else setGuest({ passes: add(useFindStore.getState().guest.passes).slice(-MAX_LOCAL) })
}

export function unpass(type: FavoriteType, id: string) {
  const without = (passes: string[]) => passes.filter((k) => k !== keyOf(type, id))
  if (useAuthStore.getState().me) {
    setMine({ passes: without(useFindStore.getState().mine?.passes ?? []) })
    void removePass(type, id).catch(() => {})
  } else setGuest({ passes: without(useFindStore.getState().guest.passes) })
}

const isAt = (type: FavoriteType, id: string) => (h: Hidden) => h.type === type && h.id === id

/** 추천에서 안 보기 — 이 매물·공고 하나만. 사람을 막는 것(차단)과는 다르다 */
export function hide(what: Hidden) {
  const key = keyOf(what.type, what.id)
  const change = (now: { passes: string[]; hidden: Hidden[] }) => ({ passes: now.passes.filter((k) => k !== key), hidden: withHidden(now.hidden, [what]) })
  if (useAuthStore.getState().me) {
    setMine(change(useFindStore.getState().mine ?? EMPTY))
    void hidePass(what.type, what.id, what.title).catch(() => {}) // 다음에 한 번 더 보일 뿐이다
  } else {
    const next = change(useFindStore.getState().guest)
    setGuest({ ...next, hidden: next.hidden.slice(0, MAX_LOCAL) })
  }
}

/** 다시 추천받기 */
export function unhide(type: FavoriteType, id: string) {
  const without = (hidden: Hidden[]) => hidden.filter((h) => !isAt(type, id)(h))
  if (useAuthStore.getState().me) {
    setMine({ hidden: without(useFindStore.getState().mine?.hidden ?? []) })
    void removePass(type, id).catch(() => {})
  } else setGuest({ hidden: without(useFindStore.getState().guest.hidden) })
}

/** 이것을 추천에서 안 보기로 했는지 */
export const useHidden = (type: FavoriteType, id: string) => useFind().hidden.some(isAt(type, id))

/** 넘긴 것을 모두 다시 보기 */
export async function reviewPassed(types: FavoriteType[]) {
  const without = (passes: string[]) => passes.filter((k) => !types.includes(typeOf(k)))
  if (useAuthStore.getState().me) {
    setMine({ passes: without(useFindStore.getState().mine?.passes ?? []) })
    await clearPasses(types).catch(() => {})
  } else setGuest({ passes: without(useFindStore.getState().guest.passes) })
}
