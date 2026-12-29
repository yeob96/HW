import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { type VisitHit, sendVisit } from '../api/visits'
import { useCurrentUser } from '../store/authStore'
import { type Visitor, StayClock, sourceOf, visitorOn } from './visit'
import { pageOf } from './visitPages'

/** 실제로 낸 사이트에서만 센다 — 개발 PC 도 같은 DB 를 쓰므로 섞이지 않게. 시험할 때는 VITE_VISITS=on */
const ON =
  import.meta.env.VITE_VISITS === 'on' || (import.meta.env.PROD && !/^(localhost|127\.|\[::1\])/.test(location.hostname))
const KEY = 'hw-visit'
/** 이만큼 보기 전에 다른 화면으로 넘어가면(주소가 저절로 바뀔 때) 본 것으로 치지 않는다 */
const GLANCE_MS = 1_000
/** 어디서 들어왔는지 — 주소가 바뀌기 전에 적어 둔다 */
const CAME_FROM = sourceOf(document.referrer, location.search, location.hostname)
const MOVES = ['pointermove', 'pointerdown', 'wheel', 'scroll', 'touchmove', 'keydown'] as const

/** 브라우저에서 '추적 안 함'을 켠 사람과 자동 조작 브라우저는 세지 않는다 */
function refused(): boolean {
  const nav = navigator as Navigator & { globalPrivacyControl?: boolean }
  return nav.globalPrivacyControl === true || nav.doNotTrack === '1' || (nav.webdriver && import.meta.env.VITE_VISITS !== 'on')
}

/** 저장이 막힌 브라우저 — 이 창에서만 기억한다 */
let memory: Visitor | null = null

function todayVisitor(): { visitor: Visitor; entry: boolean } {
  const day = new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10)
  let saved = memory
  try {
    saved = (JSON.parse(localStorage.getItem(KEY) ?? 'null') as Visitor | null) ?? memory
  } catch {
    // 읽지 못하면 이 창의 기억으로
  }
  const now = visitorOn(day, saved, () => crypto.randomUUID())
  memory = now.visitor
  if (now.entry) {
    try {
      localStorage.setItem(KEY, JSON.stringify(now.visitor))
    } catch {
      // 저장하지 못해도 이 창에서는 이어진다
    }
  }
  return now
}

function device(): VisitHit['device'] {
  if (!matchMedia('(pointer: coarse)').matches) return 'PC'
  return Math.min(screen.width, screen.height) < 600 ? 'PHONE' : 'TABLET'
}

/** 화면 하나를 지켜본다 — 1초 뒤 '봤다'를 보내고, 가리거나 떠날 때 머문 시간을 보낸다 */
function watch(page: string): () => void {
  const opened = Date.now()
  const clock = new StayClock(opened, !document.hidden)
  let hit: Omit<VisitHit, 'seconds'> | null = null
  let sent = -1
  /** 뒤에서 열린 탭은 앞으로 나온 뒤부터 본 것으로 친다 */
  let seen = !document.hidden
  const send = () => {
    if (!seen) return
    const seconds = clock.seconds(Date.now())
    if (!hit) {
      const { visitor, entry } = todayVisitor()
      hit = {
        id: crypto.randomUUID(),
        visitor: visitor.id,
        page,
        entry,
        returning: visitor.returning,
        device: device(),
        source: entry ? CAME_FROM : null,
      }
    }
    if (seconds <= sent) return
    sent = seconds
    sendVisit({ ...hit, seconds })
  }
  const timer = setTimeout(send, GLANCE_MS)
  const move = () => clock.active(Date.now())
  const turn = () => {
    clock.show(Date.now(), !document.hidden)
    if (document.hidden) return send()
    seen = true
    if (!hit) send()
  }
  for (const type of MOVES) window.addEventListener(type, move, { passive: true, capture: true })
  document.addEventListener('visibilitychange', turn)
  window.addEventListener('pagehide', send)
  return () => {
    clearTimeout(timer)
    for (const type of MOVES) window.removeEventListener(type, move, { capture: true })
    document.removeEventListener('visibilitychange', turn)
    window.removeEventListener('pagehide', send)
    if (hit || Date.now() - opened >= GLANCE_MS) send()
  }
}

/** 화면이 바뀔 때마다 방문을 남긴다 (관리자의 방문 통계). 관리자로 로그인한 동안은 세지 않는다 */
export function useVisitLog() {
  const { pathname } = useLocation()
  const admin = useCurrentUser()?.admin === true
  useEffect(() => {
    const page = pageOf(pathname)
    if (!ON || admin || !page || typeof crypto.randomUUID !== 'function' || refused()) return
    return watch(page)
  }, [pathname, admin])
}
