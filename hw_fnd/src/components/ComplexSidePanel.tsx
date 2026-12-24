import { useEffect, useMemo, useRef, useState } from 'react'
import { type ComplexDetail, type ComplexSummary, type FavoriteSnapshot, fetchComplex } from '../api/client'
import { formatArea } from '../utils/area'
import { formatManwon } from '../utils/format'
import { useLoad } from '../utils/useLoad'
import { useRecordView } from '../utils/useRecordView'
import { ApiProblem } from './ApiProblem'
import { CommunityPanel } from './CommunityPanel'
import { ComplexInfoBox } from './ComplexInfoBox'
import { ComplexPresaleBox } from './ComplexPresaleBox'
import { ComplexPriceChart, DealPairChart, type DealPairRow, type MonthRange, type PriceSeries, type TradeDot } from './ComplexPriceChart'
import { SERIES_COLORS, eok } from '../utils/priceSeries'
import { FavoriteButton } from './FavoriteButton'
import { LocationMapModal } from './LocationPanel'
import { OnbidLocationMap } from './OnbidLocationMap'

/** 거래 목록 한 쪽에 보이는 줄 수 */
const LIST_PAGE = 6

type Deal = 'trade' | 'jeonse'
type Period = '3y' | 'all'

/** 거래 하나 — 매매면 거래가, 전세면 보증금 (만원) */
interface Deal1 {
  date: string
  area: number
  floor: number | null
  value: number
  cancelled: boolean
}

/** 면적은 소수 한 자리로 묶는다 (상세 화면과 같은 기준) */
const areaKey = (a: number) => Math.round(a * 10) / 10

/**
 * 아파트 시세 지도에서 단지를 누르면 오른쪽에 뜨는 창 — 상세 화면으로 넘어가지 않고 지도 옆에서 본다.
 * 위에서부터: 단지명·알림·관심·닫기 / 주소·복사 / 최근 평균가와 평형 단추 · 작은 지도(누르면 크게·직장 거리) /
 * 시세 그래프(최근 3년·전체 기간·매매/전세·비교, 끌어 기간 보기)와 그 아래 그 기간의 거래 목록 / 분양 당시 정보 / 이야기(3개씩, 더보기).
 * 그래프에서 한 달을 누르거나 끌어 고르면 아래 목록이 그 기간만 보인다.
 * 비교를 켜면 있는 평형이 모두(10개까지) 골라지고 평형 단추가 여러 개 고르기로 바뀌어, 고른 평형마다 다른 색 선으로 전체 기간을 그린다.
 */
export function ComplexSidePanel({
  c,
  top,
  onClose,
  snapshot,
  narrow = false,
  leaving = false,
  pos = 'half',
  onMove,
}: {
  c: ComplexSummary
  /** 창 위 끝 — 휴대폰에서는 손잡이로 펼쳤을 때의 위 끝 */
  top: number
  onClose: () => void
  snapshot: () => FavoriteSnapshot
  /**
   * 좁은 화면(휴대폰·태블릿 세로) — 처음에는 왼쪽 목록 창과 같은 아래 반에 오른쪽에서 스르륵 들어오고,
   * 손잡이를 누르거나 이름 줄을 위로 밀면 top 까지 펼쳐지고, 아래로 밀면 이름·주소만 남아 지도가 화면 가득 보인다
   */
  narrow?: boolean
  /** 닫히는 중 — 오른쪽으로 스르륵 빠진다 (다 빠지면 부르는 쪽이 치운다) */
  leaving?: boolean
  /** 좁은 화면에서 창을 어디까지 올렸는지 — 부르는 쪽이 쥔다 (펼치면 가려진 지도를 멈추고, 내리면 지도를 화면 가득 맞춘다) */
  pos?: SheetPos
  onMove?: (pos: SheetPos) => void
}) {
  useRecordView('COMPLEX', c.id)
  const loaded = useLoad(c.id, (signal) => fetchComplex(c.id, signal))
  const detail: ComplexDetail | null = loaded.loading ? null : (loaded.data ?? null)

  const [deal, setDeal] = useState<Deal>('trade')
  const [period, setPeriod] = useState<Period>('3y')
  /** 처음 열면 '최근 3년'에 '비교'가 켜진 채로 — 있는 평형을 모두 견준다 */
  const [compareOn, setCompare] = useState(true)
  /** 그래프를 매매·전세 함께(두 선·띠 + 전세가율)로 — 비교와는 하나만 */
  const [pair, setPair] = useState(false)
  /** 고른 평형들 — 비었으면 전체 */
  const [pickArea, setPickArea] = useState<number[]>([])
  /** 견줄 평형 — null 이면 기본(있는 평형 모두, 많으면 거래가 많은 10개). 매매↔전세를 바꿔도 기본은 그쪽 평형으로 */
  const [compareSel, setCompareAreas] = useState<number[] | null>(null)
  const [selection, setSelection] = useState<MonthRange | null>(null)
  const [page, setPage] = useState(0)
  const [mapOpen, setMapOpen] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  /** 손잡이나 이름 줄을 누른 자리(y) — 떼었을 때 위·아래로 민 거리를 잰다 */
  const dragFrom = useRef<number | null>(null)
  const down = narrow && pos === 'down'
  /** 누른 데서 뗀 데까지 — 밀었으면 그쪽으로 옮기고 true */
  const drop = (y: number) => {
    const dy = dragFrom.current == null ? 0 : y - dragFrom.current
    dragFrom.current = null
    if (Math.abs(dy) <= 24) return false
    onMove?.(slid(pos, dy))
    return true
  }
  const tapped = () => onMove?.(pos === 'half' ? 'up' : 'half')

  // Esc 로 닫기 — 지도 크게 보기 창이 떠 있으면 그 창이 먼저
  useEffect(() => {
    if (mapOpen || leaving) return
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [mapOpen, leaving, onClose])

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 2500)
    return () => clearTimeout(t)
  }, [toast])

  // 조건이 바뀌면 고른 기간·쪽을 처음으로 (그리는 중에 바로 맞춘다)
  const conditionKey = `${c.id}|${deal}|${period}|${compareOn}|${pair}|${pickArea.join(',')}|${compareSel?.join(',') ?? 'auto'}`
  const [prevKey, setPrevKey] = useState(conditionKey)
  if (conditionKey !== prevKey) {
    setPrevKey(conditionKey)
    setSelection(null)
    setPage(0)
  }

  /** 매매면 거래가, 전세면 월세 없는 전월세의 보증금 */
  const all: Deal1[] = useMemo(() => {
    if (!detail) return []
    if (deal === 'trade') return detail.trades.map((t) => ({ date: t.dealDate, area: t.area, floor: t.floor, value: t.price, cancelled: t.cancelled }))
    return detail.rents.filter((r) => r.monthlyRent === 0).map((r) => ({ date: r.dealDate, area: r.area, floor: r.floor, value: r.deposit, cancelled: false }))
  }, [detail, deal])

  /** 평형 단추 — 거래가 많은 순이 아니라 작은 평형부터 */
  const areas = useMemo(() => [...new Set(all.map((d) => areaKey(d.area)))].sort((a, b) => a - b), [all])
  /**
   * 평형이 하나뿐이면 '전체' 단추 없이 그 평형이 눌린 채로, 비교 탭도 감춘다 (견줄 평형이 없다).
   * 매매↔전세를 바꿔 평형이 하나가 되면 켜 둔 비교도 꺼진 것으로 본다
   */
  const singleArea = areas.length === 1
  /** 비교 기본 평형 — 있는 평형 모두. 선 색(SERIES_COLORS) 수보다 많으면 거래가 많은 평형부터 그만큼 */
  const defaultCompare = useMemo(() => {
    if (areas.length <= SERIES_COLORS.length) return areas
    const counts = new Map<number, number>()
    for (const d of all) if (!d.cancelled) counts.set(areaKey(d.area), (counts.get(areaKey(d.area)) ?? 0) + 1)
    return [...areas].sort((a, b) => (counts.get(b) ?? 0) - (counts.get(a) ?? 0)).slice(0, SERIES_COLORS.length).sort((a, b) => a - b)
  }, [all, areas])
  const compareAreas = compareSel ?? defaultCompare
  const compare = compareOn && !singleArea
  /** 고른 평형 중 지금(매매·전세) 있는 것만 — 매매↔전세를 바꾸면 없는 평형이 남을 수 있다. 다 고른 것은 전체와 같다 */
  const chosen = useMemo(() => {
    const xs = pickArea.filter((a) => areas.includes(a))
    return xs.length === areas.length ? [] : xs
  }, [pickArea, areas])
  /** 구조도·관리비·분양 칸의 평형 — 비교가 아니고 하나만 골랐으면 그 평형, 아니면 거래가 가장 많은 평형 */
  const planArea = useMemo(() => {
    if (!compare && chosen.length === 1) return chosen[0]
    const counts = new Map<number, number>()
    for (const d of all) if (!d.cancelled) counts.set(areaKey(d.area), (counts.get(areaKey(d.area)) ?? 0) + 1)
    return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null
  }, [all, compare, chosen])

  /** 지금 보는 평형들 — 비교면 고른 평형들, 아니면 고른 평형들(비었으면 전체) */
  const pickedAreas = compare ? compareAreas : chosen.length ? chosen : null
  const inAreas = (d: Deal1) => pickedAreas == null || pickedAreas.includes(areaKey(d.area))

  const since = useMemo(() => (period === '3y' ? monthsAgo(36) : '0000-00-00'), [period])
  const inPeriod = (d: Deal1) => d.date >= since

  const series: PriceSeries[] = useMemo(() => {
    const live = all.filter((d) => !d.cancelled && d.date >= since)
    if (compare) {
      return compareAreas.map((a, i) => ({
        key: `a${i}`,
        label: `${a}㎡`,
        color: SERIES_COLORS[i % SERIES_COLORS.length],
        points: monthlyMedian(live.filter((d) => areaKey(d.area) === a)),
      }))
    }
    // 여러 평형을 고르면 그 평형들을 합친 달마다 중앙값 한 선
    const rows = chosen.length === 0 ? live : live.filter((d) => chosen.includes(areaKey(d.area)))
    const label = chosen.length === 0 ? '전체' : chosen.length === 1 ? `${chosen[0]}㎡` : `${chosen.length}개 평형`
    return [{ key: 'a0', label, color: SERIES_COLORS[0], points: monthlyMedian(rows) }]
  }, [all, since, compare, compareAreas, chosen])

  /** 그래프의 회색 점 — 보는 평형·기간의 거래 하나하나 (해제 거래 빼고) */
  const dots: TradeDot[] = useMemo(
    () => all.filter((d) => !d.cancelled && d.date >= since && inAreas(d)).map((d) => ({ month: d.date.slice(0, 7), value: d.value })),
    // inAreas 는 아래 값들로만 바뀐다
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [all, since, compare, compareAreas, chosen],
  )

  /** 매매/전세 그래프 — 보는 평형·기간의 매매·전세(월세 없는 전월세)를 달마다 */
  const pairRows: DealPairRow[] = useMemo(() => {
    if (!detail) return []
    const inArea = (a: number) => chosen.length === 0 || singleArea || chosen.includes(areaKey(a))
    const trades = detail.trades.filter((t) => !t.cancelled && t.dealDate >= since && inArea(t.area)).map((t) => ({ month: t.dealDate.slice(0, 7), value: t.price }))
    const jeonses = detail.rentStatus.available
      ? detail.rents.filter((r) => r.monthlyRent === 0 && r.dealDate >= since && inArea(r.area)).map((r) => ({ month: r.dealDate.slice(0, 7), value: r.deposit }))
      : []
    const t = monthlyStats(trades)
    const j = monthlyStats(jeonses)
    return [...new Set([...t.keys(), ...j.keys()])].sort().map((month) => {
      const a = t.get(month)
      const b = j.get(month)
      return {
        month,
        trade: a?.median ?? null,
        tradeBand: a ? [a.min, a.max] : null,
        jeonse: b?.median ?? null,
        jeonseBand: b ? [b.min, b.max] : null,
        ratio: a && b ? Math.round((b.median / a.median) * 1000) / 10 : null,
      }
    })
  }, [detail, since, chosen, singleArea])

  // 오른쪽 목록 — 보는 평형 · 기간 · (그래프에서 고른 달) 의 거래, 최근 것부터
  const listed = useMemo(() => {
    return all
      .filter((d) => inAreas(d) && inPeriod(d))
      .filter((d) => !selection || (d.date.slice(0, 7) >= selection.from && d.date.slice(0, 7) <= selection.to))
      .sort((a, b) => b.date.localeCompare(a.date))
    // inAreas·inPeriod 는 아래 값들로만 바뀐다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [all, selection, since, compare, compareAreas, chosen])
  const pages = Math.max(1, Math.ceil(listed.length / LIST_PAGE))
  const pageNow = Math.min(page, pages - 1)
  const shownRows = listed.slice(pageNow * LIST_PAGE, (pageNow + 1) * LIST_PAGE)
  const listSpan = listed.length > 0 ? `${dotMonth(listed[listed.length - 1].date)}~${dotMonth(listed[0].date)}` : null

  // 최근 평균가 — 보는 평형의 최근 6개월 (해제 거래 빼고), 그 앞 6개월 평균과 견준 오름·내림
  const recent = useMemo(() => {
    const live = all.filter((d) => !d.cancelled && inAreas(d))
    const now = live.filter((d) => d.date >= monthsAgo(6))
    const before = live.filter((d) => d.date >= monthsAgo(12) && d.date < monthsAgo(6))
    const avg = (xs: Deal1[]) => (xs.length ? Math.round(xs.reduce((s, d) => s + d.value, 0) / xs.length) : null)
    const a = avg(now)
    const b = avg(before)
    const last = live.length ? live.reduce((m, d) => (d.date > m.date ? d : m)) : null
    return { avg: a, count: now.length, pct: a != null && b ? Math.round(((a - b) / b) * 1000) / 10 : null, last }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [all, compare, compareAreas, chosen])

  const address = [c.sggName, c.umdNm, c.jibun].filter(Boolean).join(' ')
  const copyAddress = async () => {
    try {
      await navigator.clipboard.writeText(address)
      setToast('주소를 복사했어요')
    } catch {
      setToast('주소를 복사하지 못했어요')
    }
  }

  const togglePair = () => {
    if (!pair) setCompare(false)
    setPair(!pair)
  }
  const toggleCompare = () => {
    if (!compare) {
      setPair(false)
      // 켜면 있는 평형을 모두 고른다 (defaultCompare). 손으로 켜면 기간은 전체로 (처음 열 때는 최근 3년)
      setCompareAreas(null)
      setPeriod('all')
    }
    setCompare(!compare)
  }
  const toggleCompareArea = (a: number) =>
    // 선 색 수(10개)까지 — 다 찼으면 더 고르지 않는다 (예전에는 고르면 끝의 평형이 말없이 빠졌다)
    setCompareAreas((sel) => {
      const xs = sel ?? defaultCompare
      return xs.includes(a) ? xs.filter((x) => x !== a) : xs.length >= SERIES_COLORS.length ? xs : [...xs, a].sort((p, q) => p - q)
    })

  const valueName = deal === 'trade' ? '매매' : '전세'

  return (
    <aside
      aria-label={`${c.aptNm} 시세`}
      inert={leaving}
      // 좁은 화면은 아래 반(위 50%)에서 시작 — 가로로 눕힌 휴대폰처럼 낮은 화면에서도 240px 은 보이게.
      // 아래 끝은 넓은 화면처럼 12px — 지도 축척·정보(i) 단추까지 덮는다 (그동안 부르는 쪽이 숨긴다)
      style={{ top: !narrow || pos === 'up' ? top : down ? `calc(100% - 12px - ${NARROW_PEEK_REM}rem)` : `max(${top}px, min(50%, calc(100% - ${12 + NARROW_MIN_H}px)))` }}
      className={[
        'absolute right-3 left-3 z-[60] flex flex-col overflow-hidden rounded-2xl border border-white/50 bg-white/45 shadow-2xl backdrop-blur-md transition-[translate,opacity,top] duration-500 ease-out dark:border-neutral-700/50 dark:bg-neutral-900/45',
        // 좁은 화면(휴대폰·태블릿 세로)은 가로를 다 쓰는 아래 반, 넓으면 오른쪽 옆 창
        narrow ? 'bottom-3 sm:left-4 starting:translate-x-[110%]' : 'bottom-3 sm:left-auto sm:w-[min(var(--side-w),calc(100vw-var(--list-w)-7rem))] starting:translate-x-6 starting:opacity-0',
        leaving ? (narrow ? 'pointer-events-none translate-x-[110%]' : 'pointer-events-none translate-x-6 opacity-0') : '',
      ].join(' ')}
    >
      {/* 좁은 화면 손잡이 — 누르면 펼치고 접는다. 위·아래로 밀면(키보드는 ↑·↓) 한 단계씩: 펼침 ↔ 반 ↔ 이름·주소만 */}
      {narrow && (
        <button
          type="button"
          aria-expanded={!down}
          aria-label={pos === 'up' ? '단지 창 접기' : down ? '단지 창 올리기' : '단지 창 펼치기'}
          onPointerDown={(e) => {
            dragFrom.current = e.clientY
            e.currentTarget.setPointerCapture(e.pointerId)
          }}
          onPointerUp={(e) => {
            if (!drop(e.clientY)) tapped()
          }}
          onPointerCancel={() => (dragFrom.current = null)}
          // 키보드(Enter·Space)는 click 만 온다 — 포인터로 누른 것은 pointerup 이 맡았다
          onClick={(e) => e.detail === 0 && tapped()}
          onKeyDown={(e) => {
            if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
            e.preventDefault()
            onMove?.(slid(pos, e.key === 'ArrowUp' ? -1 : 1))
          }}
          className="flex h-5 w-full shrink-0 cursor-grab touch-none items-center justify-center active:cursor-grabbing"
        >
          <span className="h-1 w-10 rounded-full bg-neutral-400/70 dark:bg-neutral-500/70" />
        </button>
      )}
      {/* 1·2. 단지명 · 알림 · 관심 · 닫기 / 주소 — 아래를 끌어 내려도 늘 위에 (스크롤 영역 밖) */}
      {/* 좁은 화면은 여기를 밀어도 창이 오르내린다 — 손잡이가 얇아서. 안의 단추를 누르는 것은 그대로 */}
      <header
        className={`shrink-0 border-b px-4 pb-2 ${narrow ? 'touch-none pt-0 select-none' : 'pt-3'} ${down ? 'border-transparent' : 'border-neutral-500/20'}`}
        {...(narrow && {
          onPointerDown: (e: React.PointerEvent) => {
            dragFrom.current = e.clientY
            if (!(e.target as Element).closest('button')) e.currentTarget.setPointerCapture(e.pointerId)
          },
          onPointerMove: (e: React.PointerEvent) => {
            // 단추에서 밀기 시작했으면 민 것이 분명해진 뒤에 붙잡는다 — 그냥 누른 것은 단추가 받게
            if (dragFrom.current != null && Math.abs(e.clientY - dragFrom.current) > 8) e.currentTarget.setPointerCapture(e.pointerId)
          },
          onPointerUp: (e: React.PointerEvent) => {
            if (!drop(e.clientY) && down && !(e.target as Element).closest('button')) onMove?.('half')
          },
          onPointerCancel: () => (dragFrom.current = null),
        })}
      >
        <div className="flex items-start gap-2">
          <div className="flex min-w-0 flex-1 items-center gap-2.5 pt-0.5">
            <h2 className="min-w-0 truncate text-lg font-bold">{c.aptNm}</h2>
            <DealSwitch deal={deal} onChange={setDeal} />
          </div>
          <button type="button" onClick={() => setToast('이 단지의 신규 실거래가·댓글 알림은 준비 중이에요')} aria-label="신규 실거래가·댓글 알림 받기" title="신규 실거래가·댓글 알림 받기" className={iconBtn}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
              <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
            </svg>
          </button>
          <FavoriteButton type="COMPLEX" id={c.id} snapshot={snapshot} small />
          <button type="button" onClick={onClose} aria-label="닫기 — 지도를 읍면동으로" title="닫기" className={iconBtn}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
        </div>

        {/* 2. 주소 · 복사 */}
        <p className="mt-0.5 flex items-center gap-1.5 text-sm text-neutral-600 dark:text-neutral-300">
          <span className="truncate">
            {address}
            {c.buildYear ? <span className="text-neutral-400"> · {c.buildYear}년</span> : null}
          </span>
          <button type="button" onClick={copyAddress} aria-label="주소 복사" title="주소 복사" className="shrink-0 cursor-pointer rounded-md p-1 text-neutral-400 hover:bg-neutral-500/10 hover:text-neutral-700 dark:hover:text-neutral-100">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <rect x="9" y="9" width="12" height="12" rx="2" />
              <path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1" />
            </svg>
          </button>
        </p>
      </header>

      <div inert={down} className="min-h-0 flex-1 overflow-y-auto px-4 pt-2 pb-4">
        {/* 3. 최근 평균가 · 평형 단추 | 작은 지도 */}
        <div className="flex gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              최근 {valueName} 평균가 <span className="text-neutral-400">(6개월{recent.count ? ` · ${recent.count}건` : ''})</span>
            </p>
            <p className="mt-0.5 flex flex-wrap items-baseline gap-x-2">
              {/* 휴대폰은 한 줄에 들어가게 조금 작게 (예전에는 '28억 / 8,861만 / 원' 세 줄로 꺾였다) */}
              <span className="text-xl font-bold whitespace-nowrap text-orange-600 sm:text-2xl dark:text-orange-400">
                {!detail ? '…' : recent.avg != null ? formatManwon(recent.avg) : '거래 없음'}
              </span>
              {recent.pct != null && (
                // 등락률과 ? 를 한 덩어리로 — ? 는 등락률 글자 높이 가운데에 (큰 가격 글자 가운데가 아니라)
                <span className="inline-flex items-center gap-1">
                  <span className={`text-sm font-semibold ${recent.pct > 0 ? 'text-rose-500' : recent.pct < 0 ? 'text-blue-500' : 'text-neutral-400'}`}>
                    {recent.pct > 0 ? '+' : ''}
                    {recent.pct}%
                  </span>
                  {/* ? — 마우스를 올리거나 키보드로 오면 등락률 설명. 휴대폰은 ? 가 창 왼쪽 끝으로 꺾여 와 가운데 맞춤이면 창 밖으로 잘리므로 ? 왼쪽 끝에 맞춘다 */}
                  <span
                    tabIndex={0}
                    aria-label={`최근 6개월간 ${valueName}가 등락률 — 직전 6개월 평균 대비`}
                    className="group/pct relative inline-flex size-3.5 cursor-help items-center justify-center rounded-full border border-neutral-400/70 text-[9px] leading-none font-semibold text-neutral-400 outline-none focus-visible:ring-2 focus-visible:ring-orange-500/60 dark:border-neutral-500 dark:text-neutral-400"
                  >
                    ?
                    <span
                      role="tooltip"
                      className="pointer-events-none absolute top-full left-0 z-20 mt-1.5 w-max max-w-60 rounded-md sm:left-1/2 sm:-translate-x-1/2 bg-neutral-900/95 px-2 py-1.5 text-left text-[11px] leading-4 font-normal text-white opacity-0 shadow-lg transition-opacity group-hover/pct:opacity-100 group-focus-visible/pct:opacity-100 dark:bg-neutral-100/95 dark:text-neutral-900"
                    >
                      최근 6개월간 {valueName}가 등락률
                      <br />
                      <span className="opacity-75">최근 6개월 평균 {valueName}가를 그 앞 6개월(7~12개월 전) 평균과 견준 비율</span>
                    </span>
                  </span>
                </span>
              )}
            </p>
            {detail && recent.avg == null && recent.last && (
              <p className="text-xs text-neutral-500">
                마지막 거래 {dotDate(recent.last.date)} {eok(recent.last.value)}
              </p>
            )}
            {/* 평형 — 체크해 여러 개를 고르는 드롭다운. 비교면 고른 평형마다 선 하나(선 색 점), 아니면 고른 평형들을 합쳐 본다 */}
            <div className="mt-2">
              {compare ? (
                <AreaSelect
                  areas={areas}
                  picked={compareAreas}
                  colorOf={(a) => SERIES_COLORS[compareAreas.indexOf(a) % SERIES_COLORS.length]}
                  onToggle={toggleCompareArea}
                  summary={compareAreas.length ? `${compareAreas.length}개 평형 비교` : '비교할 평형을 고르세요'}
                  note={areas.length > SERIES_COLORS.length ? `한 번에 ${SERIES_COLORS.length}개까지 견줘요` : undefined}
                />
              ) : (
                <AreaSelect
                  areas={areas}
                  picked={singleArea ? areas : chosen}
                  disabled={singleArea}
                  onAll={() => setPickArea([])}
                  onToggle={(a) => setPickArea(chosen.includes(a) ? chosen.filter((x) => x !== a) : [...chosen, a].sort((p, q) => p - q))}
                  summary={
                    singleArea ? formatArea(areas[0], 1) : chosen.length === 0 ? '전체 평형' : chosen.length === 1 ? formatArea(chosen[0], 1) : `${formatArea(chosen[0], 1)} 외 ${chosen.length - 1}개`
                  }
                />
              )}
            </div>
          </div>
          {/* 작은 지도 — 누르면 크게 보기 (직장까지 거리 계산하기) */}
          {c.lat != null && c.lng != null && (
            <button type="button" onClick={() => setMapOpen(true)} aria-label="지도 크게 보기 · 직장까지 거리" title="지도 크게 보기 · 직장까지 거리 계산" className="relative h-24 w-24 shrink-0 cursor-pointer overflow-hidden rounded-xl border sm:h-28 sm:w-32 border-neutral-300 dark:border-neutral-700">
              <span className="pointer-events-none absolute inset-0">
                {/* 작은 지도에는 정보(i) 단추를 숨긴다 — 출처는 크게 보기 창과 뒤의 큰 지도에 있다 */}
                <span className="absolute inset-0 [&_.maplibregl-ctrl-attrib]:hidden!">
                  <OnbidLocationMap lat={c.lat} lng={c.lng} approx={c.approximateLocation} bare />
                </span>
              </span>
              <span className="absolute inset-x-0 bottom-0 bg-black/55 px-1 py-0.5 text-center text-[10px] font-medium text-white">지도 · 직장 거리</span>
            </button>
          )}
        </div>

        <hr className="my-3 border-neutral-500/20" />

        {/* 4. 시세 그래프 | 그 기간의 거래 목록 */}
        <section aria-label="시세" className={`rounded-xl border border-neutral-300/70 dark:border-neutral-700/70 ${BOX_BG}`}>
          <div>
            <div className="min-w-0 border-b border-neutral-300/70 p-2.5 dark:border-neutral-700/70">
              {/* 그래프 탭 — 칸을 꽉 채워 나눈다 (기간 둘 + 보기 둘). 고른 탭은 아래 굵은 줄 */}
              <div className="-mx-2.5 -mt-2.5 mb-1 grid auto-cols-fr grid-flow-col border-b border-neutral-300/70 text-sm dark:border-neutral-700/70">
                <button type="button" onClick={() => setPeriod('3y')} className={tab(period === '3y')}>
                  최근 3년
                </button>
                <button type="button" onClick={() => setPeriod('all')} className={tab(period === 'all')}>
                  전체 기간
                </button>
                <button type="button" onClick={togglePair} className={tab(pair)} aria-pressed={pair} title="매매·전세를 한 그래프에 — 아래는 전세가율">
                  매매/전세
                </button>
                {!singleArea && (
                  <button type="button" onClick={toggleCompare} className={tab(compare)} aria-pressed={compare} title="같은 단지 평형끼리 비교">
                    비교
                  </button>
                )}
              </div>
              <div className="mt-1">
                {loaded.error != null ? (
                  <ApiProblem error={loaded.error} />
                ) : !detail ? (
                  <p className="flex h-56 items-center justify-center text-xs text-neutral-400">실거래를 불러오는 중…</p>
                ) : pair ? (
                  <>
                    <DealPairChart rows={pairRows} />
                    {!detail.rentStatus.available && <p className="mt-1 text-[10px] text-neutral-500">{detail.rentStatus.message ?? '전월세 자료를 받지 못해 매매만 그렸어요'}</p>}
                  </>
                ) : deal === 'jeonse' && !detail.rentStatus.available ? (
                  <p className="flex h-56 items-center justify-center px-4 text-center text-xs text-neutral-500">{detail.rentStatus.message ?? '전월세 자료를 받지 못했어요'}</p>
                ) : compare && compareAreas.length === 0 ? (
                  <p className="flex h-56 items-center justify-center text-xs text-neutral-400">위에서 비교할 평형을 골라 주세요</p>
                ) : (
                  <ComplexPriceChart series={series} dots={dots} selection={selection} onSelect={setSelection} valueLabel={valueName === '매매' ? '중앙값' : '전세 중앙값'} />
                )}
              </div>
              <p className="mt-1 text-[10px] text-neutral-400">
                {pair ? '굵은 선은 달마다 중앙값, 옅은 띠는 그달 최저~최고 · 전세가율은 전세 중앙값 ÷ 매매 중앙값' : '한 달을 누르거나 끌어서 기간을 고르면 아래 목록이 그 기간만 보여요'}
              </p>
            </div>

            <div className="flex min-w-0 flex-col p-2.5">
              <div className="flex items-baseline justify-between gap-2">
                <p className="text-sm font-semibold">
                  총 <span className="text-orange-600 dark:text-orange-400">{listed.length.toLocaleString()}</span>건
                </p>
                <p className="truncate text-xs text-neutral-500 dark:text-neutral-400">{listSpan ?? ''}</p>
              </div>
              {selection && (
                <button type="button" onClick={() => setSelection(null)} className="mt-1 w-fit cursor-pointer rounded-md bg-orange-500/10 px-1.5 py-0.5 text-[11px] font-medium text-orange-700 hover:bg-orange-500/20 dark:text-orange-300">
                  {selection.from === selection.to ? dotMonth(selection.from) : `${dotMonth(selection.from)}~${dotMonth(selection.to)}`} 만 보는 중 · 풀기 ✕
                </button>
              )}
              <table className="mt-1.5 w-full text-xs">
                <thead className="text-left text-[11px] text-neutral-400">
                  <tr>
                    <th className="py-1 font-normal">계약일</th>
                    <th className="font-normal">전용</th>
                    <th className="font-normal">층</th>
                    <th className="text-right font-normal">{deal === 'trade' ? '거래가' : '보증금'}</th>
                  </tr>
                </thead>
                <tbody>
                  {shownRows.map((d, i) => (
                    <tr key={`${d.date}-${i}`} className={`border-t border-neutral-500/15 ${d.cancelled ? 'text-neutral-400 line-through' : ''}`}>
                      <td className="py-1.5 whitespace-nowrap">{dotDate(d.date)}</td>
                      <td className="whitespace-nowrap text-neutral-600 dark:text-neutral-300">{formatArea(d.area, 1)}</td>
                      <td className="whitespace-nowrap text-neutral-500 dark:text-neutral-400">{d.floor != null ? `${d.floor}층` : '—'}</td>
                      <td className="text-right whitespace-nowrap">
                        <span className="font-semibold">{eok(d.value)}</span>
                        {d.cancelled && <span className="ml-1 text-[10px] text-neutral-400">해제</span>}
                      </td>
                    </tr>
                  ))}
                  {detail && shownRows.length === 0 && (
                    <tr>
                      <td colSpan={4} className="py-6 text-center text-neutral-400">
                        이 조건의 거래가 없어요
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
              {pages > 1 && (
                <div className="mt-auto flex items-center justify-center gap-1 pt-2">
                  <button type="button" className={pagerBtn} disabled={pageNow === 0} onClick={() => setPage(pageNow - 1)} aria-label="앞 쪽">
                    ‹
                  </button>
                  <span className="min-w-14 text-center text-xs text-neutral-500">
                    {pageNow + 1} / {pages}
                  </span>
                  <button type="button" className={pagerBtn} disabled={pageNow >= pages - 1} onClick={() => setPage(pageNow + 1)} aria-label="다음 쪽">
                    ›
                  </button>
                </div>
              )}
            </div>
          </div>
        </section>
        {detail && <p className="mt-1 text-[10px] text-neutral-400">{detail.sourceNote}</p>}

        {/* 4-1. 단지 정보 — 구조도 자리 | 세대수·사용승인·동수·최고층·용적률·건폐율 · 관리비 · 주차공간 */}
        <ComplexInfoBox complexId={c.id} area={planArea} className={`mt-3 ${BOX_BG}`} />

        {/* 5. 분양 당시 정보 · 경쟁률 | 이야기 */}
        <div className="mt-3 space-y-3">
          <ComplexPresaleBox complexId={c.id} area={planArea} className={BOX_BG} />
          <div className={`min-w-0 rounded-xl ${BOX_BG}`}>
            <CommunityPanel type="COMPLEX" targetId={c.id} step={3} />
          </div>
        </div>
      </div>

      {toast && (
        <p role="status" className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-neutral-900/85 px-3 py-1.5 text-xs whitespace-nowrap text-white shadow dark:bg-neutral-100/90 dark:text-neutral-900">
          {toast}
        </p>
      )}

      {mapOpen && c.lat != null && c.lng != null && (
        <LocationMapModal name={c.aptNm} address={address} lat={c.lat} lng={c.lng} approx={c.approximateLocation} hogangQuery={`${c.umdNm} ${c.aptNm}`} onClose={() => setMapOpen(false)} />
      )}
    </aside>
  )
}

/** 좁은 화면에서 반만 열었을 때 단지 창의 가장 낮은 높이 */
export const NARROW_MIN_H = 240
/** 좁은 화면에서 끝까지 내렸을 때 남는 높이 (rem) — 손잡이와 단지명·주소 줄까지 */
export const NARROW_PEEK_REM = 5.5

/** 좁은 화면 단지 창의 자리 — 이름·주소만 / 아래 반 / 위까지 */
export type SheetPos = 'down' | 'half' | 'up'
const SHEET: SheetPos[] = ['down', 'half', 'up']
/** dy(px, 아래가 +)만큼 밀었을 때의 자리 — 한 단계씩, 화면을 거의 다 밀면 두 단계 */
function slid(pos: SheetPos, dy: number): SheetPos {
  const steps = Math.abs(dy) > window.innerHeight * 0.6 ? 2 : 1
  const i = SHEET.indexOf(pos) - Math.sign(dy) * steps
  return SHEET[Math.max(0, Math.min(SHEET.length - 1, i))]
}

/**
 * 창은 왼쪽 목록 창처럼 45% 로 비치고, 시세·분양·이야기 상자는 따로 깔아 예전처럼 또렷하게 —
 * 45% 위에 80% 를 얹으면 1 - 0.55 × 0.2 ≈ 89%, 창 하나가 90% 였던 때와 거의 같다
 */
const BOX_BG = 'bg-white/80 dark:bg-neutral-900/80'

/** 알림·닫기 — 관심(FavoriteButton small)과 같은 크기·테두리·색 */
const iconBtn =
  'flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-neutral-200 text-neutral-400 transition-colors hover:border-neutral-400 hover:text-neutral-600 dark:border-neutral-700 dark:hover:border-neutral-500 dark:hover:text-neutral-200'
const pagerBtn = 'flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-sm hover:bg-neutral-500/15 disabled:cursor-default disabled:opacity-30'

/**
 * 평형 고르기 — 셀렉트 상자처럼 생긴 단추를 누르면 체크 상자 목록이 아래로 펼쳐지고, 여러 개를 체크한다.
 * onAll 을 주면 맨 위에 '전체' (체크하면 고른 것을 모두 풀어 전체로). 바깥을 누르거나 Esc 면 접힌다 (Esc 가 단지 창까지 닫지 않게)
 */
function AreaSelect({
  areas,
  picked,
  onToggle,
  onAll,
  colorOf,
  summary,
  note,
  disabled,
}: {
  areas: number[]
  picked: number[]
  onToggle: (area: number) => void
  onAll?: () => void
  colorOf?: (area: number) => string
  summary: string
  note?: string
  disabled?: boolean
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const down = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    // 단지 창의 Esc(창 닫기)보다 먼저 받아 목록만 접는다
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      setOpen(false)
    }
    window.addEventListener('mousedown', down)
    window.addEventListener('keydown', key, true)
    return () => {
      window.removeEventListener('mousedown', down)
      window.removeEventListener('keydown', key, true)
    }
  }, [open])

  const box = 'size-4 shrink-0 cursor-pointer accent-orange-500'
  const row = 'flex cursor-pointer items-center gap-2 px-3 py-1.5 text-sm hover:bg-neutral-500/10'
  return (
    <div ref={ref} className="relative inline-block w-72 max-w-full">
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`평형: ${summary}`}
        className={[
          'flex h-9 w-full items-center gap-2 rounded-lg border bg-white px-3 text-left text-sm transition-colors dark:bg-neutral-900',
          open ? 'border-orange-500 ring-2 ring-orange-500/20' : 'border-neutral-300 dark:border-neutral-600',
          disabled ? 'cursor-default text-neutral-500' : 'cursor-pointer hover:border-neutral-400',
        ].join(' ')}
      >
        <span className="shrink-0 text-xs text-neutral-400">평형</span>
        <span className="min-w-0 flex-1 truncate font-medium">{summary}</span>
        {!disabled && (
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden className={`shrink-0 text-neutral-400 transition-transform ${open ? 'rotate-180' : ''}`}>
            <path d="m6 9 6 6 6-6" />
          </svg>
        )}
      </button>
      {open && (
        <div
          role="listbox"
          aria-multiselectable="true"
          aria-label="평형 고르기"
          className="absolute top-full left-0 z-30 mt-1 max-h-72 w-full overflow-y-auto rounded-lg border border-neutral-200 bg-white py-1 shadow-xl dark:border-neutral-700 dark:bg-neutral-900"
        >
          {onAll && (
            <label className={`${row} border-b border-neutral-500/15 font-medium`}>
              <input type="checkbox" className={box} checked={picked.length === 0} onChange={onAll} />
              전체
            </label>
          )}
          {areas.map((a) => {
            const on = picked.includes(a)
            return (
              <label key={a} className={`${row} ${on ? 'font-semibold text-orange-700 dark:text-orange-300' : 'text-neutral-700 dark:text-neutral-200'}`}>
                <input type="checkbox" className={box} checked={on} onChange={() => onToggle(a)} />
                {colorOf && on && <span className="inline-block h-2 w-2 shrink-0 rounded-full" style={{ background: colorOf(a) }} />}
                {formatArea(a, 1)}
              </label>
            )
          })}
          {note && <p className="border-t border-neutral-500/15 px-3 pt-1.5 pb-1 text-[11px] text-neutral-400">{note}</p>}
        </div>
      )}
    </div>
  )
}

/**
 * 매매·전세 바꾸기 — 동그란 밀기 단추. 누른 쪽에 주황 동그라미가 미끄러져 간다.
 * 평균가·평형·그래프(매매/전세 함께가 아닐 때)·거래 목록이 고른 쪽으로 바뀐다
 */
function DealSwitch({ deal, onChange }: { deal: Deal; onChange: (deal: Deal) => void }) {
  return (
    <div role="radiogroup" aria-label="매매·전세" className="relative grid h-7 shrink-0 grid-cols-2 rounded-full bg-neutral-500/15 p-0.5 text-xs">
      <span
        aria-hidden
        className={`absolute top-0.5 bottom-0.5 left-0.5 w-[calc(50%-2px)] rounded-full bg-orange-500 shadow-sm transition-transform duration-200 ease-out ${deal === 'jeonse' ? 'translate-x-full' : ''}`}
      />
      {(['trade', 'jeonse'] as const).map((d) => (
        <button
          key={d}
          type="button"
          role="radio"
          aria-checked={deal === d}
          onClick={() => onChange(d)}
          className={`relative z-10 cursor-pointer rounded-full px-3 font-semibold transition-colors ${deal === d ? 'text-white' : 'text-neutral-500 hover:text-neutral-800 dark:text-neutral-400 dark:hover:text-neutral-100'}`}
        >
          {d === 'trade' ? '매매' : '전세'}
        </button>
      ))}
    </div>
  )
}

/** 그래프 탭 — 칸을 나눠 가득, 고른 탭은 아래 굵은 줄 */
function tab(on: boolean) {
  return [
    '-mb-px cursor-pointer border-b-2 py-2.5 text-center whitespace-nowrap transition-colors',
    on ? 'border-neutral-900 font-semibold text-neutral-900 dark:border-neutral-50 dark:text-neutral-50' : 'border-transparent text-neutral-500 hover:text-neutral-800 dark:text-neutral-400 dark:hover:text-neutral-100',
  ].join(' ')
}

/** 달마다 중앙값·최저·최고 (만원) */
function monthlyStats(rows: { month: string; value: number }[]): Map<string, { median: number; min: number; max: number }> {
  const byMonth = new Map<string, number[]>()
  for (const d of rows) byMonth.set(d.month, [...(byMonth.get(d.month) ?? []), d.value])
  const out = new Map<string, { median: number; min: number; max: number }>()
  for (const [month, values] of byMonth) {
    const s = [...values].sort((a, b) => a - b)
    const mid = Math.floor(s.length / 2)
    out.set(month, { median: s.length % 2 ? s[mid] : Math.round((s[mid - 1] + s[mid]) / 2), min: s[0], max: s[s.length - 1] })
  }
  return out
}

/** 월마다 중앙값 (만원) */
function monthlyMedian(rows: Deal1[]): PriceSeries['points'] {
  const byMonth = new Map<string, number[]>()
  for (const d of rows) {
    const m = d.date.slice(0, 7)
    byMonth.set(m, [...(byMonth.get(m) ?? []), d.value])
  }
  return [...byMonth.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, values]) => {
      const s = [...values].sort((a, b) => a - b)
      const mid = Math.floor(s.length / 2)
      return { month, value: s.length % 2 ? s[mid] : Math.round((s[mid - 1] + s[mid]) / 2), count: s.length }
    })
}

/** 오늘(한국 시간)에서 n 개월 전 날짜 yyyy-MM-dd */
function monthsAgo(n: number): string {
  const d = new Date(Date.now() + 9 * 3600_000)
  d.setUTCMonth(d.getUTCMonth() - n)
  return d.toISOString().slice(0, 10)
}

/** yyyy-MM-dd → yy.MM.dd */
function dotDate(date: string): string {
  return date.slice(2).replaceAll('-', '.')
}

/** yyyy-MM(-dd) → yyyy.MM */
function dotMonth(date: string): string {
  return date.slice(0, 7).replace('-', '.')
}
