import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { type Place, searchPlaces } from '../api/client'
import { useAuthStore } from '../store/authStore'
import { rememberWorkplace, useWorkplace } from '../store/workplaceStore'
import { useLoad } from '../utils/useLoad'

/**
 * 다니는 곳 고르기 창 — 회사·건물 이름이나 주소로 찾아 하나 고르고 '저장하기'. 로그인하지 않아도 된다 (이 브라우저에만 저장).
 * 위치 크게 보기 창(z-900) 위, 로그인 창(z-1000) 아래. Esc 는 이 창만 닫는다
 */
export function WorkplaceModal({
  onClose,
}: {
  onClose: () => void
}) {
  const guest = useAuthStore((s) => s.me == null)
  const current = useWorkplace()
  const [query, setQuery] = useState('')
  const [picked, setPicked] = useState<Place | null>(null)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const q = query.trim()
  const found = useLoad(q.length >= 2 ? q : null, (signal) => searchPlaces(q, signal), 300)
  const places = q.length >= 2 ? (found.data ?? []).slice(0, 8) : []

  useEffect(() => {
    // 캡처 단계에서 먼저 받아 막는다 — 뒤의 크게 보기 창까지 Esc 로 닫히지 않게
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      onClose()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onClose])

  const save = async (place: Place | null = picked) => {
    if (!place) return
    setSaving(true)
    setMessage(null)
    const res = await rememberWorkplace({ name: place.name, address: place.address, lat: place.lat, lng: place.lng })
    setSaving(false)
    if (res.ok) onClose()
    else setMessage(res.error)
  }

  const remove = async () => {
    setSaving(true)
    const res = await rememberWorkplace(null)
    setSaving(false)
    if (res.ok) onClose()
    else setMessage(res.error)
  }

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="다니는 곳 정하기"
      className="fixed inset-0 z-[950] flex items-center justify-center bg-black/50 p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[80vh] w-full max-w-md flex-col rounded-2xl border border-neutral-200 bg-white p-5 shadow-2xl dark:border-neutral-800 dark:bg-neutral-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start gap-3">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-50">{current ? '다니는 곳 바꾸기' : '매일 어디로 다니세요?'}</h2>
            <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
              {current ? `지금: ${current.name || current.address || '다니는 곳'}` : '한 번만 정하면 집마다 자차·대중교통으로 얼마나 걸리는지 바로 보여 드려요.'}
              {guest && <span className="block">로그인하기 전에는 이 브라우저에만 저장돼요.</span>}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="닫기"
            className="ml-auto flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>

        <input
          type="search"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setPicked(null)
          }}
          placeholder="회사·학교·학원 이름이나 주소 (예: 판교역)"
          aria-label="다니는 곳 주소 검색"
          autoFocus
          disabled={saving}
          className="mt-4 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 placeholder:text-neutral-400 focus:border-orange-500 focus:outline-none dark:border-neutral-600 dark:bg-neutral-950 dark:text-neutral-100"
        />

        <ul className="mt-2 min-h-24 flex-1 overflow-y-auto" role="listbox" aria-label="검색 결과">
          {q.length < 2 && <li className="px-1 py-2 text-xs text-neutral-400">두 글자 이상 입력하면 찾아 드려요.</li>}
          {q.length >= 2 && found.loading && places.length === 0 && <li className="px-1 py-2 text-xs text-neutral-400">찾는 중…</li>}
          {q.length >= 2 && !found.loading && !found.error && places.length === 0 && (
            <li className="px-1 py-2 text-xs text-neutral-400">검색 결과가 없어요.</li>
          )}
          {found.error != null && q.length >= 2 && <li className="px-1 py-2 text-xs text-red-600">검색하지 못했어요.</li>}
          {places.map((p) => {
            const selected = picked === p
            return (
              <li key={`${p.name}|${p.lat}|${p.lng}`} role="option" aria-selected={selected}>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setPicked(p)}
                  onDoubleClick={() => void save(p)}
                  className={`w-full cursor-pointer rounded-lg border px-2.5 py-2 text-left transition-colors ${
                    selected
                      ? 'border-orange-500 bg-orange-50 dark:bg-orange-500/10'
                      : 'border-transparent hover:bg-neutral-100 dark:hover:bg-neutral-800'
                  }`}
                >
                  <span className="block truncate text-sm text-neutral-900 dark:text-neutral-100">{p.name}</span>
                  <span className="block truncate text-[11px] text-neutral-500 dark:text-neutral-400">{p.address}</span>
                </button>
              </li>
            )
          })}
        </ul>

        {message && <p className="mt-2 text-xs text-red-600">{message}</p>}

        <div className="mt-4 flex items-center gap-2">
          {current && (
            <button type="button" onClick={remove} disabled={saving} className="cursor-pointer text-xs text-neutral-400 hover:text-red-600 hover:underline">
              다니는 곳 지우기
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="ml-auto cursor-pointer rounded-lg px-3 py-2 text-sm text-neutral-600 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800"
          >
            취소
          </button>
          <button
            type="button"
            onClick={() => void save()}
            disabled={!picked || saving}
            className="cursor-pointer rounded-lg bg-orange-500 px-4 py-2 text-sm font-semibold text-white hover:bg-orange-600 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {saving ? '저장 중…' : '저장하기'}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
