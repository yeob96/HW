import { type ComplexBuilding, type FeeAmounts, fetchComplexBuilding, fetchComplexFee } from '../api/client'
import { useLoad } from '../utils/useLoad'

/**
 * 아파트 시세 단지 창의 '단지 정보' 칸 — 시세 그래프 아래, 분양 당시 정보 위.
 * 왼쪽은 평형 구조도 자리, 오른쪽은 건축물대장에서 읽은 세대수·사용승인·동수·최고층·용적률·건폐율, K-apt 의 관리비, 주차공간.
 * 구조도는 아직 받을 곳이 없어 자리만 둔다. area 는 지금 보는 전용면적(㎡) — 구조도 칸의 이름표와 관리비 추정에 쓴다
 */
export function ComplexInfoBox({ complexId, area, className = '' }: { complexId: string; area: number | null; className?: string }) {
  const loaded = useLoad(`building:${complexId}`, (signal) => fetchComplexBuilding(complexId, signal))
  const b: ComplexBuilding | null = loaded.loading ? null : (loaded.data ?? null)
  const areaLabel = area != null ? `${Math.round(area)}㎡` : null

  return (
    <section aria-label="단지 정보" className={`@container rounded-xl border border-neutral-300/70 p-3 dark:border-neutral-700/70 ${className}`}>
      <div className="grid gap-4 @lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
        {/* 구조도 — 받을 곳이 생기면 그림을, 누르면 화면 가운데 크게 */}
        <div className="relative flex aspect-[2/1] items-center @lg:aspect-[4/3] justify-center overflow-hidden rounded-lg border border-dashed border-neutral-300 bg-neutral-500/5 dark:border-neutral-700">
          {areaLabel && <span className="absolute top-2 left-2 rounded bg-neutral-700 px-1.5 py-0.5 text-[11px] font-semibold text-white dark:bg-neutral-600">{areaLabel}</span>}
          <div className="text-center text-xs text-neutral-400">
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" aria-hidden className="mx-auto mb-1.5 opacity-70">
              <rect x="3" y="3" width="18" height="18" rx="1.5" />
              <path d="M3 11h8V3M11 15v6M15 11h6M15 11v4" />
            </svg>
            평형 구조도는 준비 중이에요
          </div>
        </div>

        {/* 단지 정보 · 관리비 · 주차공간 */}
        <div className="min-w-0 text-sm">
          {loaded.loading ? (
            <p className="py-6 text-center text-xs text-neutral-400">단지 정보를 불러오는 중…</p>
          ) : !b?.available ? (
            <p className="py-6 text-center text-xs text-neutral-400">{b?.message ?? '단지 정보를 불러오지 못했어요'}</p>
          ) : (
            <>
              <ul className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-[13px] text-neutral-700 dark:text-neutral-200">
                <Fact>아파트</Fact>
                <Fact>{b.households != null ? `${b.households.toLocaleString()}세대` : null}</Fact>
                <Fact>{approved(b.approvedOn)}</Fact>
                <Fact>{b.dongCount != null ? `${b.dongCount.toLocaleString()}개동` : null}</Fact>
                <Fact>{b.topFloor != null ? `최고 ${b.topFloor}층` : null}</Fact>
                <Fact>{b.floorAreaRatio != null ? `용적률 ${Math.round(b.floorAreaRatio)}%` : null}</Fact>
                <Fact>{b.coverageRatio != null ? `건폐율 ${Math.round(b.coverageRatio)}%` : null}</Fact>
              </ul>
            </>
          )}

          {/* 관리비는 건축물대장을 못 불러와도 보인다 */}
          <Fee complexId={complexId} area={area} />

          {b?.available && b.parkingPerHousehold != null && <Parking perHousehold={b.parkingPerHousehold} total={b.parking} />}
          {b?.available && b.source && <p className="mt-2 text-[10px] text-neutral-400">{b.source} 기준</p>}
        </div>
      </div>
    </section>
  )
}

/**
 * 관리비 — K-apt 는 단지 전체 금액만 알려 주어, 평형별은 전용면적 비율로 나눈 추정이다.
 * 면적을 모르는 단지는 평형을 가리지 않은 세대당 평균
 */
function Fee({ complexId, area }: { complexId: string; area: number | null }) {
  const loaded = useLoad(`fee:${complexId}`, (signal) => fetchComplexFee(complexId, signal))
  const fee = loaded.loading || loaded.error ? null : (loaded.data ?? null)

  const byArea = fee?.perM2 != null && area != null
  const amounts: FeeAmounts | null = !fee?.available ? null : byArea ? fee.perM2 : fee.perHousehold
  const times = byArea ? area : 1
  const period = fee?.from && fee.to ? `${fee.from.replace('-', '.')}~${fee.to.replace('-', '.')}` : ''
  const note = loaded.loading
    ? '관리비를 불러오는 중…'
    : !fee?.available
      ? (fee?.message ?? '관리비를 불러오지 못했어요')
      : `K-apt ${period} 월 관리비 · ${byArea ? '단지 전체를 전용면적으로 나눈 추정' : '세대당 평균'}`

  return (
    <div className="mt-3 border-t border-neutral-500/15 pt-2.5">
      <p className="text-xs font-semibold">
        관리비
        {amounts && <span className="ml-1.5 font-normal text-neutral-400">{byArea ? `전용 ${Math.round(area)}㎡ 추정` : '세대당'}</span>}
      </p>
      <div className="mt-1.5 grid grid-cols-3 gap-2 text-center">
        {(
          [
            ['겨울', amounts?.winter],
            ['여름', amounts?.summer],
            ['평균', amounts?.avg],
          ] as const
        ).map(([season, value]) => (
          <div key={season}>
            <p className="text-[11px] text-neutral-400">{season}</p>
            <p className={`mt-0.5 font-semibold ${value == null ? 'text-neutral-400' : ''}`}>{value == null ? '—' : won(value * times)}</p>
          </div>
        ))}
      </div>
      <p className="mt-1 text-[11px] break-keep text-neutral-400">{note}</p>
    </div>
  )
}

/** 원 → '29만원' (10만원이 안 되면 '8.4만원') */
function won(value: number): string {
  const man = value / 10000
  return `${man >= 10 ? Math.round(man).toLocaleString() : man.toFixed(1)}만원`
}

function Fact({ children }: { children: string | null }) {
  if (!children) return null
  return (
    <li className="flex min-w-0 items-center gap-1.5">
      <span className="size-1 shrink-0 rounded-full bg-neutral-400" />
      <span className="truncate">{children}</span>
    </li>
  )
}

/** '2018-12' → '2018년 12월 (9년차)' */
function approved(month: string | null): string | null {
  if (!month) return null
  const [y, m] = month.split('-').map(Number)
  if (!y) return null
  const age = new Date().getFullYear() - y + 1
  return `${y}년 ${m}월${age > 0 ? ` (${age}년차)` : ''}`
}

/** 주차공간 — '세대당 1.3대 (총 12,602대)', 세대당 대수는 굵은 주황 */
function Parking({ perHousehold, total }: { perHousehold: number; total: number | null }) {
  return (
    <p className="mt-3 border-t border-neutral-500/15 pt-2.5 text-xs">
      <span className="font-semibold">주차공간</span>
      <span className="ml-2">
        <b className="font-bold text-orange-600 dark:text-orange-400">세대당 {perHousehold.toFixed(1)}대</b>
        {total != null && <span className="text-neutral-500 dark:text-neutral-400"> (총 {total.toLocaleString()}대)</span>}
      </span>
    </p>
  )
}
