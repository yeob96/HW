import { type ReactNode, useEffect, useRef, useState } from 'react'
import { ApiError, type CommuteMode, type Route } from '../api/client'
import { useWorkplace } from '../store/workplaceStore'
import { type CommuteStep, commuteFacts, commuteSteps, directionLinks, formatDistance, formatMinutes } from '../utils/commute'
import { type CommuteResult, useCommute, useCommuteMode } from '../utils/useCommute'
import { BrandMark } from './BrandMark'
import { InfoTip } from './InfoTip'
import { WorkplaceModal } from './WorkplaceModal'

const MODES: readonly { key: CommuteMode; label: string; icon: ReactNode }[] = [
  {
    key: 'CAR',
    label: '자차',
    icon: <path d="M5 16V11.5L6.8 7.2A2 2 0 0 1 8.6 6h6.8a2 2 0 0 1 1.8 1.2L19 11.5V16M4 11.5h16a1 1 0 0 1 1 1V17H3v-4.5a1 1 0 0 1 1-1ZM5.5 17v2M18.5 17v2M7 14.2h.01M17 14.2h.01" />,
  },
  {
    key: 'TRANSIT',
    label: '대중교통',
    icon: <path d="M7 3.5h10a2 2 0 0 1 2 2V15a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5.5a2 2 0 0 1 2-2ZM5 11h14M8.5 14.2h.01M15.5 14.2h.01M8 17l-2 3.5M16 17l2 3.5" />,
  },
]

/**
 * 다니는 곳까지 — 자차와 대중교통이 얼마나 걸리는지 나란히, 고른 쪽의 길을 아래에.
 * 대중교통은 가장 빠른 길로 어디서 무엇을 타고 갈아타는지 차례대로 보인다. 같은 길을 네이버지도·카카오맵에서 연다.
 * 길찾기 호출을 아끼려고 화면에 보일 때 잰다
 */
export function CommuteBox({ name, point, approximate, settleMs = 0, className = '' }: { /** 출발지 이름 — 네이버·카카오에 적힌다 */ name: string; point: { lat: number; lng: number }; /** 읍면동 가운데처럼 어림한 자리 */ approximate?: boolean; /** 화면에 이만큼 머문 뒤에 잰다 — 카드를 빨리 넘길 때 스친 곳까지 재지 않게 */ settleMs?: number; className?: string }) {
  const workplace = useWorkplace()
  const [picking, setPicking] = useState(false)
  const [box, seen] = useSeen<HTMLElement>()
  const [mode, setMode] = useCommuteMode()
  const results = useCommute(seen ? point : null, workplace, settleMs)
  const { route, error } = results[mode]
  const place = workplace && (workplace.name || workplace.address || '다니는 곳')
  const links = workplace && directionLinks({ name, ...point }, { name: place!, lat: workplace.lat, lng: workplace.lng }, mode)

  return (
    <section ref={box} aria-label="다니는 곳까지 걸리는 시간" className={`@container text-xs ${className}`}>
      <div className={`flex min-h-6 items-center gap-2 ${place ? '' : 'flex-wrap'}`}>
        <h3 className="shrink-0 font-semibold">다니는 곳까지</h3>
        {place ? (
          <>
            <button type="button" onClick={() => setPicking(true)} title={`${workplace.address ?? place} — 다니는 곳 바꾸기`} className="-my-1 flex min-w-0 cursor-pointer items-center gap-0.5 rounded-md py-1 text-neutral-500 hover:text-orange-600 dark:text-neutral-400 dark:hover:text-orange-400">
              <span className="truncate">{place}</span>
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0" aria-hidden>
                <path d="m9 6 6 6-6 6" />
              </svg>
              <span className="sr-only">다니는 곳 바꾸기</span>
            </button>
            <span className="ml-auto flex">
              <InfoTip label="걸리는 시간을 재는 방법" place="right-0 bottom-full mb-1.5">
                집에서 가는 방향으로 잰 시간이에요.
                <br />
                <span className="opacity-75">자차는 지금 도로 사정(카카오모빌리티), 대중교통은 평일 아침 8시에 나설 때 가장 빠른 길(국가교통DB 시간표)이에요.{approximate && ' 정확한 번지를 몰라 근처에서 쟀어요.'}</span>
              </InfoTip>
            </span>
          </>
        ) : (
          <button type="button" onClick={() => setPicking(true)} className="btn-accent h-8 max-w-full grow truncate @[17rem]:ml-auto @[17rem]:grow-0 cursor-pointer rounded-lg px-3 text-xs font-semibold">
            다니는 곳 정하고 시간 보기
          </button>
        )}
      </div>

      {!place && <p className="mt-1 break-keep text-neutral-500 dark:text-neutral-400">한 번만 정하면 집마다 자차·대중교통 시간과 갈아타는 길을 보여 드려요.</p>}

      {links && (
        <>
          <div role="radiogroup" aria-label="이동 수단" className="mt-2 grid grid-cols-2 gap-2">
            {MODES.map((m) => (
              <ModeTile key={m.key} label={m.label} icon={m.icon} result={results[m.key]} on={mode === m.key} onPick={() => setMode(m.key)} />
            ))}
          </div>
          {mode === 'TRANSIT' && (route ? <Steps route={route} place={place!} /> : error == null && <StepsLoading />)}
          {error != null && <p className="mt-2 break-keep text-neutral-500 dark:text-neutral-400">{problem(error)}</p>}
          <div className="mt-2.5 grid grid-cols-2 gap-2">
            {(['naver', 'kakao'] as const).map((brand) => (
              <a
                key={brand}
                href={links[brand]}
                target="_blank"
                rel="noopener noreferrer"
                // 추천 카드를 여기를 잡고 밀어도 링크가 끌려 나오지 않게
                draggable={false}
                className="flex h-9 min-w-0 items-center justify-center gap-1.5 rounded-lg border border-neutral-300/80 bg-white/60 px-1 font-medium transition-colors hover:border-neutral-400 hover:bg-white dark:border-neutral-700 dark:bg-neutral-900/50 dark:hover:border-neutral-500 dark:hover:bg-neutral-900"
              >
                <BrandMark brand={brand} />
                <span className="truncate">
                  {brand === 'naver' ? '네이버지도' : '카카오맵'}
                  <span className="hidden @[18rem]:inline">{brand === 'naver' ? '로' : '으로'} 보기</span>
                </span>
              </a>
            ))}
          </div>
        </>
      )}
      {picking && <WorkplaceModal onClose={() => setPicking(false)} />}
    </section>
  )
}

function ModeTile({ label, icon, result: { route, error }, on, onPick }: { label: string; icon: ReactNode; result: CommuteResult; on: boolean; onPick: () => void }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      onClick={onPick}
      className={`flex min-w-0 cursor-pointer flex-col items-stretch justify-start rounded-xl border px-3 py-2 text-left transition-colors ${
        on ? 'border-orange-500 bg-orange-500/8 dark:border-orange-400/80' : 'border-neutral-300/80 bg-white/50 hover:border-neutral-400 dark:border-neutral-700 dark:bg-neutral-900/40 dark:hover:border-neutral-500'
      }`}
    >
      <span className={`flex items-center gap-1 font-medium ${on ? 'text-orange-700' : 'text-neutral-500 dark:text-neutral-400'}`}>
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          {icon}
        </svg>
        {label}
      </span>
      {route ? (
        <>
          <span className="mt-0.5 block truncate text-lg leading-7 font-bold tabular-nums">{formatMinutes(route.minutes)}</span>
          <span className="flex flex-wrap gap-x-1 text-[11px] text-neutral-500 dark:text-neutral-400">
            {commuteFacts(route)
              .split(' · ')
              .map((fact, i) => (
                <span key={i} className="whitespace-nowrap">
                  {i > 0 && <span className="hidden @[18rem]:inline">· </span>}
                  {fact}
                </span>
              ))}
          </span>
        </>
      ) : error != null ? (
        <>
          <span className="mt-0.5 block text-lg leading-7 font-bold text-neutral-400">—</span>
          <span className="block truncate text-[11px] text-neutral-500 dark:text-neutral-400">{error instanceof ApiError && error.status === 404 ? '길을 못 찾았어요' : '지금은 못 재요'}</span>
        </>
      ) : (
        <span role="status" aria-label={`${label} 시간을 재는 중`} className="block animate-pulse">
          <span className="mt-1.5 mb-1.5 block h-5 w-16 rounded bg-neutral-500/20" />
          <span className="my-1 block h-2.5 w-24 max-w-full rounded bg-neutral-500/15" />
        </span>
      )}
    </button>
  )
}

/** 어디서 무엇을 타고 어디서 갈아타는지 — 위에서 아래로. 탈것은 노선 색 */
function Steps({ route, place }: { route: Route; place: string }) {
  const steps = commuteSteps(route)
  return (
    <ol aria-label="가장 빠른 길" className="mt-2.5 rounded-xl bg-neutral-500/8 px-3 py-2.5">
      {steps.map((s, i) => (
        <li key={i} className="relative flex gap-2.5 pb-2 last:pb-0">
          {/* 단계를 잇는 줄 — 타는 동안은 노선 색 실선, 걷기는 회색 점선 */}
          {i < steps.length - 1 && <span className={`absolute top-4 bottom-0 left-[5px] w-0 ${s.kind === 'ride' ? 'border-l-2' : 'border-l-2 border-dotted border-neutral-400/70'}`} style={s.kind === 'ride' ? { borderColor: s.color } : undefined} aria-hidden />}
          <span className={`relative z-[1] mt-1 size-3 shrink-0 rounded-full ${s.kind === 'ride' ? 'ring-2 ring-white dark:ring-neutral-900' : 'border-2 border-neutral-400/80 bg-white dark:bg-neutral-900'}`} style={s.kind === 'ride' ? { background: s.color } : undefined} aria-hidden />
          <Step step={s} place={place} />
        </li>
      ))}
    </ol>
  )
}

function Step({ step: s, place }: { step: CommuteStep; place: string }) {
  if (s.kind === 'ride')
    return (
      <div className="min-w-0 flex-1 leading-5">
        {/* 노선·정류장 이름은 어디서 타는지라 자르지 않는다 — 좁으면 줄을 바꾼다 */}
        <p className="flex items-start gap-1.5">
          <span className="min-w-0 rounded px-1.5 text-[11px] leading-[18px] font-bold break-words text-white" style={{ background: s.color }}>
            {s.line}
          </span>
          <span className="ml-auto shrink-0 font-semibold tabular-nums">{formatMinutes(s.minutes)}</span>
        </p>
        <p className="mt-0.5 break-keep">
          {s.from && (
            <>
              <b className="font-semibold">{s.from}</b>에서 타서{' '}
            </>
          )}
          {s.to && (
            <>
              <b className="font-semibold">{s.to}</b>에서 내려요
            </>
          )}
          {s.stops && <span className="whitespace-nowrap text-neutral-500 dark:text-neutral-400"> · {s.stops}</span>}
        </p>
      </div>
    )
  const note = 'text-neutral-500 dark:text-neutral-400'
  if (s.kind === 'transfer')
    return (
      <p className={`flex min-w-0 flex-1 items-start gap-1.5 leading-5 ${note}`}>
        <span className="shrink-0 rounded bg-orange-500/15 px-1.5 text-[11px] leading-[18px] font-semibold text-orange-700">환승</span>
        <span className="min-w-0">{s.next} 타러 이동</span>
        <span className="ml-auto shrink-0 tabular-nums">{s.minutes > 0 ? `걷기 ${s.minutes}분` : '바로'}</span>
      </p>
    )
  return (
    <p className={`flex min-w-0 flex-1 items-start gap-1.5 leading-5 ${note}`}>
      <span className="min-w-0">
        {s.to ?? place}까지 걷기 <span className="opacity-80">({formatDistance(s.distanceM)})</span>
      </span>
      <span className="ml-auto shrink-0 tabular-nums">{formatMinutes(s.minutes)}</span>
    </p>
  )
}

const StepsLoading = () => (
  <div className="mt-2.5 h-36 animate-pulse rounded-xl bg-neutral-500/8" role="status" aria-label="가장 빠른 길을 찾는 중" />
)

function problem(error: unknown): string {
  if (error instanceof ApiError && error.status === 404) return '이 이동 수단으로 가는 길을 찾지 못했어요. 아래 지도에서 확인해 보세요.'
  if (error instanceof ApiError && error.code === 'QUOTA_EXCEEDED') return '오늘 길찾기를 많이 써서 잠시 쉬고 있어요. 아래 지도에서 바로 볼 수 있어요.'
  if (error instanceof ApiError && error.code === 'TOO_MANY_REQUESTS') return error.message
  return '지금은 시간을 재지 못했어요. 아래 지도에서 바로 볼 수 있어요.'
}

/** 화면에 한 번이라도 보였는지 */
function useSeen<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [seen, setSeen] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el || seen) return
    const io = new IntersectionObserver(([e]) => e.isIntersecting && setSeen(true))
    io.observe(el)
    return () => io.disconnect()
  }, [seen])
  return [ref, seen] as const
}
