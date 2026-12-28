import { fetchDemand } from '../../api/platform'
import { formatWon } from '../../utils/format'
import { TRADE_LABEL } from '../../utils/platformText'
import { useLoad } from '../../utils/useLoad'
import { useSigungu } from '../../utils/useSigungu'
import { DetailSection } from '../DetailParts'
import { mutedText } from './styles'

/** 지역별로 찾는 사람 수 — 누가 찾는지는 보이지 않는다 */
export function DemandTable({ lawdCds }: { lawdCds: string[] }) {
  const { nameOf } = useSigungu()
  const { data } = useLoad(lawdCds.length > 0 ? lawdCds.join(',') : null, (signal) => fetchDemand(lawdCds, signal))
  if (!data) return null
  return (
    <DetailSection title="지금 찾는 사람" aside="조건을 저장한 회원 수">
      {data.length === 0 ? (
        <p className={mutedText}>이 지역에서 집을 찾는다고 저장한 회원이 아직 없어요.</p>
      ) : (
        <table className="w-full text-sm">
          <thead>
            <tr className={`text-left whitespace-nowrap ${mutedText}`}>
              <th className="py-1.5 pr-3 font-medium">지역</th>
              <th className="py-1.5 pr-3 font-medium">거래</th>
              <th className="py-1.5 pr-3 text-right font-medium">찾는 사람</th>
              <th className="py-1.5 text-right font-medium">예산 중앙값</th>
            </tr>
          </thead>
          <tbody>
            {data.map((d) => (
              <tr key={`${d.lawdCd}-${d.tradeType}`} className="border-t border-neutral-100 dark:border-neutral-800">
                <td className="py-1.5 pr-3">{nameOf(d.lawdCd)}</td>
                <td className="py-1.5 pr-3 whitespace-nowrap">{TRADE_LABEL[d.tradeType]}</td>
                <td className="py-1.5 pr-3 text-right whitespace-nowrap tabular-nums">{d.buyers}명</td>
                <td className="py-1.5 text-right tabular-nums">{d.medianBudget != null ? formatWon(d.medianBudget) : <span className={mutedText}>3명부터 보여요</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </DetailSection>
  )
}
