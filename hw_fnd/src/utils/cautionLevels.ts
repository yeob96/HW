import type { OnbidCaution } from '../api/client'

/* 경고(인수·추가 부담 위험) / 주의(확인 필요) — 서버 CautionRules 의 단계와 같다 */

/** 상세검색 안내와 툴팁에 쓰는 기준 설명 */
export const WARNING_EXAMPLES = [
  '대항력 있는 임차인 (전입이 말소기준보다 빠름)',
  '선순위 임차권·전세권',
  '매각으로 말소되지 않는 권리',
  '유치권',
  '법정지상권',
  '대지권 미등기',
  '건물만·토지만 매각',
  '분묘 (분묘기지권)',
]

export const CAUTION_EXAMPLES = [
  '지분 물건',
  '명도 책임 매수자 (점유자 내보내기를 낙찰자가)',
  '임차인 있음 — 대항력 확인 필요',
  '토지별도등기',
  '제시외 건물',
  '위반건축물',
  '맹지',
  '매수인 자격 (농지취득자격증명 등)',
  '공매재산명세서 유의사항',
]

export function splitLevels(cautions: OnbidCaution[] | undefined) {
  const list = cautions ?? []
  return {
    warnings: list.filter((c) => c.level === 'WARNING'),
    cautions: list.filter((c) => c.level !== 'WARNING'),
  }
}
