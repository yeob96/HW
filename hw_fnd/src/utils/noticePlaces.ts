import type { NoticePoint, Presale, RentalComplex, RentalNotice } from '../api/client'
import { formatManwon, formatWon } from './format.ts'
import { type MapPlace, shortTitle } from './placeList.ts'

/** 임대·분양 공고를 지도 화면(PlaceMapScreen)의 물건으로 — 지역 읽기, 자리마다 나누기, 짧은 이름, 접수가 어디까지 왔는지 */

// ───────────────────────── 지역 ─────────────────────────

const SIDOS: [name: RegExp, full: string][] = [
  [/^서울(특별시)?$/, '서울특별시'],
  [/^부산(광역시)?$/, '부산광역시'],
  [/^대구(광역시)?$/, '대구광역시'],
  [/^인천(광역시)?$/, '인천광역시'],
  [/^(광주(광역시)?|전남|전라남도|전남광주통합특별시)$/, '전남광주통합특별시'],
  [/^대전(광역시)?$/, '대전광역시'],
  [/^울산(광역시)?$/, '울산광역시'],
  [/^세종(특별자치시|시)?$/, '세종특별자치시'],
  [/^경기(도)?$/, '경기도'],
  [/^강원(도|특별자치도)?$/, '강원특별자치도'],
  [/^(충북|충청북도)$/, '충청북도'],
  [/^(충남|충청남도)$/, '충청남도'],
  [/^(전북|전라북도|전북특별자치도)$/, '전북특별자치도'],
  [/^(경북|경상북도)$/, '경상북도'],
  [/^(경남|경상남도)$/, '경상남도'],
  [/^제주(도|특별자치도)?$/, '제주특별자치도'],
]

/** 시도 이름을 지도의 이름으로 — "경기", "전라남도" → "경기도", "전남광주통합특별시". 시도가 아니면 null */
export function fullSido(name: string | null | undefined): string | null {
  const n = name?.trim()
  return (n && SIDOS.find(([re]) => re.test(n))?.[1]) || null
}

/** 시도를 여럿 걸친 공고 — "전국", "경상남도 외 15곳" */
export const isNationwide = (region: string | null | undefined): boolean => !!region && /^전국|\s외\s*\d+곳$/.test(region)

/** 시도로 시작하는 주소 — 괄호 안에 있기도 하다: "김포 풍무역세권 C5블록 (경기도 김포시 사우동 527-1 일원)". 없으면 null */
function realAddress(address: string | null | undefined): string | null {
  if (!address) return null
  const inner = (address.match(/\([^()]+\)/g) ?? []).map((s) => s.slice(1, -1))
  return [address, ...inner].map((s) => s.trim()).find((s) => fullSido(s.split(/\s+/)[0])) ?? null
}

/** 주소의 시도·시군구 — "경기도 수원시 권선구 당수로 178". 시도로 시작하지 않는 주소("파주메디컬클러스터 …")는 공고의 지역(fallback)으로 */
export function regionOf(address: string | null | undefined, fallback?: string | null): { sido: string | null; sgg: string | null } {
  const words = realAddress(address)?.split(/\s+/) ?? []
  const sido = fullSido(words[0])
  if (!sido) return { sido: isNationwide(fallback) ? null : fullSido(fallback), sgg: null }
  const [, a, b] = words
  if (!a || !/^[가-힣]+[시군구]$/.test(a)) return { sido, sgg: null }
  return { sido, sgg: a.endsWith('시') && b && /^[가-힣]+구$/.test(b) ? `${a} ${b}` : a }
}

// ───────────────────────── 이름 ─────────────────────────

/** 괄호로 붙은 날짜 — "(2026.12.15.공고)", "(261215)", "[2026.12.14]", "(‘26.12.18)" */
const DATE_NOTE = /\s*[([][^()[\]]*(?:\d{2,4}\.\s?\d|\d{6})[^()[\]]*[)\]]/g
/** 여기부터는 무엇을 하는 공고인지 — "입주자격완화 예비입주자 모집공고" */
const NOTICE_TAIL = /\s*(?:(?:최초|추가|잔여세대)\s*)*(?:입주자격\s?완화|소득기준\s?완화|예비\s?입주자|입주자|상시\s?모집|추가\s?모집|모집)(?=[\s공모및(추]|$).*$/

/** 공고 이름에서 어디의 무엇인지만 — "[충북지역본부]청년 매입임대주택 예비입주자 모집 공고(261215)" → "청년 매입임대주택" */
export function noticeTitle(name: string): string {
  const s = name
    .replace(/^(?:\s*\[[^\]]*\])+\s*/, '')
    .replace(/^20\d\d년?\s+/, '')
    .replace(DATE_NOTE, '')
    .replace(NOTICE_TAIL, '')
    .replace(/\s*(?:공고|분양광고)\s*(?:[([].*)?$/, '')
    .trim()
  return s || name.trim()
}

// ───────────────────────── 자리 ─────────────────────────

/** 한 공고가 여러 곳이면 첫 자리는 공고 id 그대로, 나머지는 "id~차례" — 물건 창은 공고 하나를 열고, 누른 단지를 앞에 보인다 */
export const noticeIdOf = (placeId: string): string => placeId.split('~')[0]
export const placeIndexOf = (placeId: string): number | null => {
  const at = placeId.split('~')[1]
  return at == null ? null : Number(at)
}

/** where — 시군구를 모르는 공고가 어디 것인지 ("경상남도 전체", "경상남도 외 15곳"). 아는 공고는 null */
export type RentalPlace = MapPlace & { notice: RentalNotice; complex: RentalComplex | null; where: string | null }

/** 주소가 없는 공고가 어디 것인지 — "경상남도 전체", "경상남도 외 15곳" */
export function whereOf(region: string | null): string {
  if (isNationwide(region)) return region!
  const sido = fullSido(region)
  return sido ? `${sido} 전체` : '지역 미정'
}

/** 주소가 없어도 이름에 어디 것인지 적힌 공고가 있다 — "… 입주자 모집공고(경기도 김포시)" */
const rentalRegion = (n: RentalNotice, address: string | null) => regionOf(address ?? realAddress(n.name), n.region)

/** 주소가 없는 임대 공고가 어디 것인지 — "경기도 김포시", "경상남도 전체" */
export function rentalWhere(n: RentalNotice): string {
  const { sido, sgg } = rentalRegion(n, null)
  return sgg ? `${sido} ${sgg}` : whereOf(n.region)
}

/**
 * 임대 공고 → 단지마다 한 자리. 같은 단지가 주택형마다 되풀이되면 가장 싼 것 하나만.
 * 주소가 없는 공고(매입·전세임대 — 시도 안의 여러 집)는 자리 없이 하나
 */
export function rentalPlaces(notices: readonly RentalNotice[], points: readonly NoticePoint[]): RentalPlace[] {
  const at = new Map<string, NoticePoint>()
  for (const p of points) if (!at.has(`${p.id}|${p.label}`)) at.set(`${p.id}|${p.label}`, p)

  return notices.flatMap((notice): RentalPlace[] => {
    if (!notice.id) return []
    const spots = new Map<string, { complex: RentalComplex; index: number }>()
    notice.complexes.forEach((complex, index) => {
      if (!complex.address) return
      const key = `${complex.name}|${complex.address}`
      const known = spots.get(key)
      if (!known) spots.set(key, { complex, index })
      else if ((complex.deposit ?? Infinity) < (known.complex.deposit ?? Infinity)) known.complex = complex
    })
    const make = (id: string, complex: RentalComplex | null, address: string | null): RentalPlace => {
      const region = rentalRegion(notice, address)
      const point = at.get(`${notice.id}|${complex?.name ?? notice.name}`)
      return {
        id,
        title: complex?.name?.trim() || noticeTitle(notice.name),
        ...region,
        lat: point?.lat ?? null,
        lng: point?.lng ?? null,
        approx: point?.approx ?? false,
        notice,
        complex,
        where: address ? null : rentalWhere(notice),
      }
    }
    if (spots.size === 0) return [make(notice.id, null, notice.address)]
    return [...spots.values()].map(({ complex, index }, i) => make(i === 0 ? notice.id : `${notice.id}~${index}`, complex, complex.address))
  })
}

/** 그 자리의 단지 — 첫 자리(차례 없는 id)는 주소가 있는 첫 단지 */
export function complexOf(notice: RentalNotice, placeId: string): RentalComplex | null {
  const at = placeIndexOf(placeId)
  return (at == null ? notice.complexes.find((c) => c.address) : notice.complexes[at]) ?? null
}

export type PresalePlace = MapPlace & { presale: Presale; where: string | null }

/** 분양 공고 → 자리. LH 공고는 단지마다 (좌표만 있고 목록에는 주소가 없다) */
export function presalePlaces(presales: readonly Presale[], points: readonly NoticePoint[]): PresalePlace[] {
  const at = new Map<string, NoticePoint[]>()
  for (const p of points) at.set(p.id, [...(at.get(p.id) ?? []), p])

  return presales.flatMap((presale): PresalePlace[] => {
    if (!presale.houseManageNo) return []
    const id = presale.pblancNo ? `${presale.houseManageNo}:${presale.pblancNo}` : presale.houseManageNo
    const region = regionOf(presale.address, presale.area)
    const spots = at.get(presale.houseManageNo) ?? []
    const name = presale.houseName ? noticeTitle(presale.houseName) : '단지명 없음'
    return (spots.length ? spots : [null]).map((p, i) => ({
      id: i === 0 ? id : `${id}~${i}`,
      title: spots.length > 1 && p?.label ? p.label : name,
      ...region,
      lat: p?.lat ?? null,
      lng: p?.lng ?? null,
      approx: p?.approx ?? false,
      presale,
      where: presale.address || p ? null : whereOf(presale.area),
    }))
  })
}

/** 목록 아랫줄에 쓰는 동네 — 고른 시군구는 위에 있으니 빼고, 번지·'일원'도 뗀다. "경기도 의왕시 삼동 192-244번지 일원" → "삼동" */
export function townOf(address: string | null, sgg: string | null): string | null {
  const real = realAddress(address)
  if (!real) return null
  const [a, b] = shortTitle(real, sgg).split(/\s+/)
  const town = /[읍면]$/.test(a) && b && /[리동]$/.test(b) ? `${a} ${b}` : a
  return /[읍면동리가로길]\d*(?:번?[가나다라]?길)?$/.test(town) ? town : null
}

// ───────────────────────── 접수 ─────────────────────────

export type Stage = 'upcoming' | 'open' | 'closed' | 'unknown'

/** 접수가 어디까지 왔는지 — 시작 날을 모르면(LH 분양) 끝나기 전까지는 unknown */
export function stageOf(start: string | null, end: string | null, today: string): Stage {
  if (end && end < today) return 'closed'
  if (start && start > today) return 'upcoming'
  return start && end ? 'open' : 'unknown'
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000)
}

/** "접수 D-5" · "마감 D-3" · "오늘 마감" · "접수 마감" — soon 은 사흘 안에 끝나는 것 */
export function stageText(start: string | null, end: string | null, today: string): { stage: Stage; text: string; soon: boolean } {
  const stage = stageOf(start, end, today)
  if (stage === 'closed') return { stage, text: '접수 마감', soon: false }
  if (stage === 'upcoming') return { stage, text: `접수 D-${daysBetween(today, start!)}`, soon: false }
  if (!end) return { stage, text: '일정 미정', soon: false }
  const left = daysBetween(today, end)
  return { stage, text: left === 0 ? '오늘 마감' : `마감 D-${left}`, soon: left <= 3 }
}

/** 접수가 먼저 끝나는 차례 — 받는 중(끝나는 날) → 받을 것(시작하는 날) → 모르는 것 → 끝난 것(최근에 끝난 것부터) */
export function compareDeadline(a: { start: string | null; end: string | null }, b: { start: string | null; end: string | null }, today: string): number {
  const order: Stage[] = ['open', 'upcoming', 'unknown', 'closed']
  const [sa, sb] = [stageOf(a.start, a.end, today), stageOf(b.start, b.end, today)]
  if (sa !== sb) return order.indexOf(sa) - order.indexOf(sb)
  if (sa === 'closed') return b.end!.localeCompare(a.end!)
  const key = (x: { start: string | null; end: string | null }) => (sa === 'upcoming' ? x.start : x.end) ?? ''
  return key(a).localeCompare(key(b))
}

/** "12.29 ~ 12.30" — 하루면 "12.29", 해가 다르면 해까지 */
export function periodText(start: string | null, end: string | null): string | null {
  const short = (d: string) => d.slice(5).replace('-', '.')
  const long = (d: string) => d.replaceAll('-', '.')
  if (!start) return end ? `~ ${short(end)}` : null
  if (!end || end === start) return short(start)
  return start.slice(0, 4) === end.slice(0, 4) ? `${short(start)} ~ ${short(end)}` : `${long(start)} ~ ${long(end)}`
}

/** 한국 시간의 오늘 yyyy-MM-dd */
export const todayKst = (): string => new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10)

// ───────────────────────── 금액 ─────────────────────────

const man = (won: number) => formatWon(won).replace(/만원$/, '만').replace(/억원$/, '억')

/** 보증금·월세 — "보증금 933만 · 월 8만". 모르면 null */
export function rentText(p: { deposit: number | null; monthlyRent: number | null }): string | null {
  return [p.deposit ? `보증금 ${man(p.deposit)}` : null, p.monthlyRent ? `월 ${man(p.monthlyRent)}` : null].filter(Boolean).join(' · ') || null
}

/** 분양가 범위 — "4억 3,390만 ~ 7억 5,840만원". 모르면 null */
export function salePriceText(range: Presale['range'] | undefined): string | null {
  if (!range?.priceMin || !range.priceMax) return null
  return range.priceMin === range.priceMax ? formatManwon(range.priceMin) : `${formatManwon(range.priceMin).replace(/만원$/, '만')} ~ ${formatManwon(range.priceMax)}`
}

/** 핀에 쓰는 짧은 분양가 — "4.3~7.6억" */
export function salePriceShort(range: Presale['range'] | undefined): string | null {
  if (!range?.priceMin || !range.priceMax) return null
  const eok = (v: number) => String(Number((v / 10_000).toFixed(1)))
  if (range.priceMax < 10_000) return formatManwon(range.priceMax)
  const [lo, hi] = [eok(range.priceMin), eok(range.priceMax)]
  return lo === hi ? `${hi}억` : `${lo}~${hi}억`
}
