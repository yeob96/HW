import type { ComplexSummary, FavoriteType, FavoriteView } from '../api/client'
import type { AssetItem, Tenure } from '../api/platform'
import { MINE_LABEL, basisText, type HomeCompare } from './contractPrice.ts'
import { formatManwon, formatWon } from './format.ts'
import { atLeast } from './geoShape.ts'
import { noticeTitle } from './noticePlaces.ts'
import { placeName } from './placeList.ts'

/** 내 목록 한 줄 — 관심(아파트·매물·경공매·임대·분양)과 내 집을 같은 모양으로 */
export interface MyItem {
  /** 종류까지 넣은 이름 — 목록에서 하나뿐이다 */
  key: string
  kind: FavoriteType | 'HOME'
  id: string
  title: string
  /** 이름 아래 한 줄 */
  sub: string
  address: string | null
  lat: number | null
  lng: number | null
  /** 오른쪽 큰 글자 — 아파트는 시세, 내 집은 평가액. 모르면 null */
  price: string | null
  /** 최근 한 달 오름·내림 (%). 현거주지는 내 계약 대비 */
  change: number | null
  /** change 가 무엇인지 — 없으면 '최근 한 달 오르내림' */
  changeTitle?: string
  /** 마감 yyyy-MM-dd */
  dueDate: string | null
  /** 시세를 아는 아파트 단지 — 있으면 시세 창으로 연다 */
  complex: ComplexSummary | null
  /** 내 집이면 그 자산 */
  asset: AssetItem | null
}

/** 자리를 아는 것만 */
export const pointOf = (p: { lat: number | null; lng: number | null } | null | undefined) => (p?.lat != null && p.lng != null ? { lat: p.lat, lng: p.lng } : null)

const TENURE: Record<Tenure, string> = { OWN: '자가', JEONSE: '전세', MONTHLY: '월세', FREE: '무상 거주' }

/** 탭의 목록과 같은 짧은 이름 — 공매는 시도·시군구를, 공고는 "입주자 모집공고(2026.12.15)" 따위를 뗀다 */
function shortName({ title, targetType, subtitle }: FavoriteView): string | null {
  if (!title) return null
  if (targetType === 'AUCTION') return placeName(title, null, subtitle?.split(' · ').at(-1) ?? null).title
  return targetType === 'RENTAL' || targetType === 'PRESALE' ? noticeTitle(title) : title
}

/** 관심 — 서버가 준 차례(최근에 담은 것부터) 그대로 */
export function favoriteItems(views: readonly FavoriteView[], complexes: ReadonlyMap<string, ComplexSummary>): MyItem[] {
  return views.map((f) => {
    const c = f.targetType === 'COMPLEX' ? (complexes.get(f.targetId) ?? null) : null
    return {
      key: `${f.targetType}:${f.targetId}`,
      kind: f.targetType,
      id: f.targetId,
      title: c?.aptNm ?? shortName(f) ?? '이름을 불러오지 못했어요',
      sub: c ? [c.umdNm, c.buildYear && `${c.buildYear}년`].filter(Boolean).join(' · ') : (f.subtitle ?? f.address ?? ''),
      address: c ? [c.sggName, c.umdNm, c.jibun].filter(Boolean).join(' ') : f.address,
      lat: c?.lat ?? f.lat,
      lng: c?.lng ?? f.lng,
      price: c ? formatManwon(c.stats.price) : null,
      change: c?.stats.growth1mPct ?? null,
      dueDate: f.dueDate,
      complex: c,
      asset: null,
    }
  })
}

/** 내 집 — 현거주지가 맨 앞. compared 는 현거주지의 최근 실거래 비교 */
export function homeItems(assets: readonly AssetItem[], complexes: ReadonlyMap<string, ComplexSummary>, compared: HomeCompare | null = null): MyItem[] {
  return [...assets]
    .sort((a, b) => Number(b.property.residence) - Number(a.property.residence))
    .map((asset) => {
      const p = asset.property
      const c = p.complexId ? (complexes.get(p.complexId) ?? null) : null
      // 현거주지는 최근 평균과 내 계약 대비를 — 최근 거래가 없으면 평가액 그대로
      const mine = p.residence && compared?.recent.avg != null ? compared : null
      return {
        key: `HOME:${p.id}`,
        kind: 'HOME',
        id: p.id,
        title: p.name,
        sub: [p.residence && '현거주지', TENURE[p.tenure], c?.aptNm !== p.name && c?.aptNm].filter(Boolean).join(' · '),
        address: p.address,
        lat: p.lat ?? c?.lat ?? null,
        lng: p.lng ?? c?.lng ?? null,
        price: mine ? formatManwon(mine.recent.avg!) : asset.value == null ? null : formatWon(asset.value),
        change: mine ? mine.pct : (c?.stats.growth1mPct ?? null),
        changeTitle: mine ? `${MINE_LABEL[mine.contract]} 대비 (최근 6개월 ${basisText(mine.scope, mine.town)})` : undefined,
        dueDate: null,
        complex: c,
        asset,
      }
    })
}

/** 마감 yyyy-MM-dd → "오늘 마감", "D-3", "마감". 없으면 빈 글 */
export function dueText(due: string | null): string {
  if (!due) return ''
  const today = new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10)
  const left = Math.round((Date.parse(due) - Date.parse(today)) / 86_400_000)
  if (Number.isNaN(left)) return due
  if (left < 0) return '마감'
  return left === 0 ? '오늘 마감' : `D-${left}`
}

/** 좌표가 있는 것들이 다 들어오는 상자 [서, 남, 동, 북] — 하나뿐이거나 붙어 있어도 min 도(度)만큼은 넓게. 좌표가 하나도 없으면 null */
export function boxOfItems(items: readonly Pick<MyItem, 'lat' | 'lng'>[], min = 0.06): [number, number, number, number] | null {
  const at = items.filter((i): i is { lat: number; lng: number } => i.lat != null && i.lng != null)
  if (at.length === 0) return null
  const xs = at.map((i) => i.lng)
  const ys = at.map((i) => i.lat)
  return atLeast([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], min)
}

/** 목록에서 앞·다음 자리 — 끝을 지나면 반대쪽 끝으로 돈다 */
export function nextIndex(index: number, step: -1 | 1, total: number): number {
  return (index + step + total) % total
}

/** 옆으로 민 거리 (px) — 이만큼은 밀어야 넘어간다 */
const SWIPE_PX = 48

/** 민 거리 → 다음(1)·앞(-1)·그대로(0). 왼쪽으로 밀면 다음. 위아래로 더 많이 밀었으면 넘기지 않는다 */
export function swipeStep(dx: number, dy: number): -1 | 0 | 1 {
  if (Math.abs(dx) < SWIPE_PX || Math.abs(dx) < Math.abs(dy) * 1.5) return 0
  return dx < 0 ? 1 : -1
}
