import type { ComplexDetail } from '../../api/client'
import { areaGroups } from '../../utils/contractPrice'
import { FieldGroup } from './Fields'
import { smallButton } from './styles'

/** 단지에서 거래된 전용면적으로 평형 고르기 — 면적을 몰라도 눌러 채운다 */
export function AreaChips({ detail, value, onPick }: { detail: ComplexDetail; value: number | null; onPick: (area: number) => void }) {
  if (detail.areas.length === 0) return null
  return (
    <div className="sm:col-span-2">
      <FieldGroup label="평형 고르기 (이 단지에서 거래된 전용면적)">
        <div className="flex flex-wrap gap-1.5">
          {areaGroups(detail.areas, detail.trades.map((t) => t.area)).map(({ area: a }) => {
            const on = value != null && Math.abs(value - a) < 1
            return (
              <button key={a} type="button" aria-pressed={on} className={`${smallButton} ${on ? 'border-orange-500! text-orange-600 dark:text-orange-400' : ''}`} onClick={() => onPick(a)}>
                {a}㎡
              </button>
            )
          })}
        </div>
      </FieldGroup>
    </div>
  )
}
