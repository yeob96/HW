interface RangeSliderProps {
  min: number
  max: number
  step: number
  valueMin: number
  valueMax: number
  onChangeMin: (v: number) => void
  onChangeMax: (v: number) => void
  /** 눈금 위 숫자 표시 형식 (미지정 시 반올림한 값 그대로 표시) */
  formatTick?: (v: number) => string
  /** 주황 강조색 + 다크 모드 (공매 화면). 기본은 예전 화면의 검정 */
  accent?: boolean
  /** 손잡이 이름 (스크린 리더) */
  labelMin?: string
  labelMax?: string
  /** 눈금을 둘 값들 (기본은 고르게 5개) */
  ticks?: number[]
}

const THUMB_CLASS = [
  '[&::-webkit-slider-thumb]:pointer-events-auto [&::-webkit-slider-thumb]:h-4 [&::-webkit-slider-thumb]:w-4',
  '[&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-2',
  '[&::-webkit-slider-thumb]:border-white [&::-webkit-slider-thumb]:bg-slate-900 [&::-webkit-slider-thumb]:shadow',
  '[&::-webkit-slider-thumb]:cursor-pointer',
  '[&::-moz-range-thumb]:pointer-events-auto [&::-moz-range-thumb]:h-4 [&::-moz-range-thumb]:w-4',
  '[&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-white',
  '[&::-moz-range-thumb]:bg-slate-900 [&::-moz-range-thumb]:shadow [&::-moz-range-thumb]:cursor-pointer',
].join(' ')

/** 공매 화면용 — 조금 작고 속이 꽉 찬 손잡이: 밝은 화면은 검정, 어두운 화면은 흰색 */
const ACCENT_THUMB_CLASS = [
  '[&::-webkit-slider-thumb]:pointer-events-auto [&::-webkit-slider-thumb]:size-3.5 [&::-webkit-slider-thumb]:appearance-none',
  '[&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-0 [&::-webkit-slider-thumb]:bg-neutral-900',
  '[&::-webkit-slider-thumb]:shadow [&::-webkit-slider-thumb]:cursor-pointer dark:[&::-webkit-slider-thumb]:bg-white',
  '[&::-moz-range-thumb]:pointer-events-auto [&::-moz-range-thumb]:size-3.5 [&::-moz-range-thumb]:rounded-full',
  '[&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-neutral-900 [&::-moz-range-thumb]:shadow',
  '[&::-moz-range-thumb]:cursor-pointer dark:[&::-moz-range-thumb]:bg-white',
].join(' ')

const TICK_COUNT = 5

/** 하나의 트랙 위에서 최소·최대 두 개의 손잡이로 범위를 지정하는 슬라이더 (겹친 range input 2개 트릭) */
export function RangeSlider({
  min,
  max,
  step,
  valueMin,
  valueMax,
  onChangeMin,
  onChangeMax,
  formatTick,
  accent = false,
  labelMin,
  labelMax,
  ticks: tickValues,
}: RangeSliderProps) {
  const thumb = accent ? ACCENT_THUMB_CLASS : THUMB_CLASS
  const percent = (v: number) => (max === min ? 0 : ((v - min) / (max - min)) * 100)
  const nearTop = valueMin > min + (max - min) * 0.9
  const format = formatTick ?? ((v: number) => `${Math.round(v)}`)

  /**
   * 빈 트랙을 누르면 더 가까운 쪽 손잡이가 그 위치로 즉시 이동하고,
   * 손을 떼지 않고 드래그하면 같은 손잡이가 포인터를 계속 따라간다.
   * (손잡이 위를 누른 경우는 네이티브 드래그에 맡기고 무시)
   */
  const handleTrackPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return
    const rect = e.currentTarget.getBoundingClientRect()

    const valueAtClientX = (clientX: number) => {
      const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width))
      const raw = min + ratio * (max - min)
      return Math.min(max, Math.max(min, Math.round(raw / step) * step))
    }

    const initial = valueAtClientX(e.clientX)
    const isMin = Math.abs(initial - valueMin) <= Math.abs(initial - valueMax)
    const applyValue = (clientX: number) => {
      const v = valueAtClientX(clientX)
      if (isMin) onChangeMin(Math.min(v, valueMax))
      else onChangeMax(Math.max(v, valueMin))
    }

    applyValue(e.clientX)

    const handleMove = (moveEvent: PointerEvent) => applyValue(moveEvent.clientX)
    const handleUp = () => {
      window.removeEventListener('pointermove', handleMove)
      window.removeEventListener('pointerup', handleUp)
    }
    window.addEventListener('pointermove', handleMove)
    window.addEventListener('pointerup', handleUp)
  }
  const ticks = tickValues
    ? tickValues.map((value) => ({ pos: percent(value), value }))
    : Array.from({ length: TICK_COUNT }, (_, i) => {
        const ratio = i / (TICK_COUNT - 1)
        return { pos: ratio * 100, value: min + ratio * (max - min) }
      })

  return (
    <div>
      <div className={`relative h-8 w-full text-[10px] ${accent ? 'text-neutral-400 dark:text-neutral-500' : 'text-slate-400'}`}>
        {ticks.map((t, i) => (
          <span
            key={i}
            className="absolute top-0 whitespace-nowrap"
            style={{
              left: `${t.pos}%`,
              transform: i === 0 ? 'translateX(0)' : i === ticks.length - 1 ? 'translateX(-100%)' : 'translateX(-50%)',
            }}
          >
            {format(t.value)}
          </span>
        ))}
        {ticks.map((t, i) => (
          <span
            key={i}
            className={`absolute bottom-0 w-px ${accent ? 'bg-neutral-300 dark:bg-neutral-600' : 'bg-slate-300'}`}
            style={{ left: `${t.pos}%`, height: i === 0 || i === ticks.length - 1 ? '6px' : '4px' }}
          />
        ))}
      </div>
      <div
        className="relative mt-1 flex h-4 w-full touch-none cursor-pointer items-center"
        onPointerDown={handleTrackPointerDown}
      >
        <div className={`pointer-events-none absolute h-1.5 w-full rounded-full ${accent ? 'bg-neutral-200 dark:bg-neutral-700' : 'bg-slate-200'}`} />
        <div
          className={`pointer-events-none absolute h-1.5 rounded-full ${accent ? 'bg-orange-500' : 'bg-slate-900'}`}
          style={{ left: `${percent(valueMin)}%`, right: `${100 - percent(valueMax)}%` }}
        />
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={valueMin}
          aria-label={labelMin}
          onChange={(e) => onChangeMin(Math.min(Number(e.target.value), valueMax))}
          className={`pointer-events-none absolute h-4 w-full cursor-pointer appearance-none bg-transparent ${thumb}`}
          style={{ zIndex: nearTop ? 5 : 3 }}
        />
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={valueMax}
          aria-label={labelMax}
          onChange={(e) => onChangeMax(Math.max(Number(e.target.value), valueMin))}
          className={`pointer-events-none absolute h-4 w-full cursor-pointer appearance-none bg-transparent ${thumb}`}
          style={{ zIndex: 4 }}
        />
      </div>
    </div>
  )
}
