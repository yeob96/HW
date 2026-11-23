import { useMemo } from 'react'
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { useShallow } from 'zustand/react/shallow'
import {
  type MeView,
  ApiError,
  createCredentials as apiCreateCredentials,
  deleteMe,
  fetchMe,
  login as apiLogin,
  setAuthTokenProvider,
  signup as apiSignup,
  unlinkSocial as apiUnlinkSocial,
  updateMe,
} from '../api/client'

/**
 * 로그인 상태. 회원 정보는 백엔드(Spring Security + JWT)에 있고, 여기에는 토큰과 내 정보 사본만 둔다.
 *
 * 관심 지역·매물 좋아요는 아직 서버 저장소가 없어 브라우저에 회원별로 남긴다.
 * TODO(관심목록 서버 저장): 백엔드에 favorites 테이블을 만들고 옮긴다.
 */
interface Preferences {
  likedDongCodes: string[]
  dislikedDongCodes: string[]
  likedTransactionIds: string[]
  dislikedTransactionIds: string[]
  /** 관심 경매·공매 물건 */
  likedAuctionIds: string[]
  /** 관심 아파트 단지 */
  likedComplexIds: string[]
}

const EMPTY_PREFS: Preferences = {
  likedDongCodes: [],
  dislikedDongCodes: [],
  likedTransactionIds: [],
  dislikedTransactionIds: [],
  likedAuctionIds: [],
  likedComplexIds: [],
}

type Result = { ok: true } | { ok: false; error: string }

interface AuthState {
  token: string | null
  me: MeView | null
  prefs: Record<string, Preferences>

  signup: (input: { id: string; password: string; email: string; phone: string; address: string }) => Promise<Result>
  login: (id: string, password: string) => Promise<Result>
  /** 소셜 로그인 콜백에서 받은 토큰으로 로그인 */
  acceptToken: (token: string) => Promise<Result>
  refreshMe: () => Promise<void>
  logout: () => void
  updateProfile: (
    currentPassword: string,
    patch: Partial<Pick<MeView, 'email' | 'phone' | 'address'>>,
  ) => Promise<Result>
  createCredentials: (loginId: string, password: string) => Promise<Result>
  unlinkSocial: (provider: string) => Promise<Result>
  deleteAccount: (currentPassword: string) => Promise<Result>
  toggleLike: (dongCode: string) => void
  toggleDislike: (dongCode: string) => void
  toggleLikeTransaction: (transactionId: string) => void
  toggleDislikeTransaction: (transactionId: string) => void
  toggleLikeAuction: (auctionId: string) => void
  toggleLikeComplex: (complexId: string) => void
}

function errorText(err: unknown): string {
  if (err instanceof ApiError) return err.message
  if (err instanceof Error) return err.message
  return '요청을 처리하지 못했어요.'
}

/** liked/disliked 두 목록 중 하나에서 id를 토글하고, 반대쪽 목록에서는 제거한다. */
function toggleExclusive(likedList: string[], dislikedList: string[], id: string, addToLiked: boolean) {
  if (addToLiked) {
    return {
      liked: likedList.includes(id) ? likedList.filter((v) => v !== id) : [...likedList, id],
      disliked: dislikedList.filter((v) => v !== id),
    }
  }
  return {
    liked: likedList.filter((v) => v !== id),
    disliked: dislikedList.includes(id) ? dislikedList.filter((v) => v !== id) : [...dislikedList, id],
  }
}

function toggleIn(list: string[], id: string) {
  return list.includes(id) ? list.filter((v) => v !== id) : [...list, id]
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

      return {
        token: null,
        me: null,
        prefs: {},

        signup: async ({ id, password, email, phone, address }) => {
          try {
            const res = await apiSignup({ loginId: id, password, email, phone, address })
            set({ token: res.token, me: res.me })
            return { ok: true }
          } catch (err) {
            return { ok: false, error: errorText(err) }
          }
        },

        login: async (id, password) => {
          try {
            const res = await apiLogin({ loginId: id, password })
            set({ token: res.token, me: res.me })
            return { ok: true }
          } catch (err) {
            return { ok: false, error: errorText(err) }
          }
        },

        acceptToken: async (token) => {
          set({ token })
          try {
            set({ me: await fetchMe() })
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
          } catch (err) {
            if (err instanceof ApiError && err.status === 401) set({ token: null, me: null })
          }
        },

        logout: () => set({ token: null, me: null }),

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
            set({ token: null, me: null, prefs })
            return { ok: true }
          } catch (err) {
            return { ok: false, error: errorText(err) }
          }
        },

        toggleLike: (dongCode) =>
          updatePrefs((p) => {
            const { liked, disliked } = toggleExclusive(p.likedDongCodes, p.dislikedDongCodes, dongCode, true)
            return { likedDongCodes: liked, dislikedDongCodes: disliked }
          }),
        toggleDislike: (dongCode) =>
          updatePrefs((p) => {
            const { liked, disliked } = toggleExclusive(p.likedDongCodes, p.dislikedDongCodes, dongCode, false)
            return { likedDongCodes: liked, dislikedDongCodes: disliked }
          }),
        toggleLikeTransaction: (id) =>
          updatePrefs((p) => {
            const { liked, disliked } = toggleExclusive(p.likedTransactionIds, p.dislikedTransactionIds, id, true)
            return { likedTransactionIds: liked, dislikedTransactionIds: disliked }
          }),
        toggleDislikeTransaction: (id) =>
          updatePrefs((p) => {
            const { liked, disliked } = toggleExclusive(p.likedTransactionIds, p.dislikedTransactionIds, id, false)
            return { likedTransactionIds: liked, dislikedTransactionIds: disliked }
          }),
        toggleLikeAuction: (id) => updatePrefs((p) => ({ likedAuctionIds: toggleIn(p.likedAuctionIds, id) })),
        toggleLikeComplex: (id) => updatePrefs((p) => ({ likedComplexIds: toggleIn(p.likedComplexIds, id) })),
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

// API 클라이언트가 요청마다 최신 토큰을 싣고, 401 이 오면 로그아웃시킨다
setAuthTokenProvider(
  () => useAuthStore.getState().token,
  () => useAuthStore.getState().logout(),
)

export type CurrentUser = MeView & Preferences & { /** 화면 표기용 이름 */ id: string; memberId: string }

/** 현재 로그인한 사용자 정보 (없으면 undefined). id 는 화면에 보일 이름이다 */
export function useCurrentUser(): CurrentUser | undefined {
  const picked = useAuthStore(
    useShallow((s) => ({ me: s.me, prefs: s.me ? s.prefs[s.me.id] : undefined })),
  )
  const { me, prefs } = picked
  return useMemo(
    () => (me ? { ...me, ...EMPTY_PREFS, ...prefs, id: me.displayName, memberId: me.id } : undefined),
    [me, prefs],
  )
}
