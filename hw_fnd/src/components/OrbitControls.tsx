import { type RefObject, useEffect, useRef, useState } from 'react'
import { miniatureOn, useMapViewStore } from '../store/mapViewStore'
import type { ComplexMapControls } from './ComplexMap'
import type { OrbitState } from './createIsoMap'

/** 누른 뒤 또렷하게 두는 시간 (ms) */
const AWAKE_MS = 3000
/** 단추 셋과 사이 간격 — 부르는 쪽이 놓을 자리가 있는지 잴 때 */
export const ORBIT_CONTROLS_H = 40 + 8 + 40 + 8 + 40

/**
 * 단지를 고르면 지도 오른쪽 위에 — 도는 카메라 멈춤·다시 시작 단추, 북쪽을 가리키는 나침반, 미니어처 효과(둘레 흐림·차) 켜고 끄기.
 * 나침반을 누르면 돌기를 멈추고 처음 화면처럼 북쪽이 위로 오게 되돌린다. 지도를 확대·축소해도 그렇게 되고 미니어처도 걷힌다 — 다시 누르면 돌고 켜진다.
 * 지도를 가리지 않게 평소에는 많이 비치고, 누르면(마우스는 올리기만 해도) 또렷해졌다가 3초 뒤 다시 비친다. 둘이 같이 바뀐다.
 * hidden 이거나 돌 단지가 없으면 위로 스르륵 올라가 사라진다. 2D 보기는 돌지 않고 미니어처도 없으므로 나침반만
 */
export function OrbitControls({ controls, top, right, hidden: covered }: { controls: RefObject<ComplexMapControls | null>; top: number; right: number; hidden: boolean }) {
  // 상태는 여기서만 듣는다 — 화면(페이지)이 쥐면 멈추고 켤 때마다 단지 창까지 다시 그려 도는 지도가 끊긴다
  const [state, setState] = useState<OrbitState>('off')
  const hidden = covered || state === 'off'
  const flat = useMapViewStore((s) => s.view === '2d')
  const miniature = useMapViewStore(miniatureOn)
  const toggleMiniature = useMapViewStore((s) => s.toggleMiniature)
  const [awake, setAwake] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const needle = useRef<SVGSVGElement>(null)
  const spinning = state === 'spin'

  useEffect(() => () => clearTimeout(timer.current), [])
  useEffect(() => controls.current?.onOrbit(setState), [controls])
  // 바늘은 지도가 돈 만큼 거꾸로 — 프레임마다 바뀌므로 다시 그리지 않고 바로 돌린다
  useEffect(
    () =>
      controls.current?.onRotate((bearing) => {
        if (needle.current) needle.current.style.transform = `rotate(${-bearing}deg)`
      }),
    [controls],
  )

  const wake = () => {
    setAwake(true)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setAwake(false), AWAKE_MS)
  }

  const box = 'flex h-10 w-10 items-center justify-center border border-neutral-200 bg-white text-neutral-700 shadow-md dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-100'
  const label = spinning ? '지도 회전 멈추기' : '지도 회전 다시 시작'
  return (
    <div
      inert={hidden}
      onPointerDown={wake}
      style={{ top, right }}
      className={[
        'absolute z-50 flex flex-col gap-2 transition-[top,translate,opacity] duration-500 ease-out starting:-translate-y-14 starting:opacity-0',
        hidden ? 'pointer-events-none -translate-y-14 opacity-0' : awake ? 'opacity-100' : 'opacity-40 hover:opacity-100 has-[:focus-visible]:opacity-100',
      ].join(' ')}
    >
      {!flat && (
        <button
          type="button"
          onClick={() => {
            wake()
            controls.current?.pauseOrbit(spinning)
          }}
          aria-label={label}
          title={label}
          className={`${box} cursor-pointer rounded-lg`}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
            {spinning ? <path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" /> : <path d="M8 5.2v13.6a.8.8 0 0 0 1.2.7l10.6-6.8a.8.8 0 0 0 0-1.4L9.2 4.5A.8.8 0 0 0 8 5.2z" />}
          </svg>
        </button>
      )}
      <button
        type="button"
        onClick={() => {
          wake()
          controls.current?.faceNorth()
        }}
        aria-label="나침반 — 누르면 북쪽이 위로"
        title="북쪽이 위로 오게"
        className={`${box} cursor-pointer rounded-full`}
      >
        <svg ref={needle} width="34" height="34" viewBox="0 0 34 34" aria-hidden>
          <text x="17" y="8.6" textAnchor="middle" fontSize="8.5" fontWeight="800" fill="#ea580c">
            N
          </text>
          <path d="M17 10 21 20 17 18.2 13 20Z" fill="#ea580c" />
          <path d="M17 30 21 20 17 21.8 13 20Z" fill="currentColor" opacity="0.35" />
        </svg>
      </button>
      {!flat && (
        <button
          type="button"
          onClick={() => {
            wake()
            toggleMiniature()
          }}
          aria-pressed={miniature}
          aria-label="미니어처 효과 — 둘레를 흐리게 하고 길에 차를 띄운다"
          title={miniature ? '미니어처 효과 끄기' : '미니어처 효과 켜기'}
          className={`${box} cursor-pointer rounded-lg ${miniature ? 'text-orange-600! dark:text-orange-400!' : ''}`}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M4 15v-2.6a2 2 0 0 1 1.5-1.9L7 10l1.7-3a2 2 0 0 1 1.7-1h3.9a2 2 0 0 1 1.6.8L18.3 10l1 .3a1.6 1.6 0 0 1 1.2 1.5V15a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1ZM7 10h11.3" />
            <circle cx="8" cy="16.5" r="1.8" />
            <circle cx="16.5" cy="16.5" r="1.8" />
          </svg>
        </button>
      )}
    </div>
  )
}
