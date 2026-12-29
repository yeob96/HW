import { JOURNEYS } from './journey.ts'
import type { MenuKey } from './menus.ts'

/** 첫 로그인 이용 가이드 — 무엇을 하러 왔는지 고르면 그 일의 순서를 보여 주고 첫 단계로 데려간다 */
export type GuideKey = 'studio' | 'home' | 'presale' | 'rental' | 'auction' | 'asset' | 'sell'

export interface GuideStep {
  label: string
  about: string
}
export interface Guide {
  /** 메뉴 그림 */
  icon: MenuKey
  label: string
  note: string
  steps: readonly GuideStep[]
  start: { label: string; to: string }
}

const journey = (kind: 'home' | 'presale' | 'rental' | 'auction', start: string): Pick<Guide, 'steps' | 'start'> => ({
  steps: JOURNEYS[kind].map(({ label, about }) => ({ label, about })),
  start: { label: start, to: JOURNEYS[kind][0].to },
})

export const GUIDES: Record<GuideKey, Guide> = {
  studio: {
    icon: 'home',
    label: '자취방 구하기',
    note: '원룸·오피스텔 월세',
    steps: [
      { label: '동네 월세 보기', about: '실제로 계약한 보증금과 월세를 지도에서 건물마다 봐요.' },
      { label: '다니는 곳까지 재기', about: '회사나 학교를 적어 두면 건물마다 걸리는 시간이 나와요.' },
      { label: '나온 방 찾아 물어보기', about: '올라온 매물에 채팅하거나, 건물 창에서 다른 앱의 방을 바로 열어요.' },
      { label: '계약 전에 확인하기', about: '등기부와 집주인을 확인하고, 이사한 날 바로 신고해 보증금을 지켜요.' },
    ],
    start: { label: '동네 월세 보기', to: '/studio' },
  },
  home: { icon: 'home', label: '집 구하기', note: '매매·전세·월세', ...journey('home', '조건부터 정하기') },
  rental: { icon: 'rental', label: '임대주택', note: 'LH·SH·행복주택', ...journey('rental', '조건부터 정하기') },
  presale: { icon: 'presale', label: '청약', note: '새 아파트 분양', ...journey('presale', '조건부터 정하기') },
  auction: { icon: 'auction', label: '공매·경매', note: '싸게 나온 물건', ...journey('auction', '조건부터 정하기') },
  asset: {
    icon: 'asset',
    label: '내 집 관리',
    note: '시세·계약·대출',
    steps: [
      { label: '집 등록하기', about: '지금 사는 집과 가진 부동산을 적어요. 주소와 산 값이면 충분해요.' },
      { label: '시세와 순자산 보기', about: '산 값보다 얼마나 올랐는지, 대출을 빼면 얼마인지 봐요.' },
      { label: '계약 날짜 챙기기', about: '전월세 계약이 끝나기 전에 미리 알려 드려요.' },
    ],
    start: { label: '내 집 등록하기', to: '/asset' },
  },
  sell: {
    icon: 'sell',
    label: '집 내놓기',
    note: '집주인·중개사',
    steps: [
      { label: '판매자 등록', about: '집주인인지 중개사인지 고르고 등록해요.' },
      { label: '매물 올리기', about: '주소를 고르면 주변 실거래가를 보면서 값을 정할 수 있어요.' },
      { label: '채팅 받기', about: '관심을 보인 사람과 채팅하고 보러 올 날을 잡아요.' },
    ],
    start: { label: '판매자 등록하기', to: '/profile?tab=seller' },
  },
}

/** 고르는 차례 — 외국인은 월세방을 찾는 일이 가장 많아 영어 화면에서만 자취방이 맨 앞이다 */
export const guideKeys = (english: boolean): GuideKey[] => (english ? ['studio', 'home', 'rental', 'presale', 'auction', 'asset', 'sell'] : ['home', 'studio', 'rental', 'presale', 'auction', 'asset', 'sell'])

/** 가이드를 저절로 띄우지 않을 곳 — 약관을 읽거나 로그인·연결을 마치는 중 */
export const guideMayOpen = (pathname: string) => !/^\/(legal|auth|ai|admin)\b/.test(pathname)
