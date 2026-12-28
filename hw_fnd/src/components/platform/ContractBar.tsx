import type { AssetProperty } from '../../api/platform'
import { type ContractState, contractAdvice, dday } from '../../utils/contractDates'
import { daysBetween } from '../../utils/noticePlaces'
import { InfoTip } from '../InfoTip'
import { mutedText } from './styles'

const dot = (day: string) => day.replaceAll('-', '.')

/** 전월세 계약의 지나온 길 — 시작에서 만기까지, 옅은 칸은 갱신을 요구할 수 있는 기간 */
export function ContractBar({ property: p, state: s }: { property: AssetProperty; state: ContractState }) {
  const from = p.contractFrom
  const to = p.contractTo!
  const whole = from ? daysBetween(from, to) : 0
  const at = (day: string) => Math.min(100, Math.max(0, (daysBetween(from!, day) / whole) * 100))
  const urgent = s.phase === 'last' || s.phase === 'over'
  return (
    <div>
      {s.progress != null && from && (
        <div className="relative h-2 overflow-hidden rounded-full bg-neutral-500/15" role="img" aria-label={`${dot(from)} 시작, ${dot(to)} 만기, ${Math.round(s.progress * 100)}% 지남`}>
          {s.renewFrom && s.renewTo && <span className="absolute inset-y-0 bg-orange-500/30" style={{ left: `${at(s.renewFrom)}%`, width: `${at(s.renewTo) - at(s.renewFrom)}%` }} />}
          <span className={`absolute inset-y-0 left-0 rounded-full transition-[width] duration-700 ${urgent ? 'bg-red-500' : 'bg-orange-500'}`} style={{ width: `${s.progress * 100}%` }} />
        </div>
      )}
      <p className={`mt-1.5 flex justify-between gap-2 tabular-nums ${mutedText}`}>
        <span>{from ? `${dot(from)} 시작` : ''}</span>
        <span>{dot(to)} 만기</span>
      </p>
      <p className={`mt-2 text-sm break-keep ${s.phase === 'renew' ? 'font-semibold text-orange-700' : urgent ? 'font-semibold text-red-700' : ''}`}>
        {contractAdvice(s, p.tenure !== 'OWN')}
        {s.renewFrom && s.phase !== 'over' && (
          <InfoTip label="계약 갱신 요구란" place="bottom-full right-0 mb-1.5">
            주택은 만기 6개월 전부터 2개월 전까지 세입자가 계약을 한 번 더 이어 달라고 요구할 수 있어요. 한 번만 쓸 수 있고, 집주인이 직접 살 때처럼 거절할 수 있는 경우도 있어요.
          </InfoTip>
        )}
      </p>
    </div>
  )
}

/** 만기까지 남은 날 — 급한 만큼 색을 달리 */
export function DdayBadge({ state: s }: { state: ContractState }) {
  const tone = s.phase === 'over' || s.phase === 'last' ? 'bg-red-500/10 text-red-700' : s.phase === 'renew' ? 'bg-orange-500/10 text-orange-700' : 'bg-neutral-500/10 text-neutral-600 dark:text-neutral-300'
  return <span className={`inline-flex shrink-0 items-center rounded-md px-2 py-0.5 text-xs font-semibold tabular-nums ${tone}`}>만기 {dday(s.left)}</span>
}
