import { useMemo } from 'react'
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { useShallow } from 'zustand/react/shallow'
import {
  type MeView,
  ApiError,
  createCredentials as apiCreateCredentials,
  FAVORITE_TYPES,
  type FavoriteSnapshot,
  type FavoriteType,
  type FavoriteView,
  addFavorite,
  deleteMe,
  fetchFavorites,
  fetchMe,
  importFavorites,
  removeFavorite,
  type Purpose,
  saveDefaultRegions,
  saveGuided,
  savePurpose,
  type SellerKind,
  saveSeller,
  saveSellerChat,
  saveWorkplace,
  clearWorkplace,
  login as apiLogin,
  setAuthTokenProvider,
  signup as apiSignup,
  unlinkSocial as apiUnlinkSocial,
  updateMe,
} from '../api/client'
import { agreeTerms, saveAiJudge } from '../api/safety'
import { TERMS_VERSION } from '../legal/version'
import { isTokenExpired, tokenExpiresAt } from '../utils/jwt'
import { useUiStore } from './uiStore'

/**
 * 로그인 상태. 회원 정보는 백엔드(Spring Security + JWT)에 있고, 여기에는 토큰과 내 정보 사본만 둔다.
 *
 * 관심 단지·관심 물건은 서버(favorite 테이블)에 저장한다. 예전 버전에서 브라우저에만 저장했던 것은
 * 로그인할 때 한 번 서버로 옮기고 지운다.
 */
interface Preferences {
  /** 관심 경매·공매 물건 */
  likedAuctionIds: string[]
  /** 관심 아파트 단지 */
  likedComplexIds: string[]
}

const EMPTY_PREFS: Preferences = {
  likedAuctionIds: [],
  likedComplexIds: [],
}

type Result = { ok: true } | { ok: false; error: string }

interface AuthState {
  token: string | null
  me: MeView | null
  prefs: Record<string, Preferences>
  /** 서버에 저장된 관심 목록 id (저장하지 않고 로그인할 때마다 받는다) */
  favorites: Favorites
  /**
   * 관심 목록의 내용(이름·주소·좌표), 최근에 담은 것부터 — 아직 받지 않았으면 null. 하트를 꺼도 여기서는 빼지 않는다
   * (보고 있는 것이 갑자기 사라지지 않게 — 지금 담긴 것은 favorites 로 거른다)
   */
  favoriteViews: FavoriteView[] | null

  /** 약관 동의까지 받고 부른다 */
  signup: (input: { id: string; password: string; email: string; phone: string; address: string }) => Promise<Result>
  login: (id: string, password: string) => Promise<Result>
  /** 소셜 로그인 콜백에서 받은 토큰으로 로그인 */
  acceptToken: (token: string) => Promise<Result>
  refreshMe: () => Promise<void>
  /** 서버 관심 목록을 받고, 브라우저에만 있던 것은 서버로 옮긴다 */
  loadFavorites: () => Promise<void>
  logout: () => void
  updateProfile: (
    currentPassword: string,
    patch: Partial<Pick<MeView, 'email' | 'phone' | 'address'>>,
  ) => Promise<Result>
  createCredentials: (loginId: string, password: string) => Promise<Result>
  /** 지역 검색 기본값 저장. 빈 목록이면 지운다 */
  setDefaultRegions: (regions: string[]) => Promise<Result>
  /** 다니는 곳 저장 — null 이면 지운다. 매물 상세의 출퇴근 경로가 여기까지 잰다 */
  setWorkplace: (workplace: { name?: string | null; address?: string | null; lat?: number | null; lng?: number | null } | null) => Promise<Result>
  /** 마지막으로 쓴 화면(구매자·판매자) 저장 — 화면은 store/mode 로 바꾼다 */
  setPurpose: (purpose: Purpose | null) => Promise<Result>
  /** 판매자 등록·유형 바꾸기 */
  setSeller: (kind: SellerKind) => Promise<Result>
  /** 관심 누른 매물의 판매자가 먼저 채팅을 보내도 되는지 */
  setSellerChat: (ok: boolean) => Promise<Result>
  /** 약관 동의 — 소셜로 가입했거나 약관이 바뀐 뒤 처음 들어왔을 때 */
  agreeTerms: () => Promise<Result>
  /** 이용 가이드를 봤거나 생략했다 — 다음부터 저절로 뜨지 않는다 */
  markGuided: () => Promise<void>
  /** 비매너 신고를 AI 가 판단해도 되는지 */
  setAiJudge: (ok: boolean) => Promise<Result>
  unlinkSocial: (provider: string) => Promise<Result>
  deleteAccount: (currentPassword: string) => Promise<Result>
  toggleLikeAuction: (auctionId: string) => void
  toggleLikeComplex: (complexId: string) => void
  /** 관심 넣고 빼기. 넣을 때 이름·주소·좌표를 함께 보내면 관심 탭 지도에 바로 보인다 */
  toggleFavorite: (type: FavoriteType, id: string, snapshot?: FavoriteSnapshot) => void
}

export type Favorites = Record<FavoriteType, string[]>

function errorText(err: unknown): string {
  if (err instanceof ApiError) return err.message
  if (err instanceof Error) return err.message
  return '요청을 처리하지 못했어요.'
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => {
      /** 로그인한 회원의 선호 목록을 고친다 */
      const updatePrefs = (fn: (p: Preferences) => Partial<Preferences>) => {
        const me = get().me
        if (!me) return
        const current = { ...EMPTY_PREFS, ...get().prefs[me.id] }
        set({ prefs: { ...get().prefs, [me.id]: { ...current, ...fn(current) } } })
      }

      const EMPTY_FAVORITES: Favorites = { COMPLEX: [], AUCTION: [], RENTAL: [], PRESALE: [], LISTING: [] }

      const group = (list: FavoriteView[]): Favorites =>
        Object.fromEntries(
          FAVORITE_TYPES.map((t) => [t, list.filter((f) => f.targetType === t).map((f) => f.targetId)]),
        ) as Favorites

      /** 하트마다 마지막 요청 — 켜자마자 끄면(추천에서 되돌리기) 앞 요청이 끝난 뒤에 보낸다. 뒤바뀌면 서버에는 켜진 채로 남는다 */
      const sending = new Map<string, Promise<void>>()

      /** 낙관적으로 먼저 바꾸고, 서버가 거절하면 그것만 되돌린다 */
      const toggleFavorite = async (type: FavoriteType, id: string, snapshot?: FavoriteSnapshot) => {
        const me = get().me
        if (!me) return
        const views = get().favoriteViews
        const on = get().favorites[type].includes(id)
        const show = (liked: boolean) =>
          set(({ favorites: f }) => ({ favorites: { ...f, [type]: liked ? [...f[type].filter((v) => v !== id), id] : f[type].filter((v) => v !== id) } }))
        show(!on)
        if (!on && views) {
          const known = views.find((v) => v.targetType === type && v.targetId === id)
          const s = snapshot
          const added: FavoriteView = known ?? {
            targetType: type,
            targetId: id,
            createdAt: new Date().toISOString(),
            title: s?.title ?? null,
            subtitle: s?.subtitle ?? null,
            address: s?.address ?? null,
            lat: s?.lat ?? null,
            lng: s?.lng ?? null,
            dueDate: s?.dueDate ?? null,
          }
          set({ favoriteViews: [added, ...views.filter((v) => v !== known)] })
        }
        const key = `${type}:${id}`
        const send = async () => {
          try {
            if (on) {
              await removeFavorite(type, id)
              return
            }
            // 이름·좌표를 모르고 담은 것(공매 등)은 서버가 채워 준 것으로 바꾼다
            const saved = await addFavorite(type, id, snapshot)
            if (type === 'LISTING' && get().me?.sellerChatOk === null) useUiStore.getState().askSellerChat()
            set((now) => ({ favoriteViews: now.favoriteViews?.map((v) => (v.targetType === type && v.targetId === id ? saved : v)) ?? null }))
          } catch {
            // 그 사이에 또 눌렀으면 뒤의 요청이 정한다. 끈 것은 목록에서 빼지 않았으므로 넣은 것만 뺀다
            if (get().me?.id !== me.id || sending.get(key) !== mine) return
            show(on)
            if (!on) set((now) => ({ favoriteViews: now.favoriteViews?.filter((v) => v.targetType !== type || v.targetId !== id) ?? null }))
          }
        }
        const mine: Promise<void> = (sending.get(key) ?? Promise.resolve()).then(send)
        sending.set(key, mine)
        await mine
        if (sending.get(key) === mine) sending.delete(key)
      }

      return {
        token: null,
        me: null,
        prefs: {},
        favorites: EMPTY_FAVORITES,
        favoriteViews: null,

        loadFavorites: async () => {
          const me = get().me
          if (!me) {
            set({ favorites: EMPTY_FAVORITES, favoriteViews: null })
            return
          }
          try {
            const local = get().prefs[me.id]
            const complexIds = local?.likedComplexIds ?? []
            const auctionIds = local?.likedAuctionIds ?? []
            const list =
              complexIds.length || auctionIds.length
                ? await importFavorites(complexIds, auctionIds)
                : await fetchFavorites()
            if (complexIds.length || auctionIds.length) {
              updatePrefs(() => ({ likedComplexIds: [], likedAuctionIds: [] }))
            }
            // 받는 사이에 로그아웃했거나 다른 사람으로 바뀌었으면 버린다
            if (get().me?.id === me.id) set({ favorites: group(list), favoriteViews: list })
          } catch {
            // 백엔드가 꺼져 있으면 다음 로그인 때 다시 받는다 — 기다리는 화면(시세 지도의 첫 자리)은 빈 것으로 보고 넘어가게
            if (get().me?.id === me.id) set((s) => ({ favoriteViews: s.favoriteViews ?? [] }))
          }
        },

        signup: async ({ id, password, email, phone, address }) => {
          try {
            const res = await apiSignup({ loginId: id, password, email, phone, address, termsVersion: TERMS_VERSION })
            set({ token: res.token, me: res.me, favoriteViews: null })
            void get().loadFavorites()
            return { ok: true }
          } catch (err) {
            return { ok: false, error: errorText(err) }
          }
        },

        login: async (id, password) => {
          try {
            const res = await apiLogin({ loginId: id, password })
            set({ token: res.token, me: res.me, favoriteViews: null })
            void get().loadFavorites()
            return { ok: true }
          } catch (err) {
            return { ok: false, error: errorText(err) }
          }
        },

        acceptToken: async (token) => {
          set({ token })
          try {
            set({ me: await fetchMe(), favoriteViews: null })
            void get().loadFavorites()
            return { ok: true }
          } catch (err) {
            set({ token: null, me: null })
            return { ok: false, error: errorText(err) }
          }
        },

        refreshMe: async () => {
          if (!get().token) return
          try {
            set({ me: await fetchMe() })
            await get().loadFavorites()
          } catch (err) {
            if (err instanceof ApiError && err.status === 401) set({ token: null, me: null, favorites: EMPTY_FAVORITES, favoriteViews: null })
            else set((s) => ({ favoriteViews: s.favoriteViews ?? [] }))
          }
        },

        logout: () => set({ token: null, me: null, favorites: EMPTY_FAVORITES, favoriteViews: null }),

        updateProfile: async (currentPassword, patch) => {
          try {
            set({ me: await updateMe({ currentPassword, ...patch }) })
            return { ok: true }
          } catch (err) {
            return { ok: false, error: errorText(err) }
          }
        },

        createCredentials: async (loginId, password) => {
          try {
            const res = await apiCreateCredentials({ loginId, password })
            set({ token: res.token, me: res.me })
            return { ok: true }
          } catch (err) {
            return { ok: false, error: errorText(err) }
          }
        },

        setWorkplace: async (workplace) => {
          try {
            set({ me: workplace ? await saveWorkplace(workplace) : await clearWorkplace() })
            return { ok: true }
          } catch (err) {
            return { ok: false, error: errorText(err) }
          }
        },

        setDefaultRegions: async (regions) => {
          try {
            set({ me: await saveDefaultRegions(regions) })
            return { ok: true }
          } catch (err) {
            return { ok: false, error: errorText(err) }
          }
        },

        setPurpose: async (purpose) => {
          try {
            set({ me: await savePurpose(purpose) })
            return { ok: true }
          } catch (err) {
            return { ok: false, error: errorText(err) }
          }
        },

        setSeller: async (kind) => {
          try {
            set({ me: await saveSeller(kind) })
            return { ok: true }
          } catch (err) {
            return { ok: false, error: errorText(err) }
          }
        },

        setSellerChat: async (ok) => {
          try {
            set({ me: await saveSellerChat(ok) })
            return { ok: true }
          } catch (err) {
            return { ok: false, error: errorText(err) }
          }
        },

        agreeTerms: async () => {
          try {
            set({ me: await agreeTerms(TERMS_VERSION) })
            return { ok: true }
          } catch (err) {
            return { ok: false, error: errorText(err) }
          }
        },

        markGuided: async () => {
          const before = get().me
          if (!before || before.guided !== false) return
          // 누르는 순간 닫힌다. 저장하지 못했으면 이번에만 안 뜨고 다음 로그인에 다시 뜬다
          set({ me: { ...before, guided: true } })
          await saveGuided().catch(() => {})
        },

        setAiJudge: async (ok) => {
          try {
            set({ me: await saveAiJudge(ok) })
            return { ok: true }
          } catch (err) {
            return { ok: false, error: errorText(err) }
          }
        },

        unlinkSocial: async (provider) => {
          try {
            set({ me: await apiUnlinkSocial(provider) })
            return { ok: true }
          } catch (err) {
            return { ok: false, error: errorText(err) }
          }
        },

        deleteAccount: async (currentPassword) => {
          const me = get().me
          try {
            await deleteMe(currentPassword)
            const prefs = { ...get().prefs }
            if (me) delete prefs[me.id]
            set({ token: null, me: null, prefs, favorites: EMPTY_FAVORITES, favoriteViews: null })
            return { ok: true }
          } catch (err) {
            return { ok: false, error: errorText(err) }
          }
        },

        toggleLikeAuction: (id) => void toggleFavorite('AUCTION', id),
        toggleLikeComplex: (id) => void toggleFavorite('COMPLEX', id),
        toggleFavorite: (type, id, snapshot) => void toggleFavorite(type, id, snapshot),
      }
    },
    {
      name: 'hw-auth',
      version: 4,
      // v3 까지는 비밀번호까지 브라우저에 저장하던 목업 계정이었다. 서버 회원으로 바뀌었으니 버린다.
      migrate: () => ({ token: null, me: null, prefs: {} }),
      partialize: (s) => ({ token: s.token, me: s.me, prefs: s.prefs }),
    },
  ),
)

export const SESSION_EXPIRED_MESSAGE = '로그인이 만료됐어요. 다시 로그인해 주세요.'

/** 토큰이 끝났거나 서버가 거절했다 — 조용히 로그아웃하고 로그인 창으로 다시 로그인하게 안내한다 */
function expireSession() {
  if (!useAuthStore.getState().token) return
  useAuthStore.getState().logout()
  useUiStore.getState().openAuthModal(SESSION_EXPIRED_MESSAGE)
}

// API 클라이언트가 요청마다 최신 토큰을 싣고, 401 이 오면 로그아웃시킨다
setAuthTokenProvider(() => useAuthStore.getState().token, expireSession)

// 만료 시각(로그인 후 7일)에 맞춰 스스로 로그아웃한다. 탭을 오래 재워 두면 타이머가 늦으므로 다시 볼 때도 확인한다
let expiryTimer: ReturnType<typeof setTimeout> | undefined
function watchExpiry(token: string | null) {
  clearTimeout(expiryTimer)
  if (!token) return
  if (isTokenExpired(token)) {
    expireSession()
    return
  }
  const exp = tokenExpiresAt(token)
  if (exp == null) return
  // setTimeout 은 약 24.8일이 한도 — 그보다 길면 그때 다시 잰다
  const wait = Math.min(exp - 30_000 - Date.now(), 2 ** 31 - 1)
  expiryTimer = setTimeout(() => watchExpiry(useAuthStore.getState().token), Math.max(wait, 0))
}
useAuthStore.subscribe((s, prev) => {
  if (s.token !== prev.token) watchExpiry(s.token)
})
watchExpiry(useAuthStore.getState().token)
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') watchExpiry(useAuthStore.getState().token)
  })
}

export type CurrentUser = MeView & Preferences & { /** 화면 표기용 이름 */ id: string; memberId: string }

/** 현재 로그인한 사용자 정보 (없으면 undefined). id 는 화면에 보일 이름이다 */
export function useCurrentUser(): CurrentUser | undefined {
  const picked = useAuthStore(
    useShallow((s) => ({ me: s.me, prefs: s.me ? s.prefs[s.me.id] : undefined, favorites: s.favorites })),
  )
  const { me, prefs, favorites } = picked
  return useMemo(
    () =>
      me
        ? {
            ...me,
            ...EMPTY_PREFS,
            ...prefs,
            likedComplexIds: favorites.COMPLEX,
            likedAuctionIds: favorites.AUCTION,
            id: me.displayName,
            memberId: me.id,
          }
        : undefined,
    [me, prefs, favorites],
  )
}
