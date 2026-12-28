import { fullSido } from './noticePlaces.ts'

/**
 * 지역 고르기(RegionMultiPicker)의 경로("시도", "시도>시군구")가 공고의 지역·주소에 맞는지 — 분양·임대 공고는 서버가 여러 지역을
 * 한 번에 거르지 못해 화면에서 거른다.
 * 공고마다 시도 이름이 짧게("서울", "경북") 또는 길게("서울특별시", "경상북도") 오고 광주·전남은 합친 이름으로도 오므로, 지도의 이름으로 바꿔 견준다.
 */

/**
 * 공고가 고른 지역들 중 하나에 드는지. 고른 게 없으면 늘 참.
 * @param sido   공고의 시도 (짧든 길든)
 * @param address 공고의 주소 — 시군구를 골랐을 때 그 이름이 들어 있는지 본다 (없으면 시도까지만)
 * @param nationwide "전국" 공고 — 어느 지역을 골라도 보인다
 */
export function matchesAreas(paths: readonly string[], sido: string | null, address: string | null, nationwide = false): boolean {
  if (paths.length === 0 || nationwide) return true
  const mine = fullSido(sido ?? address?.trim().split(/\s+/)[0])
  if (!mine) return false
  return paths.some((path) => {
    const [sd, sgg] = path.split('>')
    if (fullSido(sd) !== mine) return false
    if (!sgg) return true
    // 시군구까지 골랐으면 주소로 — 주소가 없으면 시도만 맞아도 둔다
    return address ? address.includes(sgg) || address.includes(sgg.split(' ')[0]) : true
  })
}

/**
 * 시도를 찾는 사람이 많은 순서로 — 수도권(서울·경기·인천) → 광역시·세종 → 도(북쪽부터) → 제주.
 * 서버는 가나다순으로 주고 이름이 바뀌기도 하므로(강원도 → 강원특별자치도, 전남광주통합특별시) 앞글자로 맞춘다.
 * 광주가 들어간 통합시는 광역시 자리에 둔다. 목록에 없는 이름은 맨 뒤에 가나다순.
 */
const SIDO_ORDER = ['서울', '경기', '인천', '부산', '대구', '대전', '광주', '전남광주', '울산', '세종', '강원', '충청북', '충북', '충청남', '충남', '전북', '전라북', '전남', '전라남', '경상북', '경북', '경상남', '경남', '제주']

function sidoRank(name: string) {
  // 더 긴 접두어가 먼저 맞도록 ("전남광주" 가 "전남" 보다 우선)
  let best = -1
  let bestLen = 0
  SIDO_ORDER.forEach((prefix, i) => {
    if (name.startsWith(prefix) && prefix.length > bestLen) {
      best = i
      bestLen = prefix.length
    }
  })
  return best === -1 ? SIDO_ORDER.length : best
}

export function sortSido(names: string[]) {
  return [...names].sort((a, b) => sidoRank(a) - sidoRank(b) || a.localeCompare(b, 'ko'))
}

/** 서울특별시 → 서울, 경상북도 → 경북 — 좁은 단추에 */
export function sidoShort(name: string): string {
  const s = name.replace(/(특별자치시|특별자치도|통합특별시|특별시|광역시|도)$/, '')
  return /^(충청|전라|경상)[남북]$/.test(s) ? s[0] + s[2] : s
}
