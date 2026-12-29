import type { TradeType } from '../api/platform'

/**
 * 계약·신청 준비 목록 — 여정의 마지막 단계(/ready/…). 위에서부터 하나씩 확인하며 내려간다.
 * 기한은 법에 적힌 것만 숫자로 쓴다: 임대차 신고 30일(부동산거래신고법 6조의2), 매매 거래신고 30일(같은 법 3조), 전입신고·외국인 체류지 변경신고 14일,
 * 취득세 60일(지방세법 20조), 소유권 이전등기 60일. 공고마다 다른 것은 '공고문에서 확인'으로 둔다
 */
export interface ReadyLink {
  label: string
  /** 앱 안이면 /로, 밖이면 https:// 로 시작한다 */
  to: string
}
export interface ReadyItem {
  id: string
  title: string
  /** 왜·무엇을 — 두 문장 안쪽 */
  body: string
  links?: readonly ReadyLink[]
}
export interface ReadyPhase {
  id: string
  /** 언제 */
  title: string
  items: readonly ReadyItem[]
}

const IROS: ReadyLink = { label: '인터넷등기소에서 떼기', to: 'https://www.iros.go.kr' }
const GOV: ReadyLink = { label: '정부24', to: 'https://www.gov.kr' }
const RTMS: ReadyLink = { label: '부동산거래관리시스템', to: 'https://rtms.molit.go.kr' }
const HUG: ReadyLink = { label: '주택도시보증공사', to: 'https://www.khug.or.kr' }
const APPLYHOME: ReadyLink = { label: '청약홈', to: 'https://www.applyhome.co.kr' }
const LH: ReadyLink = { label: 'LH청약플러스', to: 'https://apply.lh.or.kr' }
const MYHOME: ReadyLink = { label: '마이홈포털', to: 'https://www.myhome.go.kr' }
const BROKER: ReadyLink = { label: '중개사무소 조회', to: 'https://www.vworld.kr/dtld/broker/dtld_list_s001.do' }
const READER: ReadyLink = { label: '등기부 쉽게 풀어 보기', to: '/analysis?for=home' }
const PROFILE: ReadyLink = { label: '내 청약·임대 정보', to: '/profile?tab=info' }
const ASSET: ReadyLink = { label: '부동산 관리에 등록', to: '/asset' }

const registry = (body: string): ReadyItem => ({ id: 'registry', title: '등기부등본 떼어 보기', body, links: [IROS, READER] })
const building: ReadyItem = { id: 'building', title: '건축물대장 보기', body: '살 수 있는 집으로 허가받은 곳인지, 불법으로 고친 곳은 없는지 봐요. 용도가 주택이 아니면 대출과 보증 가입이 막힐 수 있어요.', links: [GOV] }
const broker: ReadyItem = { id: 'broker', title: '중개사무소 확인하기', body: '등록된 사무소인지, 대표가 맞는지 봐요. 간판과 등록 이름이 다르면 계약 전에 물어보세요.', links: [BROKER] }
const owner: ReadyItem = { id: 'owner', title: '집주인 본인인지 확인하기', body: '신분증의 이름이 등기부의 소유자와 같은지 봐요. 대리인이 나왔으면 위임장과 인감증명서를 받고 집주인과 직접 통화하세요.' }
const account: ReadyItem = { id: 'account', title: '계약금은 집주인 계좌로', body: '등기부의 소유자 이름으로 된 계좌에만 보내요. 다른 사람 계좌로 보내 달라고 하면 멈추세요.' }
const recheck = (when: string): ReadyItem => ({ id: 'recheck', title: '등기부 한 번 더 보기', body: `${when} 보내기 바로 전에 다시 떼어 봐요. 그사이 새 빚이 생겼는지 확인하는 마지막 기회예요.`, links: [IROS] })

const SALE: readonly ReadyPhase[] = [
  {
    id: 'before',
    title: '계약하기 전',
    items: [
      registry('소유자가 누구인지, 집에 걸린 빚(근저당)과 압류가 있는지 봐요. 빚은 잔금 날 갚고 지우는지 계약서에 적어야 해요.'),
      building,
      { id: 'price', title: '최근 거래와 가격 견주기', body: '같은 단지, 같은 크기가 요즘 얼마에 팔렸는지 봐요.', links: [{ label: '아파트 시세 보기', to: '/apt' }] },
      { id: 'money', title: '낼 돈 모두 더해 보기', body: '집값 말고도 취득세, 중개보수, 등기 비용, 이사비가 들어요. 대출은 은행에서 한도를 먼저 확인하세요.', links: [{ label: '위택스에서 취득세 보기', to: 'https://www.wetax.go.kr' }] },
      broker,
    ],
  },
  {
    id: 'sign',
    title: '계약하는 날',
    items: [
      owner,
      account,
      { id: 'terms', title: '약속한 것은 모두 특약으로', body: '빚을 언제 지우는지, 고쳐 주기로 한 곳, 두고 가는 물건을 계약서에 적어요. 말로 한 약속은 남지 않아요.' },
      { id: 'report', title: '거래 신고 확인하기', body: '계약한 날부터 30일 안에 신고해야 해요. 중개사무소를 통했으면 중개사가 하고, 직접 계약했으면 산 사람과 판 사람이 함께 해요.', links: [RTMS] },
    ],
  },
  {
    id: 'move',
    title: '잔금 치르고 이사하는 날',
    items: [
      recheck('잔금을'),
      { id: 'title', title: '소유권 넘겨받기', body: '잔금을 치른 날부터 60일 안에 등기를 신청해요. 보통 잔금 날 법무사가 바로 해 줘요.', links: [IROS] },
      { id: 'tax', title: '취득세 내기', body: '잔금을 치른 날부터 60일 안에 신고하고 내요. 등기를 먼저 하면 등기를 신청하는 날까지 내야 해요.', links: [{ label: '위택스', to: 'https://www.wetax.go.kr' }] },
    ],
  },
  {
    id: 'after',
    title: '이사한 뒤',
    items: [
      { id: 'address', title: '전입신고 하기', body: '이사한 날부터 14일 안에 해요. 정부24에서 집에서도 할 수 있어요.', links: [GOV] },
      { id: 'asset', title: '내 집으로 등록하기', body: '산 값과 대출을 적어 두면 지금 시세와 순자산을 계속 보여 드려요.', links: [ASSET] },
    ],
  },
]

const rent = (monthly: boolean): readonly ReadyPhase[] => [
  {
    id: 'before',
    title: '계약하기 전',
    items: [
      registry('집주인이 누구인지, 내 보증금보다 먼저 갚아야 할 빚이 얼마인지 봐요. 빚과 보증금을 더한 돈이 집값에 가까우면 위험해요.'),
      building,
      monthly
        ? { id: 'price', title: '주변 월세와 견주기', body: '같은 단지, 같은 크기의 보증금과 월세를 봐요. 관리비에 무엇이 들어 있는지도 꼭 물어보세요.', links: [{ label: '아파트 전월세 보기', to: '/apt' }, { label: '원룸·오피스텔 월세 보기', to: '/studio' }] }
        : { id: 'price', title: '전세가율 보기', body: '전세금이 집값의 몇 %인지 봐요. 80%가 넘으면 집값이 조금만 내려도 보증금을 다 못 받을 수 있어요.', links: [{ label: '매매·전세 시세 보기', to: '/apt' }] },
      { id: 'others', title: '먼저 든 세입자와 밀린 세금 묻기', body: '집주인은 계약할 때 먼저 든 세입자의 보증금과 납세증명서를 보여 줘야 해요. 집 전체가 한 등기인 다가구·원룸 건물은 꼭 확인하세요.' },
      { id: 'cover', title: '보증보험에 들 수 있는 집인지 보기', body: '보증금을 못 돌려받을 때 대신 돌려주는 보험이에요. 가입이 안 되는 집이라면 왜 안 되는지부터 확인하세요.', links: [HUG] },
      broker,
    ],
  },
  {
    id: 'sign',
    title: '계약하는 날',
    items: [
      owner,
      account,
      { id: 'terms', title: '특약 적기', body: '"이사한 다음 날까지 새 빚을 지지 않는다", "보증보험 가입이 안 되면 계약금을 돌려준다"처럼 보증금을 지키는 약속을 적어요.' },
      { id: 'report', title: '임대차 신고하기', body: '보증금 6천만원이나 월세 30만원을 넘으면 계약한 날부터 30일 안에 신고해야 해요(일부 군 지역은 빼고). 계약서를 함께 내면 확정일자도 받아져요.', links: [RTMS] },
    ],
  },
  {
    id: 'move',
    title: '잔금 치르고 이사하는 날',
    items: [
      recheck('잔금을'),
      { id: 'address', title: '이사한 날 바로 전입신고', body: '이사하고 전입신고를 마친 다음 날부터 새 집주인에게도 내 계약을 주장할 수 있어요. 미루지 말고 그날 하세요. 외국인은 14일 안에 체류지 변경신고를 해요.', links: [GOV, { label: '하이코리아 (외국인)', to: 'https://www.hikorea.go.kr' }] },
      { id: 'date', title: '확정일자 받기', body: '집이 경매로 넘어가도 순서대로 보증금을 돌려받게 해 줘요. 임대차 신고 때 받았으면 다시 안 받아도 돼요.', links: [IROS] },
      { id: 'photo', title: '집 상태 사진 찍어 두기', body: '벽지, 바닥, 창문, 가전을 찍어 집주인에게도 보내 두세요. 나갈 때 다툼이 줄어요.' },
    ],
  },
  {
    id: 'after',
    title: '이사한 뒤',
    items: [
      { id: 'insure', title: '보증보험 들기', body: '계약 기간이 절반 지나기 전에 신청해야 해요. 조건과 보험료는 보증 기관에서 확인하세요.', links: [HUG] },
      { id: 'asset', title: '계약 날짜 적어 두기', body: '계약 기간을 적어 두면 끝나기 전에 미리 알려 드려요.', links: [ASSET] },
    ],
  },
]

const PRESALE: readonly ReadyPhase[] = [
  {
    id: 'before',
    title: '신청하기 전',
    items: [
      { id: 'notice', title: '입주자 모집공고 읽기', body: '신청할 수 있는 사람, 접수 날짜, 분양가, 다시 팔 수 없는 기간이 모두 여기 있어요.' },
      { id: 'account', title: '청약통장 순위 확인하기', body: '가입한 기간과 넣은 돈이 이 공고의 1순위 조건에 맞는지 봐요.', links: [APPLYHOME] },
      { id: 'score', title: '자격과 가점 계산하기', body: '무주택 기간, 부양가족, 통장 가입 기간으로 점수를 매겨요. 잘못 적으면 당첨돼도 취소될 수 있어요.', links: [PROFILE, APPLYHOME] },
      { id: 'money', title: '돈 낼 날짜 맞춰 보기', body: '계약금, 중도금, 잔금을 언제 얼마씩 내는지 보고 모자라는 달이 없는지 봐요.' },
    ],
  },
  {
    id: 'apply',
    title: '신청하는 날',
    items: [
      { id: 'cert', title: '인증서 미리 준비하기', body: '접수 날은 사람이 몰려요. 로그인이 되는지 하루 전에 확인해 두세요.', links: [APPLYHOME] },
      { id: 'apply', title: '청약 신청하기', body: '특별공급과 1순위는 날짜가 달라요. 접수 시간은 모집공고에서 확인하세요.', links: [APPLYHOME, LH] },
    ],
  },
  {
    id: 'win',
    title: '당첨된 뒤',
    items: [
      { id: 'papers', title: '서류 내고 계약하기', body: '정해진 날짜를 넘기면 당첨이 취소돼요. 등본, 가족관계증명서처럼 떼는 데 시간이 걸리는 것부터 준비하세요.', links: [GOV] },
      { id: 'rule', title: '포기하면 어떻게 되는지 보기', body: '당첨을 포기해도 한동안 다른 곳에 신청하지 못할 수 있어요. 공고문의 재당첨 제한을 먼저 보세요.' },
      { id: 'asset', title: '분양권 등록하기', body: '낸 돈과 앞으로 낼 날짜, 지금 시세를 한곳에서 보여 드려요.', links: [ASSET] },
    ],
  },
]

const RENTAL: readonly ReadyPhase[] = [
  {
    id: 'before',
    title: '신청하기 전',
    items: [
      { id: 'notice', title: '공고문 읽기', body: '대상(청년, 신혼부부, 고령자 등)과 접수 날짜, 보증금과 월세를 봐요.' },
      { id: 'income', title: '소득과 자산 기준 보기', body: '집마다 기준이 달라요. 세대원의 소득, 자산, 자동차까지 함께 보는 공고가 많아요.', links: [PROFILE, MYHOME] },
      { id: 'visit', title: '사는 곳 가 보기', body: '다니는 곳까지 얼마나 걸리는지, 주변에 무엇이 있는지 봐요. 단지를 열면 이동 시간이 나와요.', links: [{ label: '임대 공고 지도', to: '/rental' }] },
    ],
  },
  {
    id: 'apply',
    title: '신청하는 날',
    items: [
      { id: 'apply', title: '신청하기', body: '공급 기관마다 신청하는 곳이 달라요. 공고문에 적힌 곳에서 신청하세요.', links: [LH, MYHOME] },
      { id: 'papers', title: '서류 내기', body: '서류를 낼 사람으로 뽑히면 기한 안에 내야 해요. 등본과 소득 서류를 미리 떼어 두세요.', links: [GOV] },
    ],
  },
  {
    id: 'win',
    title: '당첨된 뒤',
    items: [
      { id: 'sign', title: '계약하고 보증금 내기', body: '계약금과 잔금을 낼 날짜를 확인해요. 보증금 대출이 되는지는 은행에서 확인하세요.' },
      { id: 'address', title: '전입신고와 확정일자', body: '이사한 날 바로 하세요. 전입신고는 14일 안에 해야 해요.', links: [GOV] },
      { id: 'asset', title: '계약 날짜 적어 두기', body: '계약 기간을 적어 두면 재계약할 때를 미리 알려 드려요.', links: [ASSET] },
    ],
  },
]

export type ReadyKind = 'home' | 'presale' | 'rental'
export const isReadyKind = (v: string | undefined): v is ReadyKind => v === 'home' || v === 'presale' || v === 'rental'

export const READY_TITLE: Record<ReadyKind, { title: string; about: string }> = {
  home: { title: '계약 준비', about: '위에서부터 하나씩 확인하세요. 확인한 것은 이 브라우저에 남아요.' },
  presale: { title: '청약 신청 준비', about: '위에서부터 하나씩 확인하세요. 확인한 것은 이 브라우저에 남아요.' },
  rental: { title: '임대주택 신청 준비', about: '위에서부터 하나씩 확인하세요. 확인한 것은 이 브라우저에 남아요.' },
}

export function readyPhases(kind: ReadyKind, trade: TradeType): readonly ReadyPhase[] {
  if (kind === 'presale') return PRESALE
  if (kind === 'rental') return RENTAL
  return trade === 'SALE' ? SALE : rent(trade === 'MONTHLY')
}

/** 저장할 때의 이름 — 매매와 전월세는 할 일이 달라 따로 */
export const readyKey = (kind: ReadyKind, trade: TradeType) => (kind === 'home' ? `home:${trade}` : kind)

/** 확인한 수와 다음에 볼 것 — 순서대로 처음으로 안 한 것 */
export function readyProgress(phases: readonly ReadyPhase[], done: readonly string[]) {
  const ids = phases.flatMap((p) => p.items.map((i) => `${p.id}.${i.id}`))
  return { total: ids.length, done: ids.filter((id) => done.includes(id)).length, next: ids.find((id) => !done.includes(id)) ?? null }
}
