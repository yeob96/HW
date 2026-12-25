import type { ComplexDetail } from '../../api/client'
import type { AssetInput, HouseDeals } from '../../api/platform'
import { CONTRACT_LABEL, CONVERSION_PCT, MINE_LABEL, basisText, changePct, contractOf, myPrice, recentHousePrice, recentPrice } from '../../utils/contractPrice'
import { formatManwon } from '../../utils/format'
import { mutedText } from './styles'

/**
 * 현거주지를 적는 동안 — 고른 계약 형태의 최근 6개월 시세와 내 계약 가격을 바로 견준다.
 * 아파트는 고른 단지, 빌라·오피스텔은 주소 주변의 실거래로. 그 밖의 주거 형태는 실거래를 받지 않는다
 */
export function ContractCompare({ home, detail, loading, house }: { home: AssetInput; detail: ComplexDetail | null; loading: boolean; house: { data: HouseDeals | null; loading: boolean } }) {
  const contract = contractOf(home.tenure)
  if (!contract) return null
  const label = CONTRACT_LABEL[contract]
  const mine = myPrice(home)
  const small = home.propertyType === 'VILLA' || home.propertyType === 'OFFI'
  const around = small && house.data && home.areaM2 != null ? recentHousePrice(house.data, contract, home.areaM2) : null
  const recent = small ? around : detail && home.areaM2 != null ? recentPrice(detail, contract, home.areaM2) : null
  const pct = recent ? changePct(mine, recent.avg) : null
  const basis = recent?.count ? basisText(around?.scope ?? 'complex', house.data?.umdNm ?? null) : null
  const houseGuide = () =>
    !home.address?.trim()
      ? '주소를 고르면 주변 실거래와 견줘 드려요.'
      : house.loading
        ? '실거래를 불러오는 중… 처음 보는 동네는 조금 걸려요.'
        : !house.data
          ? '실거래를 불러오지 못했어요.'
          : home.areaM2 == null
            ? '전용면적을 적으면 비슷한 크기의 최근 시세와 견줘요.'
            : recent?.avg == null
              ? (house.data.message ?? `최근 6개월 ${house.data.umdNm ?? '같은 동'}에 비슷한 크기의 ${label} 거래가 없어요.`)
              : null
  const apartmentGuide = () =>
    !home.complexId
        ? '아파트 단지를 고르면 최근 실거래와 견줘 드려요.'
        : loading
          ? '실거래를 불러오는 중…'
          : !detail
            ? '실거래를 불러오지 못했어요.'
            : home.areaM2 == null
              ? '전용면적을 고르면 같은 평형의 최근 시세와 견줘요.'
              : contract !== 'trade' && !detail.rentStatus.available
                ? (detail.rentStatus.message ?? '전월세 자료를 받지 못했어요.')
                : recent?.avg == null
                  ? `최근 6개월 같은 평형의 ${label} 거래가 없어요.`
                  : null
  const guide = small ? houseGuide() : home.propertyType === 'APT' ? apartmentGuide() : '최근 실거래와 견주는 것은 아파트·빌라·오피스텔만 돼요.'
  return (
    <div role="group" aria-label="최근 시세와 비교" className="rounded-lg border border-neutral-200 bg-neutral-500/5 px-3 py-2.5 sm:col-span-2 dark:border-neutral-700">
      <p className={mutedText}>
        최근 6개월 {contract === 'monthly' ? '월세 환산' : label}
        {basis ? ` · ${basis} · ${recent!.count}건` : ' 시세'}
      </p>
      {guide ? (
        <p className="mt-0.5 text-sm break-keep">{guide}</p>
      ) : (
        <p className="mt-0.5 flex flex-wrap items-baseline gap-x-2">
          <span className="text-xl font-bold text-orange-600 tabular-nums dark:text-orange-400">{formatManwon(recent!.avg!)}</span>
          {pct != null ? (
            <span className={`text-sm font-semibold ${pct > 0 ? 'text-rose-500' : pct < 0 ? 'text-blue-500' : 'text-neutral-400'}`}>
              {MINE_LABEL[contract]} 대비 {pct > 0 ? '+' : ''}
              {pct}%
            </span>
          ) : (
            <span className={mutedText}>{contract === 'trade' ? '구매한 가격' : contract === 'jeonse' ? '보증금' : '월세'}을 적으면 견줘요</span>
          )}
        </p>
      )}
      {!guide && contract === 'monthly' && (
        <p className={`mt-0.5 break-keep ${mutedText}`}>
          최근 {around?.scope === 'town' ? '중간값' : '평균'} 보증금 {formatManwon(recent!.deposit!)} · 월 {recent!.monthlyRent!.toLocaleString()}만원. 월세는 연 {CONVERSION_PCT}%로 보증금에 합쳐 견줘요.
        </p>
      )}
    </div>
  )
}
