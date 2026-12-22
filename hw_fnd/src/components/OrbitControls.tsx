import { type RefObject, useEffect, useRef, useState } from 'react'
import { useMapViewStore } from '../store/mapViewStore'
import type { ComplexMapControls } from './ComplexMap'
import type { OrbitState } from './createIsoMap'

/** 누른 뒤 또렷하게 두는 시간 (ms) */
const AWAKE_MS = 3000
/** 단추 둘과 사이 간격 — 부르는 쪽이 놓을 자리가 있는지 잴 때 */
export const ORBIT_CONTROLS_H = 40 + 8 + 40

/**
 * 단지를 고르면 지도 오른쪽 위에 — 도는 카메라 멈춤·다시 시작 단추와, 그 아래 북쪽을 가리키는 나침반.
 * 나침반을 누르면 돌기를 멈추고 처음 화면처럼 북쪽이 위로 오게 되돌린다.
 * 지도를 가리지 않게 평소에는 많이 비치고, 누르면(마우스는 올리기만 해도) 또렷해졌다가 3초 뒤 다시 비친다. 둘이 같이 바뀐다.
 * hidden 이면 위로 스르륵 올라가 사라진다. 2D 보기는 돌지 않으므로 나침반만
 */
export function OrbitControls({ controls, state, top, right, hidden }: { controls: RefObject<ComplexMapControls | null>; state: OrbitState; top: number; right: number; hidden: boolean }) {
  const flat = useMapViewStore((s) => s.view === '2d')
  const [awake, setAwake] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const needle = useRef<SVGSVGElement>(null)
  const spinning = state === 'spin'

  useEffect(() => () => clearTimeout(timer.current), [])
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
    </div>
  )
}
