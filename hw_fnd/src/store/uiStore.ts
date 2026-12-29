import { create } from 'zustand'

export const AUTH_REQUIRED_MESSAGE = '해당 기능은 로그인 이후 이용 가능합니다.'

interface UiState {
  authModalOpen: boolean
  authModalMessage?: string
  openAuthModal: (message?: string) => void
  closeAuthModal: () => void
  /** 판매자 채팅을 받을지 묻는 창 */
  sellerChatOpen: boolean
  askSellerChat: () => void
  closeSellerChat: () => void
  /** 이용 가이드를 다시 열었는지 (첫 로그인에는 저절로 뜬다) */
  guideOpen: boolean
  openGuide: () => void
  closeGuide: () => void
  /** 가이드를 막 마쳐 진행 순서 줄을 한 번 가리켜 주는 중 */
  journeyPointed: boolean
  pointJourney: () => void
  unpointJourney: () => void
}

/** 로그인 모달을 아무 화면에서나 열고 닫기 위한 전역 UI 상태. */
export const useUiStore = create<UiState>((set) => ({
  authModalOpen: false,
  authModalMessage: undefined,
  openAuthModal: (message) => set({ authModalOpen: true, authModalMessage: message }),
  closeAuthModal: () => set({ authModalOpen: false, authModalMessage: undefined }),
  sellerChatOpen: false,
  askSellerChat: () => set({ sellerChatOpen: true }),
  closeSellerChat: () => set({ sellerChatOpen: false }),
  guideOpen: false,
  openGuide: () => set({ guideOpen: true }),
  closeGuide: () => set({ guideOpen: false }),
  journeyPointed: false,
  pointJourney: () => set({ journeyPointed: true }),
  unpointJourney: () => set({ journeyPointed: false }),
}))
