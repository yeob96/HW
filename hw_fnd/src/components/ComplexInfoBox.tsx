import { type ComplexBuilding, fetchComplexBuilding } from '../api/client'
import { useLoad } from '../utils/useLoad'

/** 세대당 주차대수 막대의 끝 (대) */
const PARKING_MAX = 3
/** 이 아래면 '부족', 이 사이면 '보통', 위면 '여유' — 막대에 눈금으로도 */
const PARKING_LOW = 1.2
const PARKING_OK = 1.5

/**
 * 아파트 시세 단지 창의 '단지 정보' 칸 — 시세 그래프 아래, 분양 당시 정보 위.
 * 왼쪽은 평형 구조도 자리, 오른쪽은 건축물대장에서 읽은 세대수·사용승인·동수·최고층·용적률·건폐율과 관리비·주차공간.
 * 구조도와 관리비는 아직 받을 곳이 없어 자리만 둔다
 */
export function ComplexInfoBox({ complexId, areaLabel, className = '' }: { complexId: string; areaLabel: string | null; className?: string }) {
  const loaded = useLoad(`building:${complexId}`, (signal) => fetchComplexBuilding(complexId, signal))
  const b: ComplexBuilding | null = loaded.loading ? null : (loaded.data ?? null)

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

              {/* 관리비 — 공동주택관리정보시스템(K-apt)을 이으면 겨울·여름·평균 */}
              <div className="mt-3 border-t border-neutral-500/15 pt-2.5">
                <p className="text-xs font-semibold">관리비</p>
                <div className="mt-1.5 grid grid-cols-3 gap-2 text-center">
                  {['겨울', '여름', '평균'].map((season) => (
                    <div key={season}>
                      <p className="text-[11px] text-neutral-400">{season}</p>
                      <p className="mt-0.5 font-semibold text-neutral-400">—</p>
                    </div>
                  ))}
                </div>
                <p className="mt-1 text-[11px] text-neutral-400">관리비는 준비 중이에요</p>
              </div>

              {b.parkingPerHousehold != null && <Parking perHousehold={b.parkingPerHousehold} total={b.parking} />}
              {b.source && <p className="mt-2 text-[10px] text-neutral-400">{b.source} 기준</p>}
            </>
          )}
        </div>
      </div>
    </section>
  )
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

/** 주차공간 — 세대당 주차대수를 0~3대 막대에, 1.2·1.5 눈금으로 부족·보통·여유 */
function Parking({ perHousehold, total }: { perHousehold: number; total: number | null }) {
  const level = perHousehold < PARKING_LOW ? '부족' : perHousehold < PARKING_OK ? '보통' : '여유'
  const color = perHousehold < PARKING_LOW ? 'bg-rose-500' : perHousehold < PARKING_OK ? 'bg-indigo-500' : 'bg-emerald-500'
  const at = (v: number) => `${(Math.min(v, PARKING_MAX) / PARKING_MAX) * 100}%`
  return (
    <div className="mt-3 border-t border-neutral-500/15 pt-2.5">
      {/* 이름 줄 아래에 막대를 칸 너비 그대로 — 옆에 두면 좁은 화면에서 1.2·1.5 눈금 글자가 붙었다 */}
      <div>
        <p className="text-xs font-semibold">
          주차공간 <span className={perHousehold < PARKING_LOW ? 'text-rose-500' : perHousehold < PARKING_OK ? 'text-indigo-500' : 'text-emerald-500'}>{level}</span>
          <span className="ml-1.5 font-normal text-neutral-500 dark:text-neutral-400">세대당 {perHousehold}대</span>
        </p>
        <div className="mt-1.5">
          <div className="relative h-2 rounded-full bg-neutral-500/20" role="img" aria-label={`세대당 주차 ${perHousehold}대`}>
            <div className={`absolute inset-y-0 left-0 rounded-full ${color}`} style={{ width: at(perHousehold) }} />
            {[PARKING_LOW, PARKING_OK].map((v) => (
              <span key={v} className="absolute -top-0.5 h-3 w-px bg-neutral-500/70" style={{ left: at(v) }} />
            ))}
          </div>
          <div className="relative mt-0.5 h-3.5 text-[10px] text-neutral-400 tabular-nums">
            <span className="absolute left-0">0</span>
            {[PARKING_LOW, PARKING_OK].map((v) => (
              <span key={v} className="absolute -translate-x-1/2" style={{ left: at(v) }}>
                {v}
              </span>
            ))}
            <span className="absolute right-0">{PARKING_MAX}대</span>
          </div>
        </div>
      </div>
      {total != null && <p className="mt-0.5 text-[11px] text-neutral-400">총 {total.toLocaleString()}대</p>}
    </div>
  )
}
