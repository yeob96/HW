import { type Map as MapLibreMap, Marker, type PaddingOptions } from 'maplibre-gl'
import { type RefObject, useEffect, useMemo, useRef, useState } from 'react'
import { ApiError, fetchRoute } from '../api/client'
import { useMapViewStore } from '../store/mapViewStore'
import { compareRoutes, formatDistance, formatMinutes } from '../utils/commute'
import { haversineKm } from '../utils/geo'
import { useLoad } from '../utils/useLoad'
import type { IsoMapHandle } from './createIsoMap'
import { isPlacePinMap } from './mapScale'
import { type PinNote, type SpotKind, type SpotPin, createSpotPin, drawWorkRoute, spreadPins } from './workRoute'

interface Point {
  lat: number
  lng: number
}
interface Options {
  map: MapLibreMap | null
  handleRef: RefObject<IsoMapHandle | null>
  /** 지도와 흐림 막을 함께 담은 요소 */
  rootRef: RefObject<HTMLElement | null>
  /** 창에 가리지 않는 자리 */
  roomRef: RefObject<PaddingOptions>
  /** 길을 보는 동안 — 지도를 다시 맞출 일이 생기면 단지 대신 길에 맞춘다 */
  frameRef: RefObject<(() => void) | null>
  /** 고른 곳 */
  pick: Point | null
  /** 주면 멀리 보거나(축척 250m/500m 이상) 길을 볼 때 고른 곳에도 이름표를 세운다 */
  pickName: string | null
  work: (Point & { name: string }) | null
  home: Point | null
  /** 고른 곳의 가운데 — 단지는 대지 가운데 */
  centerOf: () => [number, number]
}

/** 고른 곳이 바로 현거주지면 견줄 것이 없다 (km) */
const SAME_KM = 0.05
/** 견준 내용 두 줄의 높이 (px) */
const NOTES_PX = 44
/** 이름표가 겹치면 앞의 것이 제자리를 지킨다 */
const ORDER: readonly SpotKind[] = ['pick', 'work', 'home']
type Standing = Map<SpotKind, { pin: SpotPin; lng: number; lat: number }>

/**
 * 지도에 다니는 곳·현거주지·고른 곳의 이름표를 세운다. 누르면 고른 곳에서 다니는 곳까지 자차 길(주황)을 긋고,
 * 현거주지를 알면 거기서 가는 길(회색)도 같이 그어 얼마나 가깝고 먼지 견준다.
 *
 * @returns 고른 곳에 이름표를 세웠는지 — 그동안 화면의 점은 숨긴다
 */
export function useSpotRoutes({ map, handleRef, rootRef, roomRef, frameRef, pick, pickName, work, home, centerOf }: Options): boolean {
  const [fromLat, fromLng] = [pick?.lat ?? null, pick?.lng ?? null]
  const [workLat, workLng, workName] = [work?.lat ?? null, work?.lng ?? null, work?.name ?? null]
  const near = home != null && fromLat != null && fromLng != null && haversineKm(home.lat, home.lng, fromLat, fromLng) < SAME_KM
  const [homeLat, homeLng] = near ? [null, null] : [home?.lat ?? null, home?.lng ?? null]

  // ── 길 ──
  const routeKey = keyOf(fromLat, fromLng, workLat, workLng)
  /** 길을 펼쳐 둔 곳 — 다른 물건으로 넘어가면 저절로 접힌다 */
  const [routeFor, setRouteFor] = useState<string | null>(null)
  const open = routeKey != null && routeFor === routeKey
  const homeKey = keyOf(homeLat, homeLng, workLat, workLng)
  const car = useLoad(open ? routeKey : null, (signal) => fetchRoute({ lat: fromLat!, lng: fromLng! }, { lat: workLat!, lng: workLng! }, 'CAR', signal))
  const homeCar = useLoad(open ? homeKey : null, (signal) => fetchRoute({ lat: homeLat!, lng: homeLng! }, { lat: workLat!, lng: workLng! }, 'CAR', signal))
  const route = open && !car.loading && !car.error ? (car.data ?? null) : null
  const homeRoute = open && homeKey && !homeCar.loading && !homeCar.error ? (homeCar.data ?? null) : null

  const toggleRef = useRef(() => {})
  const centerRef = useRef(centerOf)
  useEffect(() => {
    toggleRef.current = () => setRouteFor(open ? null : routeKey)
    centerRef.current = centerOf
  })

  // ── 이름표 ──
  const [far, setFar] = useState(false)
  useEffect(() => {
    if (!map) return
    const check = () => setFar(isPlacePinMap(map))
    check()
    map.on('zoom', check)
    return () => void map.off('zoom', check)
  }, [map])
  const standing = useRef<Standing>(new Map())
  const shownPick = pickName != null && (far || open) ? pickName : null
  useSpotPin('pick', shownPick, fromLng, fromLat, map, handleRef, standing, toggleRef)
  useSpotPin('work', workName, workLng, workLat, map, handleRef, standing, toggleRef)
  useSpotPin('home', homeLat == null ? null : '현거주지', homeLng, homeLat, map, handleRef, standing, toggleRef)

  const { loading, error } = car
  const notes = useMemo<PinNote[]>(() => {
    if (!open) return []
    if (loading) return [{ text: '재는 중…' }]
    if (!route) return [{ text: error instanceof ApiError && error.status === 404 ? '길을 못 찾았어요' : '지금은 못 재요' }]
    if (!homeRoute) return [{ text: `자차 ${formatMinutes(route.minutes)}`, from: 'pick' }]
    const line = (r: typeof route) => `${formatMinutes(r.minutes)} · ${formatDistance(r.distanceM)}`
    return [
      { text: `이곳 ${line(route)}`, from: 'pick' },
      { text: `현거주지 ${line(homeRoute)}`, from: 'home' },
      { text: compareRoutes(route, homeRoute), strong: true },
    ]
  }, [open, loading, error, route, homeRoute])
  useEffect(() => {
    if (!map) return
    for (const [kind, { pin }] of standing.current) {
      pin.setEnabled(routeKey != null)
      if (routeKey != null) pin.setOpen(open)
      pin.setNotes(kind === 'work' ? notes : [])
    }
    // 이름표끼리 겹치지 않게 — 지도가 움직일 때마다 다시
    let frame = 0
    const spread = () => {
      frame = 0
      spreadPins(map, ORDER.flatMap((kind) => standing.current.get(kind) ?? []), roomRef.current.right ?? 0)
    }
    const soon = () => {
      frame ||= requestAnimationFrame(spread)
    }
    soon()
    map.on('move', soon)
    return () => {
      cancelAnimationFrame(frame)
      map.off('move', soon)
    }
  }, [map, roomRef, routeKey, open, notes, shownPick, fromLng, fromLat, workName, workLng, workLat, homeLng, homeLat])

  // ── 긋고, 다 보이게 맞추기 ──
  // 두 길을 다 받은 뒤에 한 번만
  const waiting = homeCar.loading
  useEffect(() => {
    const root = rootRef.current
    if (!map || !root || !route || waiting) return
    const paired = homeRoute != null
    const erase = [drawWorkRoute(map, 'pick', route.path, `${paired ? '이곳에서 ' : ''}자차로 ${formatMinutes(route.minutes)}`, paired, root)]
    if (homeRoute) erase.push(drawWorkRoute(map, 'home', homeRoute.path, `현거주지에서 자차로 ${formatMinutes(homeRoute.minutes)}`, paired, root))
    return () => erase.forEach((fn) => fn())
  }, [map, rootRef, route, homeRoute, waiting])
  useEffect(() => {
    if (!map || !route || waiting || workLng == null || workLat == null) return
    // 흐린 둘레로 길이 지나가므로 미니어처는 걷는다
    useMapViewStore.getState().setMiniatureAway(true)
    const points: [number, number][] = [...route.path, [workLng, workLat]]
    if (homeRoute && homeLng != null && homeLat != null) points.push(...homeRoute.path, [homeLng, homeLat])
    // 견줄 때는 이름표가 두 줄 더 높다
    const frame = () => handleRef.current?.frameAround(points, centerRef.current(), { ...roomRef.current, top: (roomRef.current.top ?? 0) + (homeRoute ? NOTES_PX : 0) })
    frameRef.current = frame
    frame()
    return () => {
      frameRef.current = null
    }
  }, [map, route, waiting, homeRoute, workLng, workLat, homeLng, homeLat, handleRef, roomRef, frameRef])

  return shownPick != null && fromLng != null
}

const keyOf = (lat: number | null, lng: number | null, toLat: number | null, toLng: number | null) => (lat == null || lng == null || toLat == null || toLng == null ? null : `${lat},${lng}|${toLat},${toLng}`)

function useSpotPin(kind: SpotKind, name: string | null, lng: number | null, lat: number | null, map: MapLibreMap | null, handleRef: RefObject<IsoMapHandle | null>, standing: RefObject<Standing>, toggleRef: RefObject<() => void>) {
  useEffect(() => {
    const handle = handleRef.current
    const all = standing.current
    if (!map || !handle || name == null || lng == null || lat == null) return
    const pin = createSpotPin(kind, name, () => toggleRef.current())
    const marker = new Marker({ element: pin.el, anchor: 'bottom' }).setLngLat([lng, lat]).addTo(map)
    handle.track(marker, lng, lat)
    all.set(kind, { pin, lng, lat })
    return () => {
      all.delete(kind)
      handle.untrack(marker)
      marker.remove()
    }
  }, [kind, name, lng, lat, map, handleRef, standing, toggleRef])
}
