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
