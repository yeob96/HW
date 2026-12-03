/**
 * 지역 고르기(RegionMultiPicker)의 경로("시도", "시도>시군구")가 공고의 지역·주소에 맞는지 — 분양·임대 공고는 서버가 여러 지역을
 * 한 번에 거르지 못해 화면에서 거른다.
 * 공고마다 시도 이름이 짧게("서울", "경북") 또는 길게("서울특별시", "경상북도") 오므로 짧은 이름으로 견준다.
 */

/** 시도 이름 → 짧은 이름 (서울특별시 → 서울, 충청북도 → 충북, 전북특별자치도 → 전북) */
export function sidoShort(name: string): string {
  const n = name.trim()
  const pairs: [string, string][] = [
    ['충청북', '충북'],
    ['충청남', '충남'],
    ['전라북', '전북'],
    ['전라남', '전남'],
    ['경상북', '경북'],
    ['경상남', '경남'],
  ]
  for (const [prefix, short] of pairs) if (n.startsWith(prefix)) return short
  return n.slice(0, 2)
}

/**
 * 공고가 고른 지역들 중 하나에 드는지. 고른 게 없으면 늘 참.
 * @param sido   공고의 시도 (짧든 길든)
 * @param address 공고의 주소 — 시군구를 골랐을 때 그 이름이 들어 있는지 본다 (없으면 시도까지만)
 * @param nationwide "전국" 공고 — 어느 지역을 골라도 보인다
 */
export function matchesAreas(paths: readonly string[], sido: string | null, address: string | null, nationwide = false): boolean {
  if (paths.length === 0 || nationwide) return true
  const mine = sido ? sidoShort(sido) : address ? sidoShort(address) : null
  if (!mine) return false
  return paths.some((path) => {
    const [sd, sgg] = path.split('>')
    if (sidoShort(sd) !== mine) return false
    if (!sgg) return true
    // 시군구까지 골랐으면 주소로 — 주소가 없으면 시도만 맞아도 둔다
    return address ? address.includes(sgg) || address.includes(sgg.split(' ')[0]) : true
  })
}
