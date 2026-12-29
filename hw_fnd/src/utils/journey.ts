import type { FavoriteType } from '../api/client'
import type { FindKind } from './menus.ts'

/**
 * 여정 — 목적마다 처음부터 끝까지의 단계. 위 메뉴 아래 한 줄(JourneyBar)·첫 로그인 안내·상세 창의 '다음 할 일'이 모두 이것을 쓴다.
 * 화면을 새로 만들면 어느 단계인지부터 정한다 — 어느 단계에도 없는 도구는 찾아 들어갈 길이 없다.
 */
export type JourneyStepId = 'wish' | 'look' | 'keep' | 'talk' | 'check' | 'ready'

export interface JourneyStep {
  id: JourneyStepId
  /** 넓은 화면의 이름 */
  label: string
  /** 휴대폰의 짧은 이름 */
  short: string
  to: string
  /** 이 단계에서 하는 일 한 줄 (첫 로그인 안내·말풍선) */
  about: string
}

const wish = (kind: FindKind): JourneyStep => ({ id: 'wish', label: '조건 정하기', short: '조건', to: `/find/${kind}?ask`, about: '지역만 고르면 돼요. 예산과 다니는 곳까지 알려 주면 더 잘 맞아요.' })
const keep = (kind: FindKind, about: string): JourneyStep => ({ id: 'keep', label: '관심 비교', short: '관심', to: `/favorites?for=${kind}`, about })

export const JOURNEYS: Record<FindKind, readonly JourneyStep[]> = {
  home: [
    wish('home'),
    { id: 'look', label: '집 둘러보기', short: '둘러보기', to: '/find', about: '맞는 집을 한 장씩 넘겨 보거나, 지도에서 시세와 매물을 직접 찾아봐요.' },
    keep('home', '마음에 든 집을 가격·크기·거리로 나란히 놓고 줄여 가요.'),
    { id: 'talk', label: '물어보기', short: '문의', to: '/inquiries', about: '집을 올린 사람에게 바로 채팅으로 묻고 보러 갈 날을 잡아요.' },
    { id: 'ready', label: '계약 준비', short: '계약', to: '/ready/home', about: '등기부, 보증금 지키기, 대출과 세금을 순서대로 확인해요.' },
  ],
  presale: [
    wish('presale'),
    { id: 'look', label: '공고 둘러보기', short: '공고', to: '/presale', about: '지금 접수하는 청약 공고를 지도·달력·목록으로 봐요.' },
    keep('presale', '담아 둔 공고를 마감이 가까운 순서로 봐요.'),
    { id: 'ready', label: '신청 준비', short: '신청', to: '/ready/presale', about: '자격과 가점, 낼 돈의 일정을 확인하고 청약홈에서 신청해요.' },
  ],
  rental: [
    wish('rental'),
    { id: 'look', label: '공고 둘러보기', short: '공고', to: '/rental', about: '공공·민간 임대주택 공고를 지도와 목록으로 봐요.' },
    keep('rental', '담아 둔 공고를 마감이 가까운 순서로 봐요.'),
    { id: 'ready', label: '신청 준비', short: '신청', to: '/ready/rental', about: '소득·자산 기준과 낼 서류를 확인하고 신청해요.' },
  ],
  auction: [
    wish('auction'),
    { id: 'look', label: '물건 둘러보기', short: '물건', to: '/auction', about: '지금 입찰하는 물건을 시세와 견줘 봐요.' },
    keep('auction', '담아 둔 물건을 입찰 마감이 가까운 순서로 봐요.'),
    { id: 'check', label: '권리 확인', short: '권리', to: '/analysis', about: '등기부를 넣으면 떠안을 권리와 세입자를 풀어서 보여 줘요.' },
    { id: 'ready', label: '입찰 준비', short: '입찰', to: '/invest', about: '조사 중인 물건을 모아 입찰가와 남는 돈을 계산해요.' },
  ],
}

/** 그 목적에서 담는 관심 종류 */
export const JOURNEY_FAVORITES: Record<FindKind, readonly FavoriteType[]> = {
  home: ['COMPLEX', 'LISTING'],
  presale: ['PRESALE'],
  rental: ['RENTAL'],
  auction: ['AUCTION'],
}

export const isFindKind = (v: string | null | undefined): v is FindKind => v === 'home' || v === 'presale' || v === 'rental' || v === 'auction'

/** 관심 종류 → 목적 */
export const journeyOfFavorite = (type: FavoriteType): FindKind => (Object.keys(JOURNEY_FAVORITES) as FindKind[]).find((k) => JOURNEY_FAVORITES[k].includes(type)) ?? 'home'

/** 지금 주소가 어느 목적의 몇 번째 단계인지. 흐름에 들지 않는 화면(알림·회원정보·부동산 관리)은 null */
export function journeyAt(pathname: string, search = ''): { kind: FindKind; step: JourneyStepId } | null {
  const params = new URLSearchParams(search)
  const [, first, second] = pathname.split('/')
  switch (first) {
    case 'find':
      return { kind: isFindKind(second) ? second : 'home', step: params.has('ask') ? 'wish' : 'look' }
    case 'apt':
    case 'studio':
    case 'jev':
      return { kind: 'home', step: 'look' }
    case 'listings':
      return second === 'new' || /\/edit$/.test(pathname) ? null : { kind: 'home', step: 'look' }
    case 'presale':
    case 'rental':
    case 'auction':
      return { kind: first, step: 'look' }
    case 'favorites': {
      const kind = params.get('for')
      return isFindKind(kind) ? { kind, step: 'keep' } : null
    }
    case 'inquiries':
      return { kind: 'home', step: 'talk' }
    case 'analysis':
      // 계약할 집의 등기부를 보는 것은 계약 준비의 한 가지다
      return params.get('for') === 'home' ? { kind: 'home', step: 'ready' } : { kind: 'auction', step: 'check' }
    case 'invest':
      return { kind: 'auction', step: 'ready' }
    case 'ready':
      return isFindKind(second) ? { kind: second, step: 'ready' } : null
    default:
      return null
  }
}

/** 이 단계 다음 — 마지막이면 null */
export function stepAfter(kind: FindKind, step: JourneyStepId): JourneyStep | null {
  const steps = JOURNEYS[kind]
  const at = steps.findIndex((s) => s.id === step)
  return at < 0 ? null : (steps[at + 1] ?? null)
}
