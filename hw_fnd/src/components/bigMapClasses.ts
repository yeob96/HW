/**
 * 지도 크게 보기의 자리·모양 — 임대·분양(NoticeHeatMap)·공매(OnbidMap) 지도가 같이 쓴다. 아파트 시세 화면과 같은 배치:
 * 위 메뉴 줄 아래 전체가 지도, 위 가운데 검색창, 왼쪽 반투명 목록 창(휴대폰은 아래 반), 고른 것 요약 카드는 목록 창 오른쪽 위
 */

/** 지도 틀 — 위 끝(top)은 useBigMapLayout 이 위 메뉴 줄 아래로 잡는다 */
export const BIG_FRAME = 'fixed inset-x-0 bottom-0 z-30'

/** 검색창 자리 — 오른쪽 위 지도 설정(톱니) 자리는 비운다 */
export const BIG_SEARCH_WRAP = 'pointer-events-none absolute inset-x-0 top-0 z-50 p-3 pr-14 sm:p-4 sm:pr-16'

/** 왼쪽 목록 창 — 위 끝은 검색창 아래(panelTop). 휴대폰은 아래 반 */
export const BIG_LIST =
  'absolute bottom-11 left-3 z-40 flex min-h-0 w-[calc(100%-24px)] flex-col overflow-hidden rounded-2xl border border-white/50 bg-white/70 shadow-xl backdrop-blur-md max-sm:top-[50%]! sm:left-4 sm:w-96 dark:border-neutral-700/50 dark:bg-neutral-900/70'

/** 고른 것 요약 카드 — 넓은 화면은 목록 창 오른쪽 위, 휴대폰은 검색창 아래 가로 가득 */
export const BIG_CARD =
  'absolute right-3 left-3 z-50 rounded-xl border-2 border-orange-500/80 bg-white/80 shadow-lg backdrop-blur-md sm:right-auto sm:left-[calc(24rem+28px)] sm:w-80 dark:bg-neutral-900/80'

/** 구역 이름표 — 왼쪽은 목록 창 자리라 아래 가운데 */
export const BIG_HOVER_TAG = 'absolute bottom-3 left-1/2 z-40 -translate-x-1/2 whitespace-nowrap'
