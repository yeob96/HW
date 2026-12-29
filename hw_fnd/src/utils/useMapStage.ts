import type { PaddingOptions } from 'maplibre-gl'
import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { ComplexMapControls } from '../components/ComplexMap'
import { ORBIT_CONTROLS_H } from '../components/OrbitControls'
import { listPanelW, sidePanelW, uiScale } from './layoutSize'
import { NARROW_MIN_H, type SheetPos, narrowPeekRem } from './sidePanel'

/** 접은 검색 카드의 손잡이 높이 (px) — 위 메뉴 줄 바로 아래에 이만큼 남는다 */
export const FOLD_HANDLE_H = 26
/** 물건 창·접힌 목록 창의 위 끝 (px) — 오른쪽 위 지도 설정 단추를 덮을 만큼 올린다 */
const FOLDED_TOP = 12
/** 좁은 화면에서 창을 위까지 펼치면 손잡이 바로 아래로 (겹치지 않게) */
const FOLDED_TOP_UNDER_HANDLE = FOLD_HANDLE_H + 6
/** 휴대폰에서 지역을 고른 뒤 — 검색 칸은 접고 보는 방법 한 줄만 남긴 카드의 아래 끝 (px) */
const COMPACT_BOTTOM = 70
/** 지도 설정에서 내려오는 단추 하나의 높이와 틈 (px) */
const TOOL_H = 47

/** 지도는 늘 같은 자리에서 연다 (전국) — 옮기기는 지도 조작(ComplexMapControls)이 맡는다 */
export const KOREA_CENTER = { lat: 36.0, lng: 127.8 }
/** 동 칸으로 들어갈 때 화면에 담을 가장 작은 범위(도, 약 800m) — 아주 작은 칸도 동네가 보이게 */
export const AREA_MIN_DEG = 0.008

export const isWide = () => window.matchMedia('(min-width: 640px)').matches
/** 이보다 낮은 넓은 화면(가로로 눕힌 휴대폰)에서는 목록을 열면 검색창을 접는다 — 펼쳐 두면 목록이 한 줄도 안 보인다. index.css 의 tight 와 같은 값 */
const SHORT_H = 540
export const isShort = () => isWide() && window.innerHeight < SHORT_H
/**
 * 이보다 좁으면 물건 창을 오른쪽 옆 창 대신 휴대폰처럼 아래 반에 (목록 창은 왼쪽으로 비켜 준다) —
 * 옆 창으로 두면 왼쪽 목록 창(384px)·가운데 지도(112px)를 빼고 480px 도 안 남아 이름·탭·표가 찌그러진다 (태블릿 세로 768px → 272px)
 */
const COMPACT_W = 976
export const isCompact = () => window.innerWidth < COMPACT_W
/** 손가락으로 쓰는 화면 — 태블릿·폴더블처럼 넓어도 */
export const isTouch = () => window.matchMedia('(pointer: coarse)').matches

/** 위 메뉴와 진행 순서 줄을 뺀 지도 높이 (px) */
const pageH = (viewH: number) => viewH - (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--header-h')) || 57)

/** 좁은 화면에서 물건 창의 위 끝 (px, 지도 높이 h 에서) — SidePanelFrame 과 같은 셈 (반이면 낮은 화면에서도 NARROW_MIN_H 는 보이게) */
const sheetTop = (h: number, pos: 'half' | 'down', paged: boolean, swipe: boolean) => (pos === 'down' ? h - 12 - narrowPeekRem(paged, swipe) * 16 * uiScale() : Math.min(h * 0.5, h - 12 - NARROW_MIN_H))

/**
 * 지도가 화면을 가득 채우는 화면의 자리 셈 — 시세·매물·청약·임대·공경매가 같이 쓴다.
 * 시선은 왼쪽 위에서 시작해 아래로, 그다음 오른쪽으로 간다 — 왼쪽 기둥에 검색 카드와 그 아래 목록, 가운데 지도, 오른쪽에 고른 물건 창.
 * 휴대폰은 위에 검색 카드(지역을 고르면 한 줄로 접힌다), 아래 반에 목록이나 물건 창.
 * 창이 서로 겹치지 않게 자리를 정하고, 지도에는 창에 가리지 않는 곳의 가운데에 물건을 두게 한다.
 */
export function useMapStage({
  controls,
  pickedId,
  placeKey,
  listOpen,
  bare,
  paged,
  swipe = false,
  tools = 2,
}: {
  controls: RefObject<ComplexMapControls | null>
  /** 창에 띄운 물건 — 닫히는 중이면 null */
  pickedId: string | null
  /** 보는 곳(목록 종류·동) — 바뀌면 손잡이로 고른 뜻을 버리고 다시 저절로 접는다 */
  placeKey: string
  /** 목록 창이 열려 있는지 — 낮은 화면에서는 이것만으로도 접는다 */
  listOpen: boolean
  /** 검색 칸 없이 보는 방법 줄만 (내 목록) */
  bare: boolean
  /** 물건 창에 ‹ › 줄이 있는지 — 손잡이 줄이 그만큼 높다 */
  paged: boolean
  /** 추천을 넘겨 보는 화면 — 왼쪽 목록 창이 없고, 물건 창 아래에 단추 줄이 있다 */
  swipe?: boolean
  /** 지도 설정에서 내려오는 단추 수 */
  tools?: number
}) {
  const pageRef = useRef<HTMLDivElement>(null)
  const searchRef = useRef<HTMLDivElement>(null)
  const overlayRef = useRef<HTMLDivElement>(null)
  /** 좁은 화면에서 물건 창을 올리거나 내린 자리 — 물건을 새로 열면 다시 반부터 */
  const [sheet, setSheet] = useState<{ id: string; pos: SheetPos } | null>(null)
  /** 지도 설정 버튼들이 아래로 내려와 있는지 */
  const [toolsOpen, setToolsOpen] = useState(false)

  /**
   * 좁거나 낮은 화면에서만 접는다 — 넓은 화면은 검색 카드가 왼쪽 기둥에 있어 지도도 물건 창도 가리지 않는다.
   * 물건 창이 뜨면 카드를 통째로 위로 올려 손잡이만 남기고(searchFolded), 휴대폰에서 지역만 고른 동안은 검색 칸만 접는다(compact).
   * 손잡이로 펼친 뜻(searchPref)은 다른 칸·다른 물건으로 옮기면 다시 저절로(접힘)
   */
  const [searchPref, setSearchPref] = useState<boolean | null>(null)
  const foldKey = `${placeKey}|${pickedId ?? ''}`
  const [prevFoldKey, setPrevFoldKey] = useState(foldKey)
  if (foldKey !== prevFoldKey) {
    setPrevFoldKey(foldKey)
    setSearchPref(null)
  }
  const [viewW, setViewW] = useState(() => window.innerWidth)
  const [viewH, setViewH] = useState(() => window.innerHeight)
  useEffect(() => {
    const onResize = () => {
      setViewW(window.innerWidth)
      setViewH(window.innerHeight)
    }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])
  /** 물건 창을 휴대폰처럼 아래 반에 (가로를 다 쓴다) — 태블릿 세로까지 */
  const narrow = viewW < COMPACT_W
  const phone = viewW < 640
  const short = !phone && viewH < SHORT_H
  /**
   * 왼쪽 목록 창 — 물건 창이 뜨면 왼쪽으로 스르륵 비켜 준다: 좁은 화면, 그리고 넓어도 터치 화면(태블릿 가로·펼친 폴더블)은
   * 목록 창과 물건 창 사이가 좁아 도는 지도가 거의 안 보이므로 목록 자리에서 돌게 한다. 닫으면 목록 창이 왼쪽에서 돌아온다
   */
  const listYields = (narrow || isTouch()) && pickedId != null
  const canFold = listYields || (short && (listOpen || pickedId != null))
  const searchFolded = canFold && !searchPref
  /** 검색 칸을 접고 보는 방법 줄만 */
  const canCompact = phone && listOpen && !canFold
  const compact = bare || (canCompact && !searchPref)

  // 화면 가득 — 위 메뉴 줄 높이(글꼴·버튼에 따라 57~61px)를 재서 나머지를 모두 지도로. 창 크기가 바뀌면 다시 잰다
  useLayoutEffect(() => {
    const el = pageRef.current
    if (!el) return
    const fit = () => {
      el.style.height = `calc(100dvh - ${Math.max(0, el.getBoundingClientRect().top + window.scrollY)}px)`
    }
    fit()
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [])

  // 검색창 아래 끝 — 목록 창은 그 아래부터. 상세검색을 펼치면 같이 내려간다
  const [searchBottom, setSearchBottom] = useState(84)
  const searchBottomRef = useRef(84)
  useLayoutEffect(() => {
    const el = searchRef.current
    if (!el) return
    const measure = () => {
      const page = pageRef.current?.getBoundingClientRect().top ?? 0
      const bottom = Math.round(el.getBoundingClientRect().bottom - page)
      searchBottomRef.current = bottom
      setSearchBottom(bottom)
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // 검색창 덩어리(검색창·안내·손잡이) 높이 — 접을 때 손잡이만 남기고 그만큼 올린다
  const [overlayH, setOverlayH] = useState(0)
  useLayoutEffect(() => {
    const el = overlayRef.current
    if (!el) return
    const measure = () => setOverlayH(el.offsetHeight)
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  /** 시군구를 맞출 때 목록 창 자리를 비운다 — 넓은 화면은 왼쪽, 휴대폰은 아래 반 */
  const cityPadding = (): PaddingOptions => {
    if (isWide()) return { top: isShort() ? FOLDED_TOP_UNDER_HANDLE + 16 : 28, left: listPanelW() + 40, right: 72, bottom: 56 }
    const top = COMPACT_BOTTOM + 16
    const h = pageRef.current?.clientHeight ?? 700
    // 짧은 휴대폰에서는 목록 창이 조금 더 올라온다 (MapListPanel)
    const low = window.innerHeight <= 700
    return { top: low ? top - 10 : top, left: 12, right: 12, bottom: Math.round(h * (low ? 0.56 : 0.5)) + (low ? 6 : 16) }
  }
  /** 휴대폰·태블릿 세로에서 물건을 둘 자리 — 검색 손잡이 아래부터 물건 창 위까지 */
  const roomAbove = (pos: 'half' | 'down'): PaddingOptions => {
    // 물건 창이 뜨면 검색창이 접히므로 접힌 높이로 맞춘다
    const top = FOLDED_TOP_UNDER_HANDLE + 16
    const h = pageRef.current?.clientHeight ?? 700
    const side = pos === 'down' ? 4 : 16
    return { top, left: side, right: side, bottom: Math.min(h - Math.max(top, sheetTop(h, pos, paged, swipe)) + 16, h - top - 40) }
  }
  /** 고른 물건을 둘 자리 — 양옆 창 사이, 좁은 화면은 물건 창 위 */
  const spotPadding = (pos: 'half' | 'down' = 'half'): PaddingOptions => {
    if (isCompact()) return roomAbove(pos)
    // 넓은 터치 화면은 목록 창이 왼쪽으로 비켜 주므로 그 자리까지 써서 둔다
    return { top: FOLDED_TOP_UNDER_HANDLE + 16, left: swipe || isTouch() ? 16 : listPanelW() + 40, right: sidePanelW(window.innerWidth) + 28, bottom: 56 }
  }
  /** 지도를 그 자리로 — 창이 가리지 않는 곳 가운데에 크게 두고 오빗 촬영처럼 빙 돈다. id 는 단지면 (대지가 다 보이게 맞춘다) */
  const showSpot = (lng: number, lat: number, id?: string, pos: 'half' | 'down' = 'half') => controls.current?.showComplex(lng, lat, spotPadding(pos), true, id)
  /** 여럿이 다 보이게 (내 목록 전체) */
  const boxPadding = (): PaddingOptions => {
    const h = pageRef.current?.clientHeight ?? 700
    return isWide() ? { top: 56, left: listPanelW() + 64, right: 88, bottom: 72 } : { top: COMPACT_BOTTOM + 24, left: 36, right: 64, bottom: Math.round(h * 0.5) + 32 }
  }

  const sheetOf = (id: string | null): SheetPos => (id != null && sheet?.id === id ? sheet.pos : 'half')
  /** 물건 창을 올리고 내린다 — 끝까지 내리면 도는 물건을 넓어진 지도 가운데로, 다시 올리면 위 반으로 */
  const moveSheet = (id: string, pos: SheetPos) => {
    const was = sheetOf(id)
    setSheet({ id, pos })
    if ((was === 'down') !== (pos === 'down')) controls.current?.reframe(roomAbove(pos === 'down' ? 'down' : 'half'))
  }

  // 창 크기를 바꾸면 옆 창이 아래로 내려가거나 좁아져 물건이 창 뒤로 들어간다 — 다 바꾼 뒤에 남은 자리 가운데로
  const recentre = useRef(() => {})
  useEffect(() => {
    recentre.current = () => {
      if (pickedId != null) controls.current?.reframe(spotPadding(sheetOf(pickedId) === 'down' ? 'down' : 'half'))
    }
  })
  const sized = useRef(`${viewW}x${viewH}`)
  useEffect(() => {
    if (sized.current === `${viewW}x${viewH}`) return
    sized.current = `${viewW}x${viewH}`
    const timer = setTimeout(() => recentre.current(), 250)
    return () => clearTimeout(timer)
  }, [viewW, viewH])

  /** 물건 창의 위 끝 — 넓은 화면은 오른쪽을 통째로, 좁은 화면은 (위까지 펼쳤을 때) 검색 카드 아래 */
  const panelTop = narrow ? (searchFolded ? FOLDED_TOP_UNDER_HANDLE : overlayH + 8) : FOLDED_TOP
  /** 왼쪽 목록 창의 위 끝 — 검색 카드 바로 아래 */
  const listTop = searchFolded ? FOLDED_TOP_UNDER_HANDLE : (canFold ? overlayH : searchBottom) + 8

  /** 좁은 화면에서 물건 창의 자리 — 위까지 펼치면 지도가 가려지므로 도는 것을 멈추고, 내리면 이어서 돈다 */
  const sheetPos = narrow ? sheetOf(pickedId) : 'half'
  const raised = sheetPos === 'up'
  useEffect(() => controls.current?.coverOrbit(raised), [controls, raised])
  /**
   * 회전 멈춤 단추·나침반 자리 — 좁은 화면은 지도 설정 단추 자리(검색창이 접혀 설정 단추가 숨었을 때), 검색창이 내려와 있으면 그 아래.
   * 설정 버튼들이 내려오면 그만큼 더 아래로. 넓은 화면은 오른쪽이 물건 창이라 창 바로 왼쪽, 창과 같은 높이에
   */
  const toolsTop = phone ? 12 : 16
  const orbitTop = !narrow ? panelTop : searchFolded ? toolsTop : toolsTop + 48 + (toolsOpen ? tools * TOOL_H : 0)
  const orbitRight = !narrow ? 12 + sidePanelW(viewW) + 12 : phone ? 12 : 16
  /** 물건 창 위로 단추가 들어갈 자리가 있는지 — 가로로 눕힌 휴대폰은 지도가 거의 안 남는다 */
  const orbitFits = !narrow || sheetTop(pageH(viewH), sheetPos === 'down' ? 'down' : 'half', paged, swipe) >= orbitTop + ORBIT_CONTROLS_H + 8

  return {
    pageRef,
    searchRef,
    overlayRef,
    overlayH,
    canFold,
    searchFolded,
    canCompact,
    compact,
    toggleSearch: () => setSearchPref(!searchPref),
    bare,
    phone,
    narrow,
    listYields,
    panelTop,
    listTop,
    searchBottom,
    raised,
    orbit: { top: orbitTop, right: orbitRight, hidden: pickedId == null || raised || !orbitFits },
    cityPadding,
    boxPadding,
    spotPadding,
    showSpot,
    sheetOf,
    setSheet,
    moveSheet,
    setToolsOpen,
  }
}

export type MapStage = ReturnType<typeof useMapStage>
