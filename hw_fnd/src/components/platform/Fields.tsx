import { type ReactNode, useState } from 'react'
import type { ComplexHit } from '../../api/platform'
import { searchComplexes } from '../../api/platform'
import { formatWon } from '../../utils/format'
import { useLoad } from '../../utils/useLoad'
import { useSigungu } from '../../utils/useSigungu'
import { RegionMultiPicker, fieldClass } from '../RegionMultiPicker'
import { mutedText, smallButton } from './styles'

/** 입력칸 하나 — 위에 이름, 아래에 도움말 */
export function Field({ label, required, hint, wide, children }: { label: string; required?: boolean; hint?: ReactNode; wide?: boolean; children: ReactNode }) {
  return (
    <label className={`flex min-w-0 flex-col gap-1 ${wide ? 'sm:col-span-2' : ''}`}>
      <span className="text-xs font-semibold text-neutral-500 dark:text-neutral-400">
        {label}
        {required && <span className="ml-0.5 text-orange-600 dark:text-orange-400">*</span>}
      </span>
      {children}
      {hint && <span className={`break-keep ${mutedText}`}>{hint}</span>}
    </label>
  )
}

/** 버튼 여러 개로 이뤄진 칸 — label 로 감싸면 이름을 눌렀을 때 첫 버튼이 눌리므로 따로 둔다 */
export function FieldGroup({ label, required, hint, children }: { label: string; required?: boolean; hint?: ReactNode; children: ReactNode }) {
  return (
    <div role="group" aria-label={label} className="flex min-w-0 flex-col gap-1 sm:col-span-2">
      <span className="text-xs font-semibold text-neutral-500 dark:text-neutral-400">
        {label}
        {required && <span className="ml-0.5 text-orange-600 dark:text-orange-400">*</span>}
      </span>
      {children}
      {hint && <span className={`break-keep ${mutedText}`}>{hint}</span>}
    </div>
  )
}

/** 칸 묶음의 이름 — 길게 이어진 칸들을 끊어 읽게 */
export function FormGroup({ children }: { children: ReactNode }) {
  return <h3 className="mt-2 border-t border-neutral-100 pt-4 text-sm font-semibold sm:col-span-2 dark:border-neutral-800">{children}</h3>
}

export function TextField({
  label,
  value,
  onChange,
  required,
  hint,
  wide,
  placeholder,
  maxLength,
  type = 'text',
  max,
  min,
}: {
  label: string
  value: string | null
  onChange: (v: string | null) => void
  required?: boolean
  hint?: ReactNode
  wide?: boolean
  placeholder?: string
  maxLength?: number
  type?: 'text' | 'date' | 'datetime-local' | 'tel'
  max?: string
  min?: string
}) {
  return (
    <Field label={label} required={required} hint={hint} wide={wide}>
      <input
        type={type}
        className={`${fieldClass} w-full`}
        value={value ?? ''}
        placeholder={placeholder}
        maxLength={maxLength}
        max={max}
        min={min}
        required={required}
        onChange={(e) => onChange(e.target.value === '' ? null : e.target.value)}
      />
    </Field>
  )
}

export function TextAreaField({
  label,
  value,
  onChange,
  placeholder,
  maxLength,
  rows = 4,
}: {
  label: string
  value: string | null
  onChange: (v: string | null) => void
  placeholder?: string
  maxLength?: number
  rows?: number
}) {
  return (
    <Field label={label} wide>
      <textarea
        className={`${fieldClass} h-auto w-full py-2 leading-relaxed`}
        rows={rows}
        value={value ?? ''}
        placeholder={placeholder}
        maxLength={maxLength}
        onChange={(e) => onChange(e.target.value === '' ? null : e.target.value)}
      />
    </Field>
  )
}

export function SelectField<T extends string>({
  label,
  value,
  onChange,
  options,
  empty,
  required,
}: {
  label: string
  value: T | null
  onChange: (v: T | null) => void
  options: Record<T, string>
  /** 비울 수 있을 때 그 이름 (예: 상관없음) */
  empty?: string
  required?: boolean
}) {
  return (
    <Field label={label} required={required}>
      <select className={`${fieldClass} w-full`} value={value ?? ''} onChange={(e) => onChange(e.target.value === '' ? null : (e.target.value as T))}>
        {empty != null && <option value="">{empty}</option>}
        {(Object.entries(options) as [T, string][]).map(([k, v]) => (
          <option key={k} value={k}>
            {v}
          </option>
        ))}
      </select>
    </Field>
  )
}

/** 숫자칸. 치는 동안의 글자("3." 등)는 여기서 들고 있고, 숫자로 읽힐 때만 밖으로 알린다 */
export function NumberField({
  label,
  value,
  onChange,
  required,
  hint,
  unit,
  scale = 1,
  integer,
  bare,
}: {
  label: string
  value: number | null
  onChange: (v: number | null) => void
  required?: boolean
  hint?: ReactNode
  unit?: string
  /** 화면의 1 이 실제 값으로 얼마인지 — 만원 단위로 받으면 10000 */
  scale?: number
  integer?: boolean
  /** 표 안의 칸 — 이름은 읽어 주기만 한다 */
  bare?: boolean
}) {
  const shown = value == null ? '' : String(Number((value / scale).toFixed(4)))
  const [draft, setDraft] = useState<string | null>(null)
  // 밖에서 값이 바뀌면(불러오기·초기화) 치던 글자를 버린다
  const text = draft != null && toValue(draft, scale, integer) === value ? draft : shown
  const input = (
      <span className="relative block">
        <input
          inputMode={integer ? 'numeric' : 'decimal'}
          aria-label={bare ? label : undefined}
          className={`${fieldClass} w-full tabular-nums ${unit ? 'pr-12' : ''}`}
          value={text}
          required={required}
          onChange={(e) => {
            const next = e.target.value.replaceAll(',', '').trim()
            if (!/^-?\d*\.?\d*$/.test(next)) return
            setDraft(next)
            onChange(toValue(next, scale, integer))
          }}
          onBlur={() => setDraft(null)}
        />
        {unit && <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-xs text-neutral-400">{unit}</span>}
      </span>
  )
  if (bare) return input
  return (
    <Field label={label} required={required} hint={hint}>
      {input}
    </Field>
  )
}

function toValue(text: string, scale: number, integer?: boolean): number | null {
  if (text === '' || text === '-' || text === '.') return null
  const n = Number(text)
  if (!Number.isFinite(n)) return null
  return integer || scale !== 1 ? Math.round(n * scale) : n
}

/** 금액칸 — 만원으로 적고, 아래에 읽기 쉬운 금액을 보인다 */
export function MoneyField({ label, value, onChange, required, hint }: { label: string; value: number | null; onChange: (v: number | null) => void; required?: boolean; hint?: ReactNode }) {
  return <NumberField label={label} value={value} onChange={onChange} required={required} unit="만원" scale={10_000} hint={value != null && value > 0 ? formatWon(value) : hint} />
}

/** 시군구 여러 곳 고르기 — 값은 시군구코드 */
export function SigunguField({ label, value, onChange, max, required, hint, noneLabel }: { label: string; value: string[]; onChange: (codes: string[]) => void; max: number; required?: boolean; hint?: string; noneLabel?: string }) {
  const { tree, pathOf, codesOf, error } = useSigungu()
  const [warn, setWarn] = useState<string | null>(null)
  return (
    <FieldGroup label={label} required={required} hint={warn ?? (error ? '지역 목록을 불러오지 못했어요. 잠시 뒤 다시 열어 주세요.' : hint)}>
      <RegionMultiPicker
        regions={tree}
        depth={2}
        value={value.map(pathOf).filter((p) => p != null)}
        emptyHint={`시군구를 ${max}곳까지 고를 수 있어요`}
        noneLabel={noneLabel ?? (required ? '골라 주세요' : undefined)}
        onChange={(paths) => {
          const codes = [...new Set(paths.flatMap(codesOf))]
          if (codes.length > max) {
            setWarn(`시군구는 ${max}곳까지 고를 수 있어요. 시도를 통째로 고르지 말고 시군구로 골라 주세요.`)
            return
          }
          setWarn(null)
          onChange(codes)
        }}
      />
    </FieldGroup>
  )
}

/** 아파트 단지 이름으로 찾아 고르기. 고르면 주소·연식·시세가 단지에서 채워진다 */
export function ComplexField({ picked, onPick }: { picked: { id: string; name: string } | null; onPick: (hit: ComplexHit | null) => void }) {
  const [q, setQ] = useState('')
  const word = q.trim()
  const { data, error, loading } = useLoad(!picked && word.length >= 2 ? word : null, (signal) => searchComplexes(word, null, signal), 300)
  if (picked) {
    return (
      <FieldGroup label="아파트 단지">
        <div className="flex h-10 items-center gap-2 rounded-lg border border-orange-300 bg-orange-50 px-3 text-sm dark:border-orange-500/50 dark:bg-orange-500/10">
          <span className="min-w-0 flex-1 truncate font-medium">{picked.name}</span>
          <button type="button" className={`${smallButton} h-7`} onClick={() => onPick(null)}>
            바꾸기
          </button>
        </div>
      </FieldGroup>
    )
  }
  return (
    <FieldGroup label="아파트 단지" hint="단지를 고르면 주소와 실거래 시세가 이어져요. 목록에 없으면 비워 두고 주소를 적어 주세요.">
      <input className={`${fieldClass} w-full`} value={q} placeholder="단지 이름 두 글자 이상" aria-label="단지 이름" onChange={(e) => setQ(e.target.value)} />
      {word.length >= 2 && (
        <ul className="max-h-60 overflow-y-auto rounded-lg border border-neutral-200 dark:border-neutral-700">
          {loading && <li className={`px-3 py-2 ${mutedText}`}>찾는 중…</li>}
          {error != null && <li className="px-3 py-2 text-xs text-red-600 dark:text-red-400">단지를 찾지 못했어요. 잠시 뒤 다시 해 주세요.</li>}
          {!loading && error == null && data?.length === 0 && <li className={`px-3 py-2 ${mutedText}`}>받아 둔 단지 가운데 맞는 곳이 없어요.</li>}
          {!loading &&
            data?.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  className="block w-full cursor-pointer px-3 py-2 text-left text-sm hover:bg-neutral-50 dark:hover:bg-neutral-800"
                  onClick={() => {
                    onPick(c)
                    setQ('')
                  }}
                >
                  <span className="font-medium">{c.aptNm}</span>
                  <span className={`ml-2 ${mutedText}`}>
                    {c.sggName} {c.umdNm} {c.jibun ?? ''} {c.buildYear ? `· ${c.buildYear}년` : ''}
                  </span>
                </button>
              </li>
            ))}
        </ul>
      )}
    </FieldGroup>
  )
}
