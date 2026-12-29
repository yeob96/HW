import { useState } from 'react'
import { type PresaleType, fetchPresaleNotice } from '../../api/client'
import { type InterestMode, type PaymentKind, type PresaleInput, type PresaleNoticeHit, type PresalePaymentInput, type PresaleRight, savePresale, searchPresaleNotices } from '../../api/platform'
import { formatManwon, formatWon } from '../../utils/format'
import { INTEREST_LABEL, USUAL_PLAN, buildSchedule, paymentLabels, scheduleGap, typeName } from '../../utils/presaleRight'
import { useAction } from '../../utils/useAction'
import { useLoad } from '../../utils/useLoad'
import { fieldClass } from '../RegionMultiPicker'
import { FieldGroup, FormGroup, MoneyField, NumberField, SelectField, TextAreaField, TextField } from './Fields'
import { ErrorLine } from './PageParts'
import { PlaceField } from './PlaceField'
import { cardBox, mutedText, plainButton, primaryButton, smallButton } from './styles'

const EMPTY: PresaleInput = {
  name: '',
  noticeNo: null,
  address: null,
  areaM2: null,
  unit: null,
  moveInOn: null,
  basePrice: null,
  optionPrice: null,
  premium: null,
  loanRate: null,
  interestMode: 'DEFERRED',
  manualValue: null,
  memo: null,
  payments: [],
}

const KINDS: Record<PaymentKind, string> = { CONTRACT: '계약금', MIDDLE: '중도금', BALANCE: '잔금', OPTION: '옵션비' }

function inputOf(r: PresaleRight): PresaleInput {
  const { id: _id, lawdCd: _lawdCd, lat: _lat, lng: _lng, approxLocation: _approx, payments, ...input } = r
  return { ...input, optionPrice: r.optionPrice || null, premium: r.premium || null, payments: payments.map(({ kind, dueOn, amount, loan }) => ({ kind, dueOn, amount, loan })) }
}

/** 분양권 적기·고치기 — 청약홈 공고에서 단지와 주택형을 고르면 주소·면적·분양가·입주 예정일이, 계약일을 적으면 내는 일정이 채워진다 */
export function PresaleForm({ right, onSaved, onCancel }: { right: PresaleRight | null; onSaved: () => void; onCancel: () => void }) {
  const [form, setForm] = useState<PresaleInput>(() => (right ? inputOf(right) : EMPTY))
  const [plan, setPlan] = useState({ ...USUAL_PLAN, contractOn: right?.payments.find((p) => p.kind === 'CONTRACT')?.dueOn ?? (null as string | null) })
  /** 손으로 고친 일정 — null 이면 위의 비율대로 따라간다 */
  const [edited, setEdited] = useState<PresalePaymentInput[] | null>(() => (right ? inputOf(right).payments : null))
  const { busy, error, run } = useAction()
  const set = (patch: Partial<PresaleInput>) => setForm((f) => ({ ...f, ...patch }))
  const rows = edited ?? buildSchedule({ ...plan, basePrice: form.basePrice, optionPrice: form.optionPrice, moveInOn: form.moveInOn })
  const gap = rows.length > 0 ? scheduleGap(rows, form.basePrice, form.optionPrice) : 0

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    // 날짜를 비워 둔 줄은 서버가 알려 준다
    if (await run(() => savePresale(right?.id ?? null, { ...form, payments: rows }))) onSaved()
  }

  return (
    <form onSubmit={submit} className={`${cardBox} space-y-4`} aria-label={right ? '분양권 고치기' : '분양권 적기'}>
      <h2 className="text-sm font-semibold">{right ? `${right.name} 고치기` : '분양권 적기'}</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <NoticeField picked={form.noticeNo ? { no: form.noticeNo, name: form.name } : null} area={form.areaM2} onChange={set} />
        <TextField label="단지 이름" value={form.name} onChange={(v) => set({ name: v ?? '' })} required maxLength={100} placeholder="예) ○○역 센트럴자이" />
        <TextField label="동·호" value={form.unit} onChange={(v) => set({ unit: v })} maxLength={40} placeholder="예) 103동 1502호" />
        <PlaceField apartment={false} complex={null} address={form.address} required onChange={(p) => p.address !== undefined && set({ address: p.address })} />
        <NumberField label="전용면적" value={form.areaM2} onChange={(v) => set({ areaM2: v })} unit="㎡" required />
        <TextField label="입주 예정일" type="date" value={form.moveInOn} onChange={(v) => set({ moveInOn: v })} required hint="달만 알면 그 달 1일로 적어 주세요." />
        <MoneyField label="분양가" value={form.basePrice} onChange={(v) => set({ basePrice: v })} required hint="계약서의 공급 금액 (옵션 빼고)" />
        <MoneyField label="옵션비" value={form.optionPrice} onChange={(v) => set({ optionPrice: v })} hint="발코니 확장·추가 선택품목" />
        <MoneyField label="사들일 때 준 웃돈" value={form.premium} onChange={(v) => set({ premium: v })} hint="분양권을 다른 사람에게서 샀을 때만" />
        <MoneyField label="지금 시세 (직접 적기)" value={form.manualValue} onChange={(v) => set({ manualValue: v })} hint="비워 두면 전매 실거래나 주변 새 아파트로 어림해요." />

        <FormGroup>중도금 대출</FormGroup>
        <SelectField<InterestMode> label="이자 내는 방식" value={form.interestMode} onChange={(v) => v && set({ interestMode: v })} options={INTEREST_LABEL} />
        <NumberField label="대출 금리" value={form.loanRate} onChange={(v) => set({ loanRate: v })} unit="%" hint={form.interestMode === 'FREE' ? '무이자면 비워 두어도 돼요.' : '변동금리면 지금 금리를 적어 주세요.'} />

        <FormGroup>내는 일정</FormGroup>
        {edited == null && (
          <>
            <TextField label="계약일" type="date" value={plan.contractOn} onChange={(v) => setPlan({ ...plan, contractOn: v })} />
            <NumberField label="계약금" value={plan.contractPct} onChange={(v) => setPlan({ ...plan, contractPct: v ?? 0 })} unit="%" />
            <NumberField label="중도금 (모두 더해)" value={plan.middlePct} onChange={(v) => setPlan({ ...plan, middlePct: v ?? 0 })} unit="%" />
            <div className="grid grid-cols-2 gap-3">
              {/* 표가 끝없이 길어지지 않게 */}
              <NumberField label="중도금 횟수" value={plan.middleCount} onChange={(v) => setPlan({ ...plan, middleCount: Math.min(20, Math.max(0, v ?? 0)) })} unit="번" integer />
              <NumberField label="대출로 내는 횟수" value={plan.loanCount} onChange={(v) => setPlan({ ...plan, loanCount: Math.max(0, v ?? 0) })} unit="번" integer />
            </div>
          </>
        )}
        <FieldGroup label={rows.length > 0 ? `계약서와 다른 날짜·금액은 바로 고쳐 주세요 (${rows.length}번)` : '일정'}>
          {rows.length > 0 ? (
            <Rows rows={rows} onChange={setEdited} />
          ) : (
            <p className={`rounded-lg border border-dashed border-neutral-300 px-3 py-4 text-center break-keep dark:border-neutral-700 ${mutedText}`}>분양가·입주 예정일·계약일을 적으면 계약금부터 잔금까지 채워 드려요.</p>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className={smallButton} onClick={() => setEdited([...rows, { kind: 'MIDDLE', dueOn: '', amount: 0, loan: 0 }])}>
              + 줄 더하기
            </button>
            {edited != null && (
              <button type="button" className={smallButton} onClick={() => setEdited(null)}>
                비율로 다시 채우기
              </button>
            )}
            {gap !== 0 && (
              <span className="text-xs break-keep text-red-600 dark:text-red-400">
                일정의 합이 분양가 + 옵션비보다 {formatWon(Math.abs(gap))} {gap > 0 ? '많아요' : '적어요'}.
              </span>
            )}
          </div>
        </FieldGroup>
        <TextAreaField label="메모" value={form.memo} onChange={(v) => set({ memo: v })} maxLength={500} rows={2} />
      </div>
      <ErrorLine error={error} />
      <div className="flex justify-end gap-2">
        <button type="button" className={plainButton} onClick={onCancel}>
          취소
        </button>
        <button type="submit" className={primaryButton} disabled={busy}>
          {busy ? '저장하는 중…' : '저장'}
        </button>
      </div>
    </form>
  )
}

function Rows({ rows, onChange }: { rows: PresalePaymentInput[]; onChange: (rows: PresalePaymentInput[]) => void }) {
  const names = paymentLabels(rows)
  const patch = (k: number, p: Partial<PresalePaymentInput>) => onChange(rows.map((r, i) => (i === k ? { ...r, ...p } : r)))
  return (
    <ul className="space-y-2">
      {rows.map((r, k) => (
        <li key={k} className="flex flex-wrap gap-1.5 rounded-lg border border-neutral-200 p-2 sm:grid sm:grid-cols-[8.5rem_9.5rem_1fr_1fr_2rem] sm:border-0 sm:p-0 dark:border-neutral-700">
          <select aria-label={`${names[k]} 갈래`} className={`${fieldClass} w-[7.5rem] sm:w-full`} value={r.kind} onChange={(e) => patch(k, { kind: e.target.value as PaymentKind })}>
            {(Object.entries(KINDS) as [PaymentKind, string][]).map(([key, text]) => (
              <option key={key} value={key}>
                {key === r.kind ? names[k] : text}
              </option>
            ))}
          </select>
          <input type="date" aria-label={`${names[k]} 내는 날`} required className={`${fieldClass} min-w-0 flex-1`} value={r.dueOn} onChange={(e) => patch(k, { dueOn: e.target.value })} />
          <button type="button" aria-label={`${names[k]} 줄 지우기`} title="줄 지우기" className="h-10 w-7 cursor-pointer rounded-lg text-sm text-neutral-400 hover:text-red-600 sm:order-last" onClick={() => onChange(rows.filter((_, i) => i !== k))}>
            ✕
          </button>
          <LabeledMoney label={`${names[k]} 금액`} short="금액" value={r.amount} onChange={(v) => patch(k, { amount: v, loan: r.loan === r.amount ? v : Math.min(r.loan, v) })} />
          <LabeledMoney label={`${names[k]} 가운데 대출`} short="대출" value={r.loan} onChange={(v) => patch(k, { loan: Math.min(v, r.amount) })} />
        </li>
      ))}
    </ul>
  )
}

function LabeledMoney({ label, short, value, onChange }: { label: string; short: string; value: number; onChange: (won: number) => void }) {
  return (
    <span className="flex w-[calc(50%-0.1875rem)] items-center gap-1.5 sm:w-auto">
      <span className={`shrink-0 ${mutedText}`} aria-hidden>
        {short}
      </span>
      <span className="min-w-0 flex-1">
        <NumberField bare label={label} value={value || null} onChange={(v) => onChange(v ?? 0)} unit="만원" scale={10_000} />
      </span>
    </span>
  )
}

/** 청약홈 공고에서 단지 찾기 — 고르면 주택형 단추가 나오고, 그것을 누르면 면적·분양가가 채워진다 */
function NoticeField({ picked, area, onChange }: { picked: { no: string; name: string } | null; area: number | null; onChange: (patch: Partial<PresaleInput>) => void }) {
  const [q, setQ] = useState('')
  const word = q.trim()
  const { data, error, loading } = useLoad(!picked && word.length >= 2 ? word : null, (signal) => searchPresaleNotices(word, signal), 300)
  const notice = useLoad(picked?.no ?? null, (signal) => fetchPresaleNotice(picked!.no, signal))
  const types = picked && !notice.loading && notice.data ? [...notice.data.types].sort((a, b) => a.area - b.area) : []

  const pick = (n: PresaleNoticeHit) => {
    setQ('')
    onChange({ noticeNo: n.no, name: n.name.slice(0, 100), address: n.address?.slice(0, 200) ?? null, ...(n.moveIn ? { moveInOn: `${n.moveIn}-01` } : {}) })
  }
  const pickType = (t: PresaleType) => onChange({ areaM2: t.area, ...(t.price ? { basePrice: t.price * 10_000 } : {}) })

  if (picked) {
    return (
      <FieldGroup label="분양 공고" hint={types.length > 0 ? '내 주택형을 누르면 면적과 분양가가 채워져요. 공고의 가장 높은 층 가격이라, 계약서를 보고 고쳐 주세요.' : undefined}>
        <div className="flex h-10 items-center gap-2 rounded-lg border border-orange-300 bg-orange-50 px-3 text-sm dark:border-orange-500/50 dark:bg-orange-500/10">
          <span className="min-w-0 flex-1 truncate font-medium">{notice.data?.name ?? picked.name}</span>
          <button type="button" className={`${smallButton} h-7`} onClick={() => onChange({ noticeNo: null })}>
            바꾸기
          </button>
        </div>
        {types.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {types.map((t) => {
              const on = area != null && Math.abs(t.area - area) < 0.005
              return (
                <button key={t.type} type="button" aria-pressed={on} className={`${smallButton} ${on ? 'border-orange-500! font-semibold text-orange-700!' : ''}`} onClick={() => pickType(t)}>
                  {typeName(t)}
                  {t.price ? ` · ${formatManwon(t.price)}` : ''}
                </button>
              )
            })}
          </div>
        )}
      </FieldGroup>
    )
  }
  return (
    <FieldGroup label="분양 공고에서 찾기" hint="2020년 2월부터의 서울·경기·인천 공고예요. 없으면 비워 두고 아래에 직접 적어 주세요.">
      <input className={`${fieldClass} w-full`} value={q} placeholder="단지 이름이나 동네 두 글자 이상" aria-label="분양 공고 찾기" onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()} />
      {word.length >= 2 && (
        <ul className="max-h-60 overflow-y-auto rounded-lg border border-neutral-200 dark:border-neutral-700">
          {loading && <li className={`px-3 py-2 ${mutedText}`}>찾는 중…</li>}
          {error != null && <li className="px-3 py-2 text-xs text-red-600 dark:text-red-400">공고를 찾지 못했어요. 잠시 뒤 다시 해 주세요.</li>}
          {!loading && error == null && data?.length === 0 && <li className={`px-3 py-2 ${mutedText}`}>맞는 공고가 없어요. 아래에 직접 적어 주세요.</li>}
          {!loading &&
            data?.map((n) => (
              <li key={n.no}>
                <button type="button" className="block w-full cursor-pointer px-3 py-2 text-left text-sm hover:bg-neutral-50 dark:hover:bg-neutral-800" onClick={() => pick(n)}>
                  <span className="font-medium">{n.name}</span>
                  <span className={`block ${mutedText}`}>{[n.address, n.moveIn && `${n.moveIn.replace('-', '.')} 입주`, n.households && `${n.households.toLocaleString()}세대`].filter(Boolean).join(' · ')}</span>
                </button>
              </li>
            ))}
        </ul>
      )}
    </FieldGroup>
  )
}
