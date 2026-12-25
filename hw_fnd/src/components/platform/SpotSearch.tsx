import { useState } from 'react'
import { type Spot, searchSpots } from '../../api/platform'
import { useLoad } from '../../utils/useLoad'
import { fieldClass } from '../RegionMultiPicker'
import { mutedText } from './styles'

/** 주소·건물 이름을 치면 아래에 맞는 곳을 보이는 입력칸. 친 글자를 그대로 두어도 된다 */
export function SpotSearch({
  value,
  onType,
  onPick,
  required,
  label = '주소',
}: {
  value: string | null
  onType: (text: string | null) => void
  onPick: (spot: Spot) => void
  required?: boolean
  label?: string
}) {
  /** 직접 친 뒤에만 목록을 연다 — 고르거나 불러온 주소 아래에는 뜨지 않게 */
  const [open, setOpen] = useState(false)
  const word = (value ?? '').trim()
  const searching = open && word.length >= 2
  const { data, error, loading } = useLoad(searching ? word : null, (signal) => searchSpots(word, signal), 300)
  const pick = (spot: Spot) => {
    setOpen(false)
    onPick(spot)
  }
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-1">
      <input
        className={`${fieldClass} w-full`}
        value={value ?? ''}
        placeholder="주소나 건물 이름 (예: 역삼동 737)"
        aria-label={label}
        maxLength={200}
        required={required}
        autoComplete="off"
        onChange={(e) => {
          setOpen(true)
          onType(e.target.value === '' ? null : e.target.value)
        }}
        onKeyDown={(e) => {
          if (!searching) return
          // 고르기 전의 Enter 로 저장되지 않게, Esc 는 목록만 접는다
          if (e.key === 'Enter') e.preventDefault()
          if (e.key === 'Escape') {
            e.stopPropagation()
            setOpen(false)
          }
        }}
      />
      {searching && (
        <ul className="max-h-60 overflow-y-auto rounded-lg border border-neutral-200 bg-white dark:border-neutral-700 dark:bg-neutral-900">
          {loading && <li className={`px-3 py-2 ${mutedText}`}>찾는 중…</li>}
          {!loading && error != null && <li className="px-3 py-2 text-xs text-red-600 dark:text-red-400">주소를 찾지 못했어요. 잠시 뒤 다시 해 주세요.</li>}
          {!loading && error == null && data?.length === 0 && <li className={`px-3 py-2 ${mutedText}`}>맞는 곳이 없어요. 동 이름과 번지까지 적어 보세요.</li>}
          {!loading &&
            error == null &&
            data?.map((s) => (
              <li key={`${s.jibun}-${s.road}`}>
                <button type="button" className="block w-full cursor-pointer px-3 py-2 text-left text-sm hover:bg-neutral-500/10" onClick={() => pick(s)}>
                  <span className="font-medium">{s.name ?? s.road ?? s.jibun}</span>
                  <span className={`block ${mutedText}`}>{[s.name ? (s.road ?? s.jibun) : null, s.road && s.jibun ? `지번 ${s.jibun}` : null].filter(Boolean).join(' · ')}</span>
                </button>
              </li>
            ))}
        </ul>
      )}
    </div>
  )
}
