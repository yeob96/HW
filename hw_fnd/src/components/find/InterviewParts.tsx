import { type ReactNode, useId, useState } from 'react'
import { type Place, searchPlaces } from '../../api/client'
import { spotAt } from '../../api/platform'
import { formatWon } from '../../utils/format'
import { shortWon } from '../../utils/wish'
import { useLoad } from '../../utils/useLoad'
import { useSigungu } from '../../utils/useSigungu'
import { sidoShort, sortSido } from '../../utils/regionMatch'
import { mutedText, smallButton } from '../platform/styles'

/** 인터뷰의 칸들 — 손가락으로도 누르기 쉽게 크고, 되도록 치지 않고 누르기만 하게 */

export function Question({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  const id = useId()
  return (
    <section role="group" aria-labelledby={id}>
      <h3 id={id} className="text-sm font-semibold">
        {label}
        {hint && <span className={`ml-1.5 font-normal ${mutedText}`}>{hint}</span>}
      </h3>
      <div className="mt-2">{children}</div>
    </section>
  )
}

export function Choice({ on, onClick, sub, mark, children }: { on: boolean; onClick: () => void; /** 아래 작은 글 */ sub?: string; /** 고른 차례 */ mark?: number | null; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl ${mark == null ? 'justify-center' : 'justify-start'} border px-4 py-2 text-sm transition-[border-color,background-color,scale] active:scale-[0.97] ${
        on ? 'border-orange-500 bg-orange-500/10 font-semibold text-orange-700 dark:text-orange-400' : 'border-neutral-200 text-neutral-700 hover:border-neutral-400 dark:border-neutral-700 dark:text-neutral-200 dark:hover:border-neutral-500'
      }`}
    >
      {mark != null && <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${mark ? 'bg-orange-500 text-white' : 'border border-neutral-300 dark:border-neutral-600'}`}>{mark || ''}</span>}
      <span>
        {children}
        {sub && <span className={`block text-[11px] font-normal ${on ? '' : 'text-neutral-500 dark:text-neutral-400'}`}>{sub}</span>}
      </span>
    </button>
  )
}
export const Choices = ({ children }: { children: ReactNode }) => <div className="flex flex-wrap gap-2">{children}</div>

const input =
  'h-12 w-full rounded-xl border border-neutral-300 bg-white px-4 text-base text-neutral-900 placeholder:text-neutral-400 focus:border-orange-500 focus:outline-none dark:border-neutral-600 dark:bg-neutral-950 dark:text-neutral-100'

/** 장소·주소 하나 — 이름으로 찾아 고르고, 고르면 접힌다 */
export function PlacePick({ label, placeholder, picked, onPick, here = false }: { label: string; placeholder: string; picked: { name: string; address: string | null } | null; onPick: (place: Place | null) => void; /** '지금 위치로' 단추 */ here?: boolean }) {
  const [q, setQ] = useState('')
  const [finding, setFinding] = useState(false)
  const [warn, setWarn] = useState<string | null>(null)
  const word = q.trim()
  const found = useLoad(word.length >= 2 ? word : null, (signal) => searchPlaces(word, signal), 250)
  if (picked) {
    return (
      <div className="flex min-h-12 items-center gap-3 rounded-xl border border-orange-500/50 bg-orange-500/10 px-4 py-2">
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold">{picked.name}</span>
          {picked.address && picked.address !== picked.name && <span className={`block truncate ${mutedText}`}>{picked.address}</span>}
        </span>
        <button type="button" className={smallButton} onClick={() => onPick(null)}>
          바꾸기
        </button>
      </div>
    )
  }
  const pick = (place: Place) => {
    setQ('')
    setWarn(null)
    onPick(place)
  }
  const locate = () => {
    if (!navigator.geolocation) {
      setWarn('이 브라우저에서는 위치를 알 수 없어요. 주소로 찾아 주세요.')
      return
    }
    setFinding(true)
    setWarn(null)
    navigator.geolocation.getCurrentPosition(
      ({ coords }) =>
        spotAt(coords.latitude, coords.longitude)
          .then((s) => pick({ name: s.name ?? s.road ?? s.jibun ?? '지금 위치', address: s.road ?? s.jibun ?? '', lat: s.lat, lng: s.lng }))
          .catch(() => setWarn('주소를 찾지 못했어요. 주소로 찾아 주세요.'))
          .finally(() => setFinding(false)),
      () => {
        setFinding(false)
        setWarn('위치를 받지 못했어요. 주소로 찾아 주세요.')
      },
      { timeout: 10_000, maximumAge: 600_000 },
    )
  }
  const places = word.length >= 2 ? (found.data ?? []).slice(0, 6) : []
  return (
    <div>
      <div className="flex gap-2">
        <input type="search" className={input} value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} aria-label={label} autoComplete="off" />
        {here && (
          <button type="button" onClick={locate} disabled={finding} className="h-12 shrink-0 cursor-pointer rounded-xl border border-neutral-300 px-3 text-sm whitespace-nowrap hover:border-neutral-500 disabled:opacity-60 dark:border-neutral-600">
            {finding ? '찾는 중…' : '지금 위치로'}
          </button>
        )}
      </div>
      {warn && (
        <p role="alert" className="mt-1.5 text-xs text-red-600 dark:text-red-400">
          {warn}
        </p>
      )}
      {word.length >= 2 && (
        <ul className="mt-1.5 overflow-hidden rounded-xl border border-neutral-200 dark:border-neutral-700" aria-label="찾은 곳">
          {places.length === 0 && <li className={`px-4 py-3 ${mutedText}`}>{found.loading ? '찾는 중…' : found.error != null ? '찾지 못했어요. 잠시 뒤 다시 해 주세요.' : '맞는 곳이 없어요. 조금 다르게 적어 보세요.'}</li>}
          {places.map((p) => (
            <li key={`${p.name}|${p.lat}|${p.lng}`}>
              <button type="button" onClick={() => pick(p)} className="block w-full cursor-pointer px-4 py-2.5 text-left hover:bg-neutral-500/10">
                <span className="block truncate text-sm font-medium">{p.name}</span>
                <span className={`block truncate ${mutedText}`}>{p.address}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

const MAN = 10_000
/** 금액 — 단추로 더하거나 만원 단위로 적는다 */
export function MoneyPick({ label, value, onChange, steps, placeholder = '없음' }: { label: string; value: number | null; onChange: (won: number | null) => void; /** 더하는 단추 (만원) */ steps: readonly number[]; placeholder?: string }) {
  return (
    <div>
      <div className="relative">
        <input
          inputMode="numeric"
          aria-label={`${label} (만원)`}
          className={`${input} pr-32 tabular-nums`}
          value={value == null ? '' : Math.round(value / MAN).toLocaleString()}
          placeholder={placeholder}
          maxLength={11}
          onChange={(e) => {
            const digits = e.target.value.replace(/\D/g, '')
            onChange(digits === '' ? null : Number(digits) * MAN)
          }}
        />
        <span className="pointer-events-none absolute inset-y-0 right-4 flex items-center text-sm text-neutral-500 dark:text-neutral-400">{value ? <b className="text-orange-600 dark:text-orange-400">{formatWon(value)}</b> : '만원'}</span>
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {steps.map((man) => (
          <button key={man} type="button" className={`${smallButton} h-9 rounded-full`} onClick={() => onChange((value ?? 0) + man * MAN)}>
            +{shortWon(man * MAN)}
          </button>
        ))}
        {value != null && (
          <button type="button" className="h-9 cursor-pointer px-2 text-xs text-neutral-500 hover:underline dark:text-neutral-400" onClick={() => onChange(null)}>
            지우기
          </button>
        )}
      </div>
    </div>
  )
}

/** 시군구 여러 곳 — 시도를 고르면 그 아래 시군구가 단추로. 이름으로 찾아도 된다. suggest 는 지금 사는 곳·다니는 곳이 있는 시군구 */
export function RegionPick({ value, onChange, max, suggest }: { value: string[]; onChange: (codes: string[]) => void; max: number; suggest: { code: string; why: string }[] }) {
  const { regions, tree, nameOf, error } = useSigungu()
  const [q, setQ] = useState('')
  const [sido, setSido] = useState<string | null>(null)
  const [full, setFull] = useState(false)
  const at = sido ?? (value[0] ? nameOf(value[0]).split(' ')[0] : '서울특별시')
  const word = q.trim().replace(/\s+/g, ' ')
  const shown = word ? regions.filter((r) => `${sidoShort(r.sido)} ${r.name}`.includes(word) || `${r.sido} ${r.name}`.includes(word)).slice(0, 40) : regions.filter((r) => r.sido === at)
  const toggle = (code: string) => {
    const on = value.includes(code)
    setFull(!on && value.length >= max)
    if (on) onChange(value.filter((c) => c !== code))
    else if (value.length < max) onChange([...value, code])
  }
  const more = suggest.filter((s) => !value.includes(s.code))
  return (
    <div className="space-y-3">
      <div className="flex min-h-11 flex-wrap items-center gap-1.5">
        {value.map((code) => (
          <button key={code} type="button" onClick={() => toggle(code)} aria-label={`${nameOf(code)} 빼기`} className="btn-accent inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full px-3.5 text-sm font-semibold">
            {nameOf(code).split(' ').slice(1).join(' ') || nameOf(code)}
            <span aria-hidden>×</span>
          </button>
        ))}
        {value.length === 0 && more.length === 0 && <span className={mutedText}>아래에서 {max}곳까지 골라 주세요</span>}
        {value.length < max &&
          more.map((s) => (
            <button key={s.code} type="button" onClick={() => toggle(s.code)} className="inline-flex h-9 cursor-pointer items-center gap-1 rounded-full border border-dashed border-orange-500/70 px-3.5 text-sm text-orange-700 hover:bg-orange-500/10 dark:text-orange-400">
              + {nameOf(s.code).split(' ').slice(1).join(' ')} <span className="text-xs opacity-75">{s.why}</span>
            </button>
          ))}
      </div>
      {full && (
        <p role="alert" className="text-xs text-red-600 dark:text-red-400">
          {max}곳까지 고를 수 있어요. 하나를 빼고 골라 주세요.
        </p>
      )}
      {error != null && <p className="text-xs text-red-600 dark:text-red-400">지역 목록을 불러오지 못했어요. 잠시 뒤 다시 열어 주세요.</p>}
      <input type="search" className={input} value={q} onChange={(e) => setQ(e.target.value)} placeholder="시·군·구 이름 (예: 송파, 분당)" aria-label="지역 이름" autoComplete="off" />
      {!word && (
        <div role="radiogroup" aria-label="시도" className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1 [scrollbar-width:none] sm:flex-wrap">
          {sortSido(Object.keys(tree)).map((s) => (
            <button
              key={s}
              type="button"
              role="radio"
              aria-checked={s === at}
              onClick={() => setSido(s)}
              className={`h-9 shrink-0 cursor-pointer rounded-lg px-3 text-sm transition-colors ${s === at ? 'bg-neutral-800 font-semibold text-white dark:bg-neutral-200 dark:text-neutral-900' : 'text-neutral-600 hover:bg-neutral-500/10 dark:text-neutral-300'}`}
            >
              {sidoShort(s)}
            </button>
          ))}
        </div>
      )}
      <Choices>
        {shown.map((r) => (
          <Choice key={r.code} on={value.includes(r.code)} onClick={() => toggle(r.code)}>
            {word ? `${sidoShort(r.sido)} ${r.name}` : r.name}
          </Choice>
        ))}
        {word && shown.length === 0 && <p className={mutedText}>맞는 곳이 없어요.</p>}
      </Choices>
    </div>
  )
}
