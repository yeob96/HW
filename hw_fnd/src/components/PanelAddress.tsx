import { type ReactNode, useId, useState } from 'react'
import { type PlaceKind, fetchPlaceAddress } from '../api/client'
import { useLoad } from '../utils/useLoad'

/** 도로명으로 적힌 주소 — "경기도 수원시 권선구 당수로 178". 이런 주소는 '지번' 줄에 다시 적지 않는다 */
const ROAD_ADDRESS = /[로길]\s?\d/

/**
 * 지도 옆 창의 주소 한 줄 — 도로명주소와 작은 화살표, 복사 단추. 누르면 아래에 지번·우편번호를 편다.
 * place 를 주면 도로명주소를 받아 앞에 보이고, 없거나 도로명주소가 없는 땅이면 준 주소(지번)를 그대로 보인다.
 */
export function PanelAddress({
  address,
  place,
  more,
  onToast,
  folded = false,
  onUnfold,
}: {
  /** 지번 주소 — 도로명주소를 받기 전·못 받았을 때 보인다 */
  address: string
  place?: { kind: PlaceKind; id: string }
  more?: ReactNode
  onToast: (text: string) => void
  /** 휴대폰에서 창을 이름·주소만 남기고 내렸을 때 — 펼칠 자리가 없어, 누르면 창부터 올린다(onUnfold) */
  folded?: boolean
  onUnfold?: () => void
}) {
  const loaded = useLoad(place ? `${place.kind}:${place.id}` : null, (signal) => fetchPlaceAddress(place!.kind, place!.id, signal))
  const found = loaded.loading ? null : loaded.data
  const [open, setOpen] = useState(false)
  const listId = useId()

  const jibun = place?.kind === 'ADDRESS' ? address : (found?.jibun ?? address)
  const main = found?.road ?? jibun
  const rows = [
    { name: '지번', value: found?.road && !ROAD_ADDRESS.test(jibun) ? jibun : null, done: '지번 주소를 복사했어요' },
    { name: '우편번호', value: found?.zoneNo ?? null, done: '우편번호를 복사했어요' },
  ].filter((r): r is { name: string; value: string; done: string } => r.value != null)
  const shown = open && !folded

  const copy = async (text: string, done: string) => {
    try {
      await navigator.clipboard.writeText(text)
      onToast(done)
    } catch {
      onToast('복사하지 못했어요')
    }
  }
  const toggle = () => {
    if (folded) {
      onUnfold?.()
      setOpen(true)
    } else setOpen(!open)
  }

  return (
    <div className="mt-0.5 text-sm text-neutral-600 dark:text-neutral-300">
      <div className="flex items-center gap-1.5">
        {rows.length > 0 ? (
          <button
            type="button"
            onClick={toggle}
            aria-expanded={shown}
            aria-controls={listId}
            title={shown ? '지번·우편번호 접기' : '지번·우편번호 보기'}
            className="-ml-1 flex min-w-0 cursor-pointer items-center gap-1 rounded-md px-1 py-0.5 text-left transition-colors hover:bg-neutral-500/10 hover:text-neutral-900 dark:hover:text-neutral-50"
          >
            <span className="truncate">{main}</span>
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden className={`shrink-0 text-neutral-400 transition-transform ${shown ? 'rotate-180' : ''}`}>
              <path d="m6 9 6 6 6-6" />
            </svg>
          </button>
        ) : (
          // 받는 동안은 글자 자리만 — 지번이 떴다가 도로명으로 바뀌며 번쩍이지 않게
          <span className={`truncate py-0.5 ${loaded.loading ? 'animate-pulse rounded bg-neutral-500/15 text-transparent' : ''}`}>{main}</span>
        )}
        {more && <span className="shrink-0 whitespace-nowrap">{more}</span>}
        <CopyButton label="주소 복사" onClick={() => copy(main, '주소를 복사했어요')} />
      </div>
      <dl id={listId} hidden={!shown} className="mt-1 mb-0.5 rounded-lg bg-neutral-500/10 px-2.5 py-1 text-xs">
        {rows.map((r) => (
          <div key={r.name} className="flex items-center gap-2">
            <dt className="w-12 shrink-0 text-neutral-500 dark:text-neutral-400">{r.name}</dt>
            <dd className="flex min-w-0 items-center gap-1">
              <span className="min-w-0 break-keep select-text">{r.value}</span>
              <CopyButton label={`${r.name} 복사`} onClick={() => copy(r.value, r.done)} />
            </dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

function CopyButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} title={label} className="shrink-0 cursor-pointer rounded-md p-1 text-neutral-400 hover:bg-neutral-500/10 hover:text-neutral-700 dark:hover:text-neutral-100">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <rect x="9" y="9" width="12" height="12" rx="2" />
        <path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1" />
      </svg>
    </button>
  )
}
