import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ApiError, type FavoriteSnapshot, type FavoriteType } from '../api/client'
import { nameSize, useToast } from '../utils/sidePanel'
import { ApiProblem } from './ApiProblem'
import { CommuteBox } from './CommuteBox'
import { type NextAction, PanelActions } from './journey/PanelActions'
import { PanelAddress } from './PanelAddress'
import type { PlacePanelProps, Placed } from './PlaceMapScreen'
import { PanelClose, PanelToast, SidePanelFrame } from './SidePanelFrame'

/**
 * 임대·분양 공고와 중개 매물 창의 공통 틀 — 이름·닫기 / 도로명주소 / 내용 / 전체 화면으로 보기 / 맨 아래 관심·다음 할 일.
 * 받는 중·오류·없어진 것(404)도 여기서 보인다. 내용은 다 받은 뒤에 그린다
 */
export function PlacePanel({
  noun,
  name,
  fullName,
  favorite,
  next,
  menu,
  address,
  where,
  loading,
  error,
  gone,
  placed,
  href,
  hrefLabel,
  children,
  ...panel
}: PlacePanelProps & {
  /** 스크린 리더와 손잡이 안내에 쓸 이름 ("공고 창") */
  noun: string
  name: string
  /** 줄이기 전 이름 — 이름에 마우스를 올리면 */
  fullName?: string | null
  favorite: { type: FavoriteType; id: string; snapshot?: FavoriteSnapshot } | null
  /** 맨 아래 주황 단추 — 다음 할 일. 받는 중이면 undefined, 담는 것이 다음이면 null */
  next: NextAction | null | undefined
  /** 이름 오른쪽 ⋯ (추천 카드에서는 카드의 것을 쓴다) */
  menu?: ReactNode
  address: string | null
  /** 주소가 없을 때 대신 보일 말 ("경상남도 전체") */
  where?: string | null
  loading: boolean
  error: unknown
  /** 없어졌을 때(404) 보일 말 */
  gone: string
  /** 지도에 어떻게 표시했는지 — 어림했거나 못 했으면 아래에 알린다 */
  placed?: Placed
  /** 상세 화면 — 없으면 창이 전부다 */
  href?: string
  hrefLabel?: string
  children: ReactNode
}) {
  const [toast, setToast] = useToast()
  const missing = error instanceof ApiError && (error.status === 404 || error.status === 400)
  return (
    <SidePanelFrame
      label={name}
      noun={noun}
      {...panel}
      header={
        <>
          <div className="flex items-start gap-2">
            <div className="@container flex h-8 min-w-0 flex-1 items-center">
              <h2 title={fullName ?? name} className={`min-w-0 font-bold ${nameSize(name)}`}>
                {name}
              </h2>
            </div>
            {panel.swipe?.menu ?? menu}
            {!panel.swipe && <PanelClose onClose={panel.onClose} label={`${noun} 닫기`} />}
          </div>
          {address ? (
            <PanelAddress address={address} place={{ kind: 'ADDRESS', id: address }} onToast={setToast} folded={panel.narrow && panel.pos === 'down'} onUnfold={() => panel.onMove('half')} />
          ) : (
            <p className="mt-0.5 truncate py-0.5 text-sm text-neutral-500 dark:text-neutral-400">{where ?? (loading ? '불러오는 중…' : '주소를 몰라요')}</p>
          )}
        </>
      }
      actions={error == null && <PanelActions key={favorite?.id} favorite={favorite} next={loading ? undefined : next} />}
      overlay={<PanelToast text={toast} />}
    >
      {missing ? (
        <div className="rounded-xl bg-white/80 px-4 py-6 text-center dark:bg-neutral-900/80">
          <p className="text-sm font-semibold">{gone}</p>
          <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">끝나서 목록에서 내려갔을 수 있어요.</p>
        </div>
      ) : (
        error != null && <ApiProblem error={error} />
      )}
      {loading && (
        <div className="space-y-3" role="status" aria-label="불러오는 중">
          <Bar className="h-5 w-40" />
          <Bar className="h-9 w-56" />
          <Bar className="h-28 w-full rounded-xl" />
        </div>
      )}
      {!loading && error == null && (
        <div className="space-y-3">
          {children}
          {(placed === 'approx' || (placed === 'none' && address)) && (
            <p className="text-center text-xs text-neutral-500 dark:text-neutral-400">{placed === 'none' ? '주소로 위치를 찾지 못해 지도에는 표시하지 못했어요.' : '번지가 아직 없는 땅이라 지도에는 읍면동 가운데로 표시했어요.'}</p>
          )}
          {href && (
          <Link
            to={href}
            className="flex h-11 items-center justify-center rounded-xl border border-neutral-500/30 bg-white/60 px-3 text-sm font-semibold transition-colors hover:bg-white/90 dark:bg-neutral-900/60 dark:hover:bg-neutral-900/90"
          >
            <span className="truncate">{hrefLabel}</span>
          </Link>
          )}
        </div>
      )}
    </SidePanelFrame>
  )
}

const Bar = ({ className }: { className: string }) => <div className={`animate-pulse rounded-md bg-neutral-500/20 ${className}`} />

/** 다니는 곳까지 걸리는 시간 칸 — 자리를 알 때만 */
export function PanelCommute({ name, point, approximate }: { name: string; point: PlacePanelProps['point']; approximate?: boolean }) {
  return point ? <CommuteBox name={name} point={point} approximate={approximate} className="rounded-xl border border-neutral-200 bg-white p-3 dark:border-neutral-800 dark:bg-neutral-800/40" /> : null
}

/** 창 맨 위의 작은 이름표 줄 */
export const PanelChips = ({ children }: { children: ReactNode }) => <div className="flex flex-wrap items-center gap-1.5 text-xs">{children}</div>
export const PanelChip = ({ children }: { children: ReactNode }) => <span className="inline-flex items-center gap-1 rounded-md bg-neutral-500/15 px-2 py-0.5 font-medium">{children}</span>

/** 큰 금액과 그 이름, 아래 짧은 설명 줄 */
export function PanelPrice({ label, price, lines }: { label: string; price: ReactNode; lines: ReactNode[] }) {
  const shown = lines.filter((l) => l != null && l !== false && l !== '')
  return (
    <div>
      <p className="text-xs text-neutral-500 dark:text-neutral-400">{label}</p>
      <p className="mt-0.5 text-xl font-bold break-keep text-orange-600 sm:text-2xl dark:text-orange-400">{price}</p>
      {shown.length > 0 && (
        <ul className="mt-1.5 space-y-0.5 text-sm break-keep text-neutral-600 dark:text-neutral-300">
          {shown.map((l, i) => (
            <li key={i}>{l}</li>
          ))}
        </ul>
      )}
    </div>
  )
}
