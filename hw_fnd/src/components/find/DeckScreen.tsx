import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ComplexSummary, FavoriteSnapshot, FavoriteType, Workplace } from '../../api/client'
import type { Wish } from '../../api/home'
import { hide, keyOf, like, pass, unhide, unlike, unpass } from '../../store/findStore'
import { kindColor } from '../../utils/favoriteStyle'
import { type PanelSwipe, narrowPeekRem, panelTopStyle, useToast } from '../../utils/sidePanel'
import { HIDE_LABEL, hideNote } from '../../utils/listingMenu'
import { useAuthStore } from '../../store/authStore'
import type { FindKind } from '../../utils/menus'
import { KOREA_CENTER, useMapStage } from '../../utils/useMapStage'
import { useResidence } from '../../utils/useResidence'
import { ComplexMap, type ComplexMapControls, type MapPin } from '../ComplexMap'
import { MapStagePage } from '../MapStageParts'
import { type MoreItem, MoreMenu } from '../MoreMenu'
import { OrbitControls } from '../OrbitControls'
import type { PlacePanelProps } from '../PlaceMapScreen'
import type { IsoRegions } from '../isoMap'
import { FindSwitch } from './FindSwitch'

/** 넘겨 보는 카드 한 장 */
export interface DeckCard {
  type: FavoriteType
  /** 좋아요·넘기기에 쓰는 id */
  id: string
  title: string
  /** 뒤에 비치는 카드에 — 가격과 짧은 설명 */
  price: string
  sub: string
  lat: number | null
  lng: number | null
  /** 읍면동 가운데로 어림한 자리 */
  approx?: boolean
  /** 자리를 모를 때 지도에 보일 곳 ("서울특별시>송파구") */
  area?: string | null
  /** 아파트 단지면 — 대지를 칠하고 다 보이게 맞춘다 */
  complexId?: string | null
  complex?: ComplexSummary | null
  snapshot?: FavoriteSnapshot
  /** ⋯ 에 더 넣을 것 — 매물이면 올린 사람을 차단·신고하기 */
  menu?: MoreItem[]
}

type Choice = 'like' | 'pass' | 'hide'
interface Decision {
  card: DeckCard
  choice: Choice
}

const cardKey = (c: DeckCard) => keyOf(c.type, c.id)
/** 물건 창의 이름 — 카드를 넘겨도 올리고 내린 자리가 그대로이게 하나로 쓴다 */
const SHEET = 'deck'
/** 날아가는 카드를 치우기까지 (ms) — SidePanelFrame 의 460ms 보다 조금 길게 */
const FLY_MS = 480
/** 남은 카드가 이만큼이면 더 부른다 */
const LOW = 4
const NO_COMPLEXES: ComplexSummary[] = []

/**
 * 추천 넘겨 보기 — 지도는 물건 하나를 화면에 붙잡아 두고 돌며(휠로는 확대·축소만), 물건 창이 소개팅 앱의 카드처럼 넘어간다.
 * 오른쪽(좋아요)이면 관심에, 왼쪽(넘기기)이면 다시 안 보이게. 매물·청약·임대·공경매가 카드와 창만 바꿔 같이 쓴다
 */
export function DeckScreen({
  kind,
  title,
  cards,
  more,
  bar,
  regionPaths,
  workplace,
  now,
  panel,
  lead,
  onAhead,
  likedText,
  empty,
}: {
  kind: FindKind
  title: string
  /** 볼 차례대로. 이미 정한 것이 섞여 있어도 된다 — 아직 받는 중이면 null */
  cards: DeckCard[] | null
  /** 카드가 얼마 안 남았을 때 — 더 부른다 */
  more?: () => void
  /** 위 왼쪽의 조건 줄 */
  bar: ReactNode
  /** 카드가 없을 때 지도에 보일 곳 ("서울특별시>송파구") */
  regionPaths: string[]
  workplace: Workplace | null
  /** 인터뷰에서 답한 지금 사는 곳 */
  now: Wish['now']
  panel: (card: DeckCard, props: PlacePanelProps & { swipe: PanelSwipe }) => ReactNode
  /** 카드 내용 맨 위 — 왜 골랐는지 */
  lead: (card: DeckCard) => ReactNode
  /** 다음 카드를 미리 받아 두기 */
  onAhead?: (card: DeckCard) => void
  /** 좋아요를 누르면 잠깐 뜨는 글 */
  likedText: (card: DeckCard) => ReactNode
  /** 카드가 없을 때 대신 보일 것 — liked 는 이번에 좋아요한 수, seen 은 본 수 */
  empty: (state: { seen: number; liked: number }) => ReactNode
}) {
  /** 이번에 정한 것 — 되돌리기는 맨 뒤부터 */
  const [done, setDone] = useState<Decision[]>([])
  const [flights, setFlights] = useState<{ card: DeckCard; side: 1 | -1 }[]>([])
  const [back, setBack] = useState<{ key: string; side: 1 | -1 } | null>(null)
  const [toast, setToast] = useState<{ n: number; text: ReactNode } | null>(null)
  const [warn, setWarn] = useToast()

  const left = useMemo(() => {
    const gone = new Set(done.map((d) => cardKey(d.card)))
    return cards?.filter((c) => !gone.has(cardKey(c))) ?? null
  }, [cards, done])
  const card = left?.[0] ?? null
  const next = left?.[1] ?? null
  const key = card && cardKey(card)

  // 얼마 안 남았으면 더 부르고, 다음 카드의 내용은 미리 받는다
  const count = left?.length ?? null
  const moreRef = useRef(more)
  const aheadRef = useRef(onAhead)
  useEffect(() => {
    moreRef.current = more
    aheadRef.current = onAhead
  })
  useEffect(() => {
    if (count != null && count <= LOW) moreRef.current?.()
  }, [count])
  useEffect(() => {
    if (next) aheadRef.current?.(next)
  }, [next])

  // ── 자리 ──
  const mapControls = useRef<ComplexMapControls>(null)
  const [iso, setIso] = useState<IsoRegions | null>(null)
  const stage = useMapStage({ controls: mapControls, pickedId: card ? SHEET : null, placeKey: SHEET, foldable: true, listOpen: false, bare: true, paged: false, swipe: true })
  const { narrow } = stage
  // 휴대폰에서는 조건이 길면 위 줄이 두 줄이 된다 — 끝까지 펼친 창이 그 밑에서 시작하게 잰다
  const barRef = useRef<HTMLDivElement>(null)
  const [barH, setBarH] = useState(36)
  useEffect(() => {
    const el = barRef.current
    if (!el) return
    const ro = new ResizeObserver(() => setBarH(el.offsetHeight))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const top = narrow ? BAR_GAP + barH : 12
  const pos = stage.sheetOf(SHEET)

  // 카드가 바뀌면 지도도 그 물건으로 — 창에 가리지 않는 곳 가운데에 붙잡아 두고 돈다
  const showRef = useRef<() => void>(() => {})
  useEffect(() => {
    showRef.current = () => {
      if (card?.lat != null && card.lng != null) stage.showSpot(card.lng, card.lat, card.complexId ?? undefined, pos === 'down' ? 'down' : 'half')
      else {
        const box = (card?.area && iso?.boxOfAreas([card.area])) || iso?.boxOfAreas(regionPaths)
        if (box) mapControls.current?.showBox(box, stage.spotPadding(pos === 'down' ? 'down' : 'half'))
        else mapControls.current?.home()
      }
    }
  })
  const places = regionPaths.join()
  useEffect(() => {
    if (iso) showRef.current()
  }, [iso, key, places])

  // ── 정하기 ──
  const decide = useCallback(
    (choice: Choice) => {
      if (!card) return
      const side = choice === 'like' ? 1 : -1
      if (choice === 'like') like(card)
      else if (choice === 'hide') hide({ type: card.type, id: card.id, title: card.title })
      else pass(card.type, card.id)
      const text = choice === 'like' ? likedText(card) : choice === 'hide' ? hiddenText() : null
      setToast((t) => (text == null ? null : { n: (t?.n ?? 0) + 1, text }))
      setBack(null)
      setDone((d) => [...d, { card, choice }])
      setFlights((f) => [...f, { card, side }])
      setTimeout(() => setFlights((f) => f.filter((x) => x.card !== card)), FLY_MS)
    },
    [card, likedText],
  )
  const undo = useCallback(() => {
    const last = done.at(-1)
    if (!last) return
    if (last.choice === 'like') unlike(last.card.type, last.card.id)
    else if (last.choice === 'hide') unhide(last.card.type, last.card.id)
    else unpass(last.card.type, last.card.id)
    setToast(null)
    setFlights((f) => f.filter((x) => x.card !== last.card))
    setBack({ key: cardKey(last.card), side: last.choice === 'like' ? 1 : -1 })
    setDone(done.slice(0, -1))
  }, [done])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.key !== 'z' && e.key !== 'Backspace') || e.altKey || e.shiftKey) return
      if (e.target instanceof Element && e.target.closest('input, textarea, select, [role=dialog], [contenteditable=true]')) return
      e.preventDefault()
      undo()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [undo])
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 3500)
    return () => clearTimeout(t)
  }, [toast])

  // ── 지도 ──
  const complexes = useMemo(() => (card?.complex ? [card.complex] : NO_COMPLEXES), [card])
  const pins = useMemo<MapPin[] | undefined>(() => {
    // 단지는 대지를 칠한다 — 점은 단지가 아닌 것만
    if (card?.lat == null || card.lng == null || card.complex) return undefined
    return [{ key: SHEET, lng: card.lng, lat: card.lat, color: kindColor(card.type), count: 1, approx: card.approx, label: card.title }]
  }, [card])
  const activePins = useMemo(() => [SHEET], [])
  const work = useMemo(() => (workplace?.lat != null && workplace.lng != null ? { name: workplace.name || '다니는 곳', lat: workplace.lat, lng: workplace.lng } : null), [workplace])
  const home = useResidence(now)
  const place = useMemo(() => (card?.lat != null && card.lng != null ? { lat: card.lat, lng: card.lng } : null), [card])

  const swipeOf = (c: DeckCard, flying: 1 | -1 | null): PanelSwipe => ({
    decide: (liked) => {
      // 날아가는 중인 카드는 더 듣지 않는다
      if (!flying) decide(liked ? 'like' : 'pass')
    },
    flying,
    back: back?.key === cardKey(c) ? back.side : null,
    lead: lead(c),
    menu: (
      <MoreMenu
        label="이 카드 메뉴"
        onOpen={() => pos === 'down' && stage.moveSheet(SHEET, 'half')}
        items={[{ label: HIDE_LABEL, note: hideNote(c.type), run: () => decide('hide') }, ...(c.menu ?? [])]}
      />
    ),
    actions: <DeckActions onDecide={flying ? undefined : (liked) => decide(liked ? 'like' : 'pass')} onUndo={done.length > 0 && !flying ? undo : undefined} />,
  })
  const frame = {
    top,
    narrow,
    leaving: false,
    pos,
    onMove: (p: typeof pos) => stage.moveSheet(SHEET, p),
    // 카드는 닫지 않는다 — 좁은 화면에서는 Esc 로 반만
    onClose: () => stage.moveSheet(SHEET, 'half'),
  }
  const pointAt = (c: DeckCard) => (c.lat != null && c.lng != null ? { lat: c.lat, lng: c.lng } : null)
  /** 지금 카드와 날아가는 카드 — 같은 자리(key)에 두어 날아가는 동안 다시 그려지지 않게 */
  const shown = [...(card ? [{ card, side: null }] : []), ...flights]

  return (
    <MapStagePage stage={stage} title={title} covered={card != null}>
      <ComplexMap
        ref={mapControls}
        externalControls
        locked
        held
        nearDetail
        pinsOnly
        complexes={complexes}
        selectedId={card?.complex?.id ?? null}
        heat={false}
        onReady={setIso}
        pins={pins}
        activePins={activePins}
        place={place}
        frozen
        center={KOREA_CENTER}
        startWide
        parcels
        hoverTag={false}
        workplace={work}
        home={home}
        pickName={card?.title}
      />

      <div className="pointer-events-none absolute inset-x-0 top-0 z-[64] flex flex-col items-start gap-2 p-3 pr-16 sm:p-4 sm:pr-20 min-[976px]:right-[calc(min(var(--side-w),100vw-var(--list-w)-7rem)+1.500rem)] min-[976px]:pr-16">
        {/* 좁은 화면에서 조건 한 줄이 옆에 안 들어가면 아랫줄로 — 잘라 내면 예산이 안 보인다 */}
        <div ref={barRef} className="pointer-events-auto flex max-w-full flex-wrap items-center gap-2">
          <FindSwitch kind={kind} at="deck" />
          {bar}
        </div>
      </div>

      {card && <OrbitControls controls={mapControls} {...stage.orbit} />}

      {next && <NextCard card={next} style={{ top: panelTopStyle(top, narrow, pos, narrowPeekRem(false, true)) }} narrow={narrow} />}
      {shown.map(({ card: c, side }) => (
        <DeckPanel key={cardKey(c)}>{panel(c, { ...frame, leaving: side != null, point: pointAt(c), swipe: swipeOf(c, side) })}</DeckPanel>
      ))}

      {left && !card && flights.length === 0 && (
        <div className={`absolute right-3 bottom-3 left-3 z-[61] flex max-h-[calc(100%-5rem)] flex-col overflow-y-auto rounded-2xl border border-neutral-200 bg-white p-5 shadow-2xl transition-[translate,opacity] duration-500 ease-out sm:p-6 dark:border-neutral-700 dark:bg-neutral-900 starting:translate-y-10 starting:opacity-0 ${narrow ? 'sm:left-4' : 'sm:top-3 sm:left-auto sm:max-h-none sm:w-[min(var(--side-w),calc(100vw-var(--list-w)-7rem))] sm:justify-center'}`}>
          {empty({ seen: done.length, liked: done.filter((d) => d.choice === 'like').length })}
          {done.length > 0 && (
            <button type="button" onClick={undo} className="mx-auto mt-3 cursor-pointer text-xs text-neutral-500 underline underline-offset-2 hover:text-neutral-800 dark:text-neutral-400 dark:hover:text-neutral-100">
              마지막 것 되돌리기
            </button>
          )}
        </div>
      )}
      {cards == null && <CardSkeleton narrow={narrow} top={panelTopStyle(top, narrow, 'half', narrowPeekRem(false, true))} />}

      <div className={`pointer-events-none absolute inset-x-3 z-[66] flex justify-center ${narrow ? 'top-16' : 'bottom-6 min-[976px]:right-[calc(min(var(--side-w),100vw-var(--list-w)-7rem)+1.500rem)]'}`} aria-live="polite">
        {(toast || warn) && (
          <div key={toast?.n ?? warn} className="pointer-events-auto max-w-full rounded-2xl bg-neutral-900/90 px-4 py-2.5 text-center text-sm break-keep text-white shadow-lg transition-[translate,opacity] duration-300 starting:translate-y-3 starting:opacity-0 dark:bg-neutral-100/95 dark:text-neutral-900">
            {toast?.text ?? warn}
          </div>
        )}
      </div>
      {/* 처음 온 사람에게 한 번 — 어떻게 넘기는지 */}
      {card && done.length === 0 && <SwipeHint narrow={narrow} onSeen={setWarn} />}
    </MapStagePage>
  )
}

/** 위 조건 줄의 위아래 빈틈 (px) — 줄 높이에 더하면 휴대폰에서 창을 위까지 펼쳤을 때의 위 끝 */
const BAR_GAP = 20

const hiddenText = () => `이제 추천에 안 나와요 · ${useAuthStore.getState().me ? '회원정보의 ‘차단·신고’에서' : '아래 되돌리기로'} 되돌릴 수 있어요`

const DeckPanel = ({ children }: { children: ReactNode }) => children

const HINT_KEY = 'hw-swipe-hint'
/** 처음 한 번만 — 글로 알린다 (띄우는 것은 부르는 쪽의 토스트) */
function SwipeHint({ narrow, onSeen }: { narrow: boolean; onSeen: (text: string) => void }) {
  const told = useRef(false)
  useEffect(() => {
    if (told.current || localStorage.getItem(HINT_KEY)) return
    told.current = true
    const t = setTimeout(() => {
      localStorage.setItem(HINT_KEY, '1')
      onSeen(narrow ? '오른쪽으로 밀면 좋아요, 왼쪽으로 밀면 넘기기' : '카드를 끌거나 키보드 ← → 로 넘겨 보세요. 지도는 휠로 확대돼요')
    }, 1200)
    return () => clearTimeout(t)
  }, [narrow, onSeen])
  return null
}

/** 카드 맨 아래 — 되돌리기 · 넘기기 · 좋아요 */
function DeckActions({ onDecide, onUndo }: { onDecide?: (liked: boolean) => void; onUndo?: () => void }) {
  const big = 'inline-flex h-12 flex-1 cursor-pointer items-center justify-center gap-2 rounded-full text-base font-bold transition-[scale,background-color,filter] active:scale-95'
  return (
    <div className="flex items-center gap-2.5">
      <button
        type="button"
        onClick={onUndo}
        disabled={!onUndo}
        aria-label="마지막 것 되돌리기"
        title="마지막 것 되돌리기 (Z)"
        className="flex h-12 w-12 shrink-0 cursor-pointer items-center justify-center rounded-full border border-neutral-200 text-neutral-500 transition-colors hover:border-neutral-400 hover:text-neutral-800 disabled:cursor-default disabled:opacity-35 dark:border-neutral-700 dark:text-neutral-400 dark:hover:text-neutral-100"
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M9 14 4 9l5-5" />
          <path d="M4 9h10a6 6 0 0 1 0 12h-3" />
        </svg>
      </button>
      <button type="button" onClick={() => onDecide?.(false)} title="넘기기 (←)" className={`${big} border border-neutral-300 text-neutral-700 hover:bg-neutral-500/10 dark:border-neutral-600 dark:text-neutral-200`}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden>
          <path d="M6 6l12 12M18 6 6 18" />
        </svg>
        넘기기
      </button>
      <button type="button" onClick={() => onDecide?.(true)} title="좋아요 (→)" className={`btn-accent ${big}`}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
          <path d="M12 21s-7.5-4.7-9.6-9.2C.9 8.5 2.9 4.5 6.6 4.5c2.3 0 4.3 1.3 5.4 3.2 1.1-1.9 3.1-3.2 5.4-3.2 3.7 0 5.7 4 4.2 7.3C19.5 16.3 12 21 12 21z" />
        </svg>
        좋아요
      </button>
    </div>
  )
}

const BOX = 'absolute right-3 bottom-3 left-3 rounded-2xl border border-neutral-200 bg-white shadow-xl transition-[top] duration-500 ease-out dark:border-neutral-700 dark:bg-neutral-900'
const boxW = (narrow: boolean) => (narrow ? 'sm:left-4' : 'sm:left-auto sm:w-[min(var(--side-w),calc(100vw-var(--list-w)-7rem))]')

/** 뒤에 겹쳐 있는 다음 카드 — 앞 카드를 밀면 이름과 가격이 보인다. 내용은 앞으로 나온 뒤에 (본 것으로 세지 않게) */
function NextCard({ card, style, narrow }: { card: DeckCard; style: { top: string | number }; narrow: boolean }) {
  return (
    <div aria-hidden style={style} className={`${BOX} ${boxW(narrow)} z-[60] origin-top -translate-y-2 scale-[0.96] px-4 ${narrow ? 'pt-5' : 'pt-3'}`}>
      <p className="truncate text-lg leading-8 font-bold">{card.title}</p>
      <p className="truncate text-sm text-neutral-500 dark:text-neutral-400">{card.sub}</p>
      <p className="mt-4 text-2xl font-bold text-orange-600 dark:text-orange-400">{card.price}</p>
    </div>
  )
}

function CardSkeleton({ narrow, top }: { narrow: boolean; top: string | number }) {
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    const t = setTimeout(() => setSlow(true), 3000)
    return () => clearTimeout(t)
  }, [])
  const line = 'animate-pulse rounded-md bg-neutral-500/15'
  return (
    <div role="status" style={{ top }} className={`${BOX} ${boxW(narrow)} z-[60] flex flex-col overflow-hidden px-4 pt-5`}>
      <div className={`${line} h-6 w-48 max-w-2/3`} />
      <div className={`${line} mt-3 h-4 w-64 max-w-3/4`} />
      <p className="mt-6 text-sm font-semibold">맞는 집을 고르고 있어요</p>
      <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">{slow ? '처음이라 실거래와 이동 시간을 모으는 중이에요. 10초쯤 걸려요.' : '예산과 이동 시간에 맞는 곳부터 보여 드릴게요.'}</p>
      <div className={`${line} mt-6 h-28 w-full`} />
      <div className={`${line} mt-3 h-28 w-full`} />
    </div>
  )
}
