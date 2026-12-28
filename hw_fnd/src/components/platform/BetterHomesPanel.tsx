import { useState } from 'react'
import { Link } from 'react-router-dom'
import { type AssetItem, type BetterCandidate, type BetterFocus, type BetterQuery, fetchBetterHomes } from '../../api/platform'
import { useCurrentUser } from '../../store/authStore'
import { formatWon } from '../../utils/format'
import { areaText } from '../../utils/platformText'
import { useLoad } from '../../utils/useLoad'
import { ApiProblem } from '../ApiProblem'
import { DetailSection } from '../DetailParts'
import { CheckOption } from '../ListTemplate'
import { MoneyField, NumberField, SelectField, SigunguField } from './Fields'
import { Badge, Empty, Loading, Notes } from './PageParts'
import { cardBox, mutedText, primaryButton, smallButton } from './styles'

const FOCUS_LABEL: Record<BetterFocus, string> = {
  BALANCED: '골고루',
  SPACE: '넓은 집',
  NEWNESS: '새 집',
  COMMUTE: '다니는 곳과 가까움',
  GROWTH: '오르는 곳',
  SAVING: '돈을 남기기',
}

const MAX_REGIONS = 5

/** 지금 집을 정리한 돈으로 살 수 있는, 지금보다 나은 아파트 */
export function BetterHomesPanel({ home }: { home: AssetItem }) {
  const user = useCurrentUser()
  const [form, setForm] = useState<BetterQuery>({
    lawdCds: home.property.lawdCd ? [home.property.lawdCd] : [],
    extraCash: null,
    newLoan: null,
    areaMin: null,
    areaMax: null,
    focus: 'BALANCED',
    regulated: false,
  })
  const [query, setQuery] = useState<BetterQuery | null>(null)
  const set = (patch: Partial<BetterQuery>) => setForm((f) => ({ ...f, ...patch }))
  // 집 정보를 고치면 다시 셈한다
  const key = query ? JSON.stringify([query, home]) : null
  const { data, error, loading } = useLoad(key, (signal) => fetchBetterHomes(query!, signal))

  return (
    <DetailSection title="지금보다 나은 선택지">
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault()
          setQuery(form)
        }}
      >
        {/* 두 칸씩 — 돈·대출, 좁은·넓은 면적이 나란히 놓인다 */}
        <div className="grid gap-3 sm:grid-cols-2">
          <SigunguField label="찾아볼 지역" value={form.lawdCds} onChange={(v) => set({ lawdCds: v })} max={MAX_REGIONS} noneLabel="현거주지 주변" hint="비워 두면 지금 집이 있는 시군구에서 찾아요." />
          <div className="sm:col-span-2">
            <SelectField label="무엇이 중요한가요" value={form.focus} onChange={(v) => v && set({ focus: v })} options={FOCUS_LABEL} />
          </div>
          <MoneyField label="더 쓸 수 있는 돈" value={form.extraCash} onChange={(v) => set({ extraCash: v })} />
          <MoneyField label="새로 받을 대출" value={form.newLoan} onChange={(v) => set({ newLoan: v })} hint="받을 수 있는 금액은 은행에 확인하세요." />
          <NumberField label="가장 좁은 면적" value={form.areaMin} onChange={(v) => set({ areaMin: v })} unit="㎡" />
          <NumberField label="가장 넓은 면적" value={form.areaMax} onChange={(v) => set({ areaMax: v })} unit="㎡" />
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <CheckOption checked={form.regulated} onChange={(v) => set({ regulated: v })}>
            조정대상지역이에요 (다주택 취득세 중과)
          </CheckOption>
          <button type="submit" className={`${primaryButton} ml-auto`}>
            나은 집 찾기
          </button>
        </div>
        {!user?.workplace && (
          <p className={mutedText}>
            <Link to="/profile" className="underline">
              회원정보에 다니는 곳
            </Link>
            을 적으면 거기까지의 거리도 견줘요.
          </p>
        )}
      </form>

      {loading && <Loading />}
      {!loading && error != null && (
        <div className="mt-4">
          <ApiProblem error={error} />
        </div>
      )}
      {!loading && error == null && query && data && (
        <div className="mt-5 space-y-3">
          <p className="text-sm break-keep">
            지금 집을 정리하면 {formatWon(data.fromHome)}, 모두 <b>{formatWon(data.cash)}</b>까지 쓸 수 있어요. {data.regions.map((r) => r.name).join(', ')}의 {data.areaMin}~{data.areaMax}㎡ 단지{' '}
            {data.compared.toLocaleString()}곳과 견줬어요.
          </p>
          {data.candidates.length === 0 ? (
            <Empty>이 조건에는 지금 집보다 두 가지 이상 나은 단지가 없어요. 지역이나 예산을 넓혀 보세요.</Empty>
          ) : (
            <ul className="space-y-3">
              {data.candidates.map((c) => (
                <CandidateCard key={c.complex.id} c={c} />
              ))}
            </ul>
          )}
          <Notes notes={data.notes} />
        </div>
      )}
    </DetailSection>
  )
}

function CandidateCard({ c }: { c: BetterCandidate }) {
  return (
    <li className={cardBox}>
      <div className="flex flex-wrap items-start gap-2">
        <div className="min-w-0 flex-1">
          <Link to={`/apt/${encodeURIComponent(c.complex.id)}`} className="font-semibold hover:underline">
            {c.complex.aptNm}
          </Link>
          <p className={mutedText}>
            {c.complex.sggName} {c.complex.umdNm} · {areaText(c.complex.stats.area)}
            {c.complex.buildYear && ` · ${c.complex.buildYear}년`}
          </p>
        </div>
        <div className="text-right">
          <p className="font-bold tabular-nums">{formatWon(c.price)}</p>
          <p className={mutedText} title="50점이 지금 집과 같은 수준이에요">
            나아지는 정도 {c.score}점
          </p>
        </div>
      </div>
      <ul className="mt-3 flex flex-wrap gap-1.5">
        {c.changes.map((x) => (
          <li key={x.item}>
            <Badge tone={x.better ? 'good' : 'bad'}>
              {x.better ? '▲' : '▼'} {x.text}
            </Badge>
          </li>
        ))}
      </ul>
      <p className={`mt-3 ${mutedText}`}>
        취득세 {formatWon(c.acquisitionTax)} + 중개보수 최대 {formatWon(c.brokerageFee)}까지 {formatWon(c.needed)} 필요 · {formatWon(c.left)} 남음
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Link to={`/apt/${encodeURIComponent(c.complex.id)}`} className={smallButton}>
          단지 시세 보기
        </Link>
        {c.listingCount > 0 && (
          <Link to={`/listings?complexId=${encodeURIComponent(c.complex.id)}`} className={smallButton}>
            나온 매물 {c.listingCount}건
          </Link>
        )}
      </div>
    </li>
  )
}
