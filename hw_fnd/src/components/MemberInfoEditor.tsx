import { type ReactNode, useEffect, useState } from 'react'
import {
  type Asset,
  type Basic,
  type Career,
  type Child,
  type Debt,
  type Education,
  type Family,
  type Household,
  type Housing,
  type Income,
  LABELS,
  type MemberInfo,
  type Section,
  type SectionBody,
  type Vehicle,
  type Welfare,
  type Work,
  type ApplySnapshot,
  consentMemberInfo,
  deleteApplySnapshot,
  getApplySnapshots,
  getMemberInfo,
  saveMemberInfo,
  withdrawMemberInfo,
} from '../api/memberInfo'
import { Link } from 'react-router-dom'
import { favoriteHref } from '../api/client'
import { useAuthStore } from '../store/authStore'

/**
 * 회원정보의 '청약·임대 정보' — 임대·분양 신청 자격을 볼 때 다시 쓰는 정보를 묶음별로 적고 고친다.
 * 저장은 묶음마다 (백엔드 PUT /api/auth/me/info/{묶음}). 모든 칸은 비워 둘 수 있다 — 공급 계층마다 필요한 정보가 달라서.
 * 임대·분양 탭의 "신청 가능한 공고만" 이 여기 적은 값을 불러다 쓴다 (utils/eligibility.ts profileFromInfo).
 */

const TABS: { key: Section; label: string }[] = [
  { key: 'basic', label: '기본정보' },
  { key: 'household', label: '가족·세대원' },
  { key: 'family', label: '혼인·자녀' },
  { key: 'career', label: '학력·직업' },
  { key: 'income', label: '소득' },
  { key: 'finance', label: '자산·부채' },
  { key: 'property', label: '자동차·주택' },
  { key: 'welfare', label: '청약·복지' },
]

const inputClass = 'w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm text-slate-900 outline-none focus:border-slate-400'

// ── 칸 정의: 한 칸이 무엇을 받는지 (화면은 이걸로 그린다)

type FieldType = 'text' | 'date' | 'bool' | 'won' | 'percent' | 'select' | 'owner'
interface Field<T> {
  key: keyof T & string
  label: string
  type: FieldType
  options?: Record<string, string>
  hint?: string
}

const f = <T,>(key: keyof T & string, label: string, type: FieldType, options?: Record<string, string>, hint?: string): Field<T> => ({ key, label, type, options, hint })

const HOUSEHOLD_FIELDS: Field<Household>[] = [
  f('label', '부르는 말', 'text', undefined, '예: 아버지 (이름은 적지 않아요)'),
  f('relation', '신청자와의 관계', 'select', LABELS.relation),
  f('birthDate', '생년월일', 'date'),
  f('sameHousehold', '주민등록상 같은 세대', 'bool'),
  f('separatedSpouse', '분리 배우자', 'bool', undefined, '배우자인데 주민등록이 따로'),
  f('foreigner', '외국인', 'bool'),
  f('alienRegistered', '외국인등록', 'bool'),
]
const CHILD_FIELDS: Field<Child>[] = [
  f('kind', '구분', 'select', LABELS.childKind),
  f('birthDate', '생년월일', 'date', undefined, '태아는 출산 예정일'),
  f('registered', '주민등록 등재', 'bool'),
  f('adoptedOn', '입양일', 'date'),
  f('pregnancyConfirmedOn', '임신 진단일', 'date', undefined, '태아일 때'),
]
const EDUCATION_FIELDS: Field<Education>[] = [
  f('schoolType', '학교 구분', 'select', LABELS.schoolType),
  f('schoolName', '학교명', 'text'),
  f('schoolRegion', '학교 소재지', 'text', undefined, '예: 서울특별시 성북구'),
  f('status', '상태', 'select', LABELS.schoolStatus),
  f('graduatedOn', '졸업일', 'date'),
  f('droppedOutOn', '중퇴일', 'date'),
]
const WORK_FIELDS: Field<Work>[] = [
  f('kind', '구분', 'select', LABELS.workKind),
  f('workplaceName', '직장·사업장명', 'text'),
  f('workplaceRegion', '소재지', 'text', undefined, '예: 경기도 성남시'),
  f('startedOn', '근무 시작일', 'date'),
  f('endedOn', '퇴직일', 'date', undefined, '지금 다니면 비워 두세요'),
  f('incomeEarning', '소득이 있는 업무', 'bool'),
  f('whileStudent', '재학 중 근무', 'bool', undefined, '대학·고등학교 재학 중'),
  f('military', '병역 이행 중 근무', 'bool'),
]
const INCOME_FIELDS: Field<Income>[] = [
  f('ownerId', '누구의 소득', 'owner'),
  f('kind', '소득 종류', 'select', LABELS.incomeKind),
  f('monthlyAmount', '월평균 금액', 'won'),
  f('active', '지금도 소득 활동 중', 'bool'),
  f('startedOn', '발생 시작', 'date'),
  f('endedOn', '발생 끝', 'date'),
  f('referenceDate', '확인 기준일', 'date'),
  f('proof', '증빙 있음', 'bool'),
]
const ASSET_FIELDS: Field<Asset>[] = [
  f('ownerId', '소유자', 'owner'),
  f('kind', '자산 종류', 'select', LABELS.assetKind),
  f('amount', '평가 금액', 'won'),
  f('referenceDate', '기준일', 'date'),
]
const DEBT_FIELDS: Field<Debt>[] = [
  f('ownerId', '누구의 부채', 'owner'),
  f('kind', '부채 종류', 'select', LABELS.debtKind),
  f('lender', '대출 기관', 'text'),
  f('balance', '잔액', 'won'),
  f('referenceDate', '기준일', 'date'),
]
const VEHICLE_FIELDS: Field<Vehicle>[] = [
  f('ownerId', '소유자', 'owner'),
  f('kind', '차량 종류', 'select', LABELS.vehicleKind),
  f('value', '차량 기준가액', 'won'),
  f('disabledUse', '장애인 사용 자동차', 'bool'),
  f('veteranUse', '국가유공자 보철용', 'bool'),
  f('lowEmissionSubsidy', '저공해차 보조금', 'won'),
]
const HOUSING_FIELDS: Field<Housing>[] = [
  f('ownerId', '소유자', 'owner'),
  f('kind', '구분', 'select', LABELS.holdingKind),
  f('houseType', '주택 유형', 'select', LABELS.houseType),
  f('sharePercent', '소유 지분', 'percent'),
  f('acquiredOn', '취득일', 'date'),
  f('disposedOn', '처분일', 'date', undefined, '아직 가지고 있으면 비워 두세요'),
  f('exceptionApplies', '무주택 인정 예외', 'bool'),
]

/** 목록에 새 항목 — 모든 칸 null */
function blank<T>(fields: Field<T>[]): T {
  return Object.fromEntries([['id', null], ...fields.map((x) => [x.key, null])]) as T
}

// ── 화면

export function MemberInfoEditor() {
  const [info, setInfo] = useState<MemberInfo | null>(null)
  const [error, setError] = useState('')
  const [tab, setTab] = useState<Section>('basic')

  useEffect(() => {
    let alive = true
    getMemberInfo()
      .then((i) => alive && setInfo(i))
      .catch(() => alive && setError('청약·임대 정보를 불러오지 못했어요.'))
    return () => {
      alive = false
    }
  }, [])

  if (error) return <p className="mt-6 text-sm text-red-500">{error}</p>
  if (!info) return <p className="mt-6 text-sm text-slate-400">불러오는 중…</p>
  if (!info.consented) return <ConsentBox onConsent={setInfo} />

  return (
    <div className="mt-6 space-y-4">
      <p className="text-xs leading-relaxed break-keep text-slate-500">
        임대·분양 공고의 <b>신청 가능한 공고만</b> 에서 불러다 쓰는 정보예요. 모르는 칸은 비워 두세요 — 공급 계층(청년·신혼부부·대학생 …)마다 보는 정보가 달라요. 최종 자격은 공고문에서 확인하세요.
      </p>
      {info.summary && <SummaryBox info={info} />}
      <div className="flex gap-1 overflow-x-auto border-b border-slate-200 [scrollbar-width:thin]" role="tablist" aria-label="청약·임대 정보 묶음">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            onClick={() => setTab(t.key)}
            className={`-mb-px shrink-0 cursor-pointer border-b-2 px-2.5 pb-2 text-sm whitespace-nowrap ${tab === t.key ? 'border-orange-600 font-semibold text-slate-900' : 'border-transparent text-slate-400 hover:text-slate-700'}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      {/* 저장할 때마다 새 값으로 다시 그린다 */}
      <SectionForm key={`${tab}-${info.updatedAt}`} section={tab} info={info} onSaved={setInfo} />
      <SnapshotList />
      <WithdrawLink onDone={setInfo} />
    </div>
  )
}

function ConsentBox({ onConsent }: { onConsent: (i: MemberInfo) => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  return (
    <div className="mt-6 space-y-3 rounded-lg border border-slate-200 p-4 text-sm">
      <p className="font-semibold text-slate-900">청약·임대 정보 수집·이용 동의</p>
      <ul className="list-disc space-y-1 pl-5 text-xs leading-relaxed break-keep text-slate-600">
        <li>목적: 임대·분양 공고에서 신청할 수 있는 공고를 골라 보여 주기 (참고용 판정)</li>
        <li>항목: 생년월일·혼인·세대원(관계·생년월일)·자녀·학력·근무이력·소득·자산·부채·자동차·주택 소유·청약통장·주거급여 — 적은 것만</li>
        <li>받지 않는 것: 주민등록번호, 가족 이름, 차량번호, 계좌번호</li>
        <li>보유: 동의를 거두거나 탈퇴할 때까지. 거두면 바로 모두 지워요. 열람·변경은 언제 무엇을 했는지만 기록해요</li>
      </ul>
      {error && <p className="text-xs text-red-500">{error}</p>}
      <button
        type="button"
        disabled={busy}
        onClick={async () => {
          setBusy(true)
          try {
            onConsent(await consentMemberInfo())
          } catch {
            setError('동의를 저장하지 못했어요. 잠시 뒤 다시 해 주세요.')
            setBusy(false)
          }
        }}
        className="w-full cursor-pointer rounded-lg bg-slate-900 py-2.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
      >
        동의하고 적기
      </button>
    </div>
  )
}

const won = (n: number) => (n >= 10000 ? `${Math.round(n / 10000).toLocaleString()}만 원` : `${n.toLocaleString()}원`)

function SummaryBox({ info }: { info: MemberInfo }) {
  const s = info.summary!
  const cells: [string, string][] = [
    ['가구원', `${s.householdSize}명`],
    ['세대 월소득', won(s.monthlyIncome)],
    ['자산', won(s.assets)],
    ['부채', won(s.debts)],
    ['자동차가액', won(s.vehicleValue)],
    ['가진 주택·분양권', `${s.holdings}건`],
  ]
  return (
    <div className="grid grid-cols-3 gap-2 rounded-lg bg-slate-50 p-3 text-xs sm:grid-cols-6">
      {cells.map(([k, v]) => (
        <div key={k} className="min-w-0">
          <p className="text-slate-400">{k}</p>
          <p className="truncate font-semibold text-slate-800">{v}</p>
        </div>
      ))}
    </div>
  )
}

/** 묶음 하나의 입력 칸 — 처음 값은 지금 저장된 값 */
function SectionForm({ section, info, onSaved }: { section: Section; info: MemberInfo; onSaved: (i: MemberInfo) => void }) {
  const [draft, setDraft] = useState<SectionBody[Section]>(() => initial(section, info))
  const [state, setState] = useState<{ busy: boolean; message: string; error: string }>({ busy: false, message: '', error: '' })
  const owners: Record<string, string> = { '': '본인' }
  for (const h of info.household) if (h.id) owners[h.id] = h.label || (h.relation ? LABELS.relation[h.relation] : '세대원')

  const refreshMe = useAuthStore((s) => s.refreshMe)
  const save = async () => {
    setState({ busy: true, message: '', error: '' })
    try {
      onSaved(await saveMemberInfo(section, draft))
      // 기본정보의 주소는 회원정보 주소와 같은 칸 — 회원정보 화면도 새 값으로
      if (section === 'basic') void refreshMe()
    } catch (e) {
      setState({ busy: false, message: '', error: e instanceof Error && e.message ? e.message : '저장하지 못했어요.' })
    }
  }
  // 묶음마다 모양이 달라 각자 그린다 — d 는 지금 묶음의 값
  const d = draft as never as Record<string, unknown>
  const set = (patch: Record<string, unknown>) => setDraft((p) => ({ ...(p as object), ...patch }) as SectionBody[Section])

  return (
    <div className="space-y-4">
      {section === 'basic' && (
        <FieldGrid<Basic>
          value={d as never}
          onChange={set}
          owners={owners}
          fields={[
            f('birthDate', '생년월일', 'date'),
            f('nationality', '국적', 'select', LABELS.nationality),
            f('address', '주민등록상 주소', 'text', undefined, '회원정보 주소와 같은 칸이에요'),
            f('moveInDate', '전입일 (거주 시작일)', 'date'),
            f('householdHead', '세대주', 'bool'),
          ]}
        />
      )}
      {section === 'household' && (
        <ItemList<Household> title="세대원" hint="본인은 빼고 적어 주세요. 소득·자산은 여기 저장한 세대원별로 나눠 적을 수 있어요." fields={HOUSEHOLD_FIELDS} items={d.members as Household[]} onChange={(members) => set({ members })} owners={owners} />
      )}
      {section === 'family' && (
        <>
          <FieldGrid<Family>
            value={d as never}
            onChange={set}
            owners={owners}
            fields={[
              f('maritalStatus', '혼인 여부', 'select', LABELS.marital),
              f('marriageDate', '혼인신고일', 'date'),
              f('remarried', '재혼', 'bool'),
              f('previousMarriageStart', '이전 혼인 시작', 'date'),
              f('previousMarriageEnd', '이전 혼인 끝', 'date'),
              f('plannedMarriageDate', '혼인 예정일 (예비 신혼부부)', 'date'),
              f('fianceBirthDate', '예비 배우자 생년월일', 'date'),
              f('singleParent', '한부모가족', 'bool'),
            ]}
          />
          <ItemList<Child> title="자녀" fields={CHILD_FIELDS} items={d.children as Child[]} onChange={(children) => set({ children })} owners={owners} />
        </>
      )}
      {section === 'career' && (
        <>
          <p className="text-xs text-slate-500">다니는 곳의 이름·주소는 이동 시간에 쓰는 회원정보의 &lsquo;다니는 곳&rsquo;을 그대로 써요. 여기에는 근무 이력을 적어 주세요 (사회초년생 근무기간 계산).</p>
          <FieldGrid<Career> value={d as never} onChange={set} owners={owners} fields={[f('jobSeekerBenefit', '구직급여 수급자격', 'bool'), f('artistCertified', '예술활동증명', 'bool')]} />
          <ItemList<Education> title="학력" fields={EDUCATION_FIELDS} items={d.educations as Education[]} onChange={(educations) => set({ educations })} owners={owners} />
          <ItemList<Work> title="근무 이력" fields={WORK_FIELDS} items={d.works as Work[]} onChange={(works) => set({ works })} owners={owners} />
        </>
      )}
      {section === 'income' && <ItemList<Income> title="소득" hint="세대원 소득도 적으면 세대 합계에 더해져요." fields={INCOME_FIELDS} items={d.incomes as Income[]} onChange={(incomes) => set({ incomes })} owners={owners} />}
      {section === 'finance' && (
        <>
          <ItemList<Asset> title="자산" fields={ASSET_FIELDS} items={d.assets as Asset[]} onChange={(assets) => set({ assets })} owners={owners} />
          <ItemList<Debt> title="부채" hint="공고마다 인정하는 부채가 달라 종류를 나눠 적어요." fields={DEBT_FIELDS} items={d.debts as Debt[]} onChange={(debts) => set({ debts })} owners={owners} />
        </>
      )}
      {section === 'property' && (
        <>
          <FieldGrid<{ householdHomeless: boolean | null }> value={d as never} onChange={set} owners={owners} fields={[f('householdHomeless', '세대 전원 무주택', 'bool', undefined, '주택·분양권·입주권이 아무에게도 없으면 예')]} />
          <ItemList<Housing> title="주택·분양권·입주권" fields={HOUSING_FIELDS} items={d.housings as Housing[]} onChange={(housings) => set({ housings })} owners={owners} />
          <ItemList<Vehicle> title="자동차" hint="차량번호는 받지 않아요." fields={VEHICLE_FIELDS} items={d.vehicles as Vehicle[]} onChange={(vehicles) => set({ vehicles })} owners={owners} />
        </>
      )}
      {section === 'welfare' && (
        <FieldGrid<Welfare>
          value={d as never}
          onChange={set}
          owners={owners}
          fields={[
            f('subscriptionAccount', '주택청약종합저축', 'bool'),
            f('subscriptionSince', '청약통장 가입일', 'date'),
            f('housingBenefit', '주거급여 수급', 'bool'),
            f('housingBenefitSince', '주거급여 수급 시작일', 'date'),
            f('publicRentalHistory', '공공임대 입주·예비입주 이력', 'select', LABELS.publicRental),
            f('subleaseRestricted', '불법 양도·전대로 입주 제한', 'bool'),
          ]}
        />
      )}
      <div className="flex items-center gap-3">
        <button type="button" disabled={state.busy} onClick={save} className="cursor-pointer rounded-lg bg-slate-900 px-5 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50">
          {state.busy ? '저장하는 중…' : '저장'}
        </button>
        {state.error && <p className="text-xs text-red-500">{state.error}</p>}
        {!state.error && info.updatedAt && <p className="text-xs text-slate-400">마지막 저장 {new Date(info.updatedAt).toLocaleString('ko-KR')}</p>}
      </div>
    </div>
  )
}

/** 저장된 내 정보에서 묶음 하나의 입력 값 */
function initial(section: Section, i: MemberInfo): SectionBody[Section] {
  switch (section) {
    case 'basic':
      return i.basic ?? { birthDate: null, nationality: null, address: null, moveInDate: null, householdHead: null }
    case 'household':
      return { members: i.household }
    case 'family':
      return i.family ?? ({ ...blankOf<Family>(['maritalStatus', 'marriageDate', 'remarried', 'previousMarriageStart', 'previousMarriageEnd', 'plannedMarriageDate', 'fianceBirthDate', 'singleParent']), children: [] } as Family)
    case 'career':
      return i.career ?? { jobSeekerBenefit: null, artistCertified: null, educations: [], works: [] }
    case 'income':
      return { incomes: i.incomes }
    case 'finance':
      return i.finance ?? { assets: [], debts: [] }
    case 'property':
      return i.property ?? { householdHomeless: null, vehicles: [], housings: [] }
    case 'welfare':
      return i.welfare ?? { housingBenefit: null, housingBenefitSince: null, subscriptionAccount: null, subscriptionSince: null, subleaseRestricted: null, publicRentalHistory: null }
  }
}

function blankOf<T>(keys: (keyof T & string)[]): Partial<T> {
  return Object.fromEntries(keys.map((k) => [k, null])) as Partial<T>
}

// ── 입력 부품

function FieldGrid<T>({ fields, value, onChange, owners }: { fields: Field<T>[]; value: T; onChange: (patch: Partial<T>) => void; owners: Record<string, string> }) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      {fields.map((x) => (
        <label key={x.key} className="block min-w-0">
          <span className="mb-1 block text-xs font-medium text-slate-600">{x.label}</span>
          <FieldInput field={x} value={(value as Record<string, unknown>)[x.key]} onChange={(v) => onChange({ [x.key]: v } as Partial<T>)} owners={owners} />
          {x.hint && <span className="mt-0.5 block text-[11px] text-slate-400">{x.hint}</span>}
        </label>
      ))}
    </div>
  )
}

function FieldInput<T>({ field, value, onChange, owners }: { field: Field<T>; value: unknown; onChange: (v: unknown) => void; owners: Record<string, string> }) {
  const empty = (s: string) => (s === '' ? null : s)
  switch (field.type) {
    case 'text':
      return <input className={inputClass} value={(value as string) ?? ''} onChange={(e) => onChange(empty(e.target.value))} />
    case 'date':
      return <input className={inputClass} type="date" min="1900-01-01" max="2100-12-31" value={(value as string) ?? ''} onChange={(e) => onChange(empty(e.target.value))} />
    case 'bool':
      return (
        <select className={inputClass} value={value == null ? '' : value ? 'y' : 'n'} onChange={(e) => onChange(e.target.value === '' ? null : e.target.value === 'y')}>
          <option value="">모름 · 안 적음</option>
          <option value="y">예</option>
          <option value="n">아니오</option>
        </select>
      )
    case 'select':
    case 'owner': {
      const options = field.type === 'owner' ? owners : (field.options ?? {})
      // 소유자는 본인('')이 기본
      const v = field.type === 'owner' ? ((value as string) ?? '') : ((value as string) ?? '')
      return (
        <select className={inputClass} value={v} onChange={(e) => onChange(empty(e.target.value))}>
          {field.type !== 'owner' && <option value="">고르기</option>}
          {Object.entries(options).map(([k, label]) => (
            <option key={k} value={k}>
              {label}
            </option>
          ))}
        </select>
      )
    }
    case 'won':
      // 만 원 단위로 받고 원으로 저장
      return (
        <div className="flex items-center gap-1.5">
          <input
            className={inputClass}
            type="number"
            min={0}
            inputMode="numeric"
            value={value == null ? '' : String((value as number) / 10000)}
            onChange={(e) => onChange(e.target.value === '' ? null : Math.round(Number(e.target.value) * 10000))}
          />
          <span className="shrink-0 text-xs text-slate-500">만 원</span>
        </div>
      )
    case 'percent':
      return (
        <div className="flex items-center gap-1.5">
          <input className={inputClass} type="number" min={0} max={100} value={(value as number) ?? ''} onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))} />
          <span className="shrink-0 text-xs text-slate-500">%</span>
        </div>
      )
  }
}

/** 여러 건 — 더하기·빼기. 30건까지 */
function ItemList<T>({ title, hint, fields, items, onChange, owners }: { title: string; hint?: string; fields: Field<T>[]; items: T[]; onChange: (items: T[]) => void; owners: Record<string, string> }) {
  return (
    <section className="space-y-2">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-900">
          {title} <span className="text-xs font-normal text-slate-400">{items.length}건</span>
        </h3>
        <button
          type="button"
          disabled={items.length >= 30}
          onClick={() => onChange([...items, blank(fields)])}
          className="cursor-pointer rounded-md border border-slate-200 px-2.5 py-1 text-xs text-slate-600 hover:border-slate-400 disabled:opacity-40"
        >
          + 더하기
        </button>
      </div>
      {hint && <p className="text-xs text-slate-400">{hint}</p>}
      {items.length === 0 && <p className="rounded-lg border border-dashed border-slate-200 py-4 text-center text-xs text-slate-400">아직 없어요</p>}
      {items.map((item, i) => (
        <ItemCard key={((item as Record<string, unknown>).id as string) ?? `new-${i}`} index={i} onRemove={() => onChange(items.filter((_, k) => k !== i))}>
          <FieldGrid<T> fields={fields} value={item} onChange={(patch) => onChange(items.map((x, k) => (k === i ? { ...x, ...patch } : x)))} owners={owners} />
        </ItemCard>
      ))}
    </section>
  )
}

function ItemCard({ index, onRemove, children }: { index: number; onRemove: () => void; children: ReactNode }) {
  return (
    <div className="rounded-lg border border-slate-200 p-3">
      <div className="mb-2 flex items-center justify-between text-xs text-slate-400">
        <span>#{index + 1}</span>
        <button type="button" onClick={onRemove} className="cursor-pointer text-slate-400 hover:text-red-500">
          빼기
        </button>
      </div>
      {children}
    </div>
  )
}

const VERDICT_TONE: Record<string, string> = {
  가능: 'bg-emerald-50 text-emerald-700',
  '확인 필요': 'bg-amber-50 text-amber-700',
  불가: 'bg-red-50 text-red-600',
}

/**
 * 신청 기록 — 공고 상세의 "판정 기록 남기기" 로 남긴 것. 공고·판정·이유와 남긴 때를 보여 주고 지울 수 있다.
 * 그때의 내 정보 사본(infoJson)은 목록에 오지 않는다 (백엔드가 빼서 준다)
 */
function SnapshotList() {
  const [items, setItems] = useState<ApplySnapshot[] | null>(null)
  const [error, setError] = useState('')
  const [open, setOpen] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    getApplySnapshots()
      .then((list) => alive && setItems(list))
      .catch(() => alive && setError('신청 기록을 불러오지 못했어요.'))
    return () => {
      alive = false
    }
  }, [])

  const remove = async (id: string) => {
    try {
      await deleteApplySnapshot(id)
      setItems((list) => list?.filter((x) => x.id !== id) ?? null)
    } catch {
      setError('기록을 지우지 못했어요.')
    }
  }

  return (
    <section className="space-y-2 border-t border-slate-100 pt-4" aria-label="신청 기록">
      <div className="flex items-baseline justify-between">
        <h2 className="text-sm font-semibold text-slate-800">신청 기록</h2>
        {items && items.length > 0 && <span className="text-xs text-slate-400">{items.length}건</span>}
      </div>
      {error && <p className="text-xs text-red-500">{error}</p>}
      {!items && !error && <p className="text-xs text-slate-400">불러오는 중…</p>}
      {items?.length === 0 && (
        <p className="text-xs break-keep text-slate-400">
          아직 없어요. 임대·분양 공고 상세에서 <b>판정 기록 남기기</b>를 누르면 그때의 내 정보와 판정이 여기에 남아요.
        </p>
      )}
      {items && items.length > 0 && (
        <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
          {items.map((s) => (
            <li key={s.id} className="px-3 py-2">
              <div className="flex items-center gap-2 text-sm">
                <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-500">{s.noticeType === 'RENTAL' ? '임대' : '분양'}</span>
                <Link to={favoriteHref(s.noticeType, s.noticeId)} className="min-w-0 truncate font-medium text-slate-800 hover:underline">
                  {s.noticeTitle ?? s.noticeId}
                </Link>
                {s.verdict && <span className={`shrink-0 rounded px-1.5 py-0.5 text-[11px] font-semibold ${VERDICT_TONE[s.verdict] ?? 'bg-slate-100 text-slate-600'}`}>{s.verdict}</span>}
                <span className="ml-auto shrink-0 text-xs text-slate-400">{new Date(s.createdAt).toLocaleDateString('ko-KR')}</span>
              </div>
              <div className="mt-1 flex gap-3 text-xs text-slate-400">
                {s.reasons.length > 0 && (
                  <button type="button" onClick={() => setOpen(open === s.id ? null : s.id)} className="cursor-pointer hover:text-slate-600" aria-expanded={open === s.id}>
                    {open === s.id ? '이유 접기' : `이유 ${s.reasons.length}개 보기`}
                  </button>
                )}
                <button type="button" onClick={() => remove(s.id)} className="cursor-pointer hover:text-red-500">
                  지우기
                </button>
              </div>
              {open === s.id && (
                <ul className="mt-1 list-disc space-y-0.5 pl-5 text-xs break-keep text-slate-600">
                  {s.reasons.map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function WithdrawLink({ onDone }: { onDone: (i: MemberInfo) => void }) {
  const [confirming, setConfirming] = useState(false)
  return (
    <div className="border-t border-slate-100 pt-3 text-xs text-slate-400">
      {!confirming ? (
        <button type="button" onClick={() => setConfirming(true)} className="cursor-pointer underline hover:text-red-500">
          동의 철회하고 청약·임대 정보 모두 지우기
        </button>
      ) : (
        <span className="flex flex-wrap items-center gap-2">
          청약·임대 정보와 신청 기록을 모두 지워요. 되돌릴 수 없어요.
          <button
            type="button"
            onClick={async () => {
              await withdrawMemberInfo()
              onDone(await getMemberInfo())
            }}
            className="cursor-pointer rounded-md bg-red-500 px-2 py-1 text-white hover:bg-red-600"
          >
            지우기
          </button>
          <button type="button" onClick={() => setConfirming(false)} className="cursor-pointer underline">
            그만두기
          </button>
        </span>
      )}
    </div>
  )
}
