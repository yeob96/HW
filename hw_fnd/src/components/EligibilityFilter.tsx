import { type ReactNode, useState } from 'react'
import { Link } from 'react-router-dom'
import { getMemberInfo } from '../api/memberInfo'
import { useShallow } from 'zustand/react/shallow'
import { useCurrentUser } from '../store/authStore'
import { useEligibilityStore } from '../store/eligibilityStore'
import { AUTH_REQUIRED_MESSAGE, useUiStore } from '../store/uiStore'
import { type EligibilityProfile, type Judgement, SPECIAL_LABEL, type Special, profileFilled } from '../utils/eligibility'
import { profileFromInfo } from '../utils/profileFromInfo'
import type { VerdictCounts } from '../utils/useEligibility'
import { CheckOption, LabeledSelect } from './ListTemplate'

/**
 * 검색 칸의 "신청 가능한 공고만" 줄 (임대·분양 공통).
 * 켜면 옆에 "확인 필요 제외"(기본 끔)·"내 조건" 이 스르륵 나오고, 조건을 아직 안 골랐으면 조건 칸이 펼쳐진다.
 * 여기서 고른 조건은 저장하지 않는다 (store/eligibilityStore.ts). 회원정보의 '청약·임대 정보'에 적어 둔 값이 있으면 불러다 채운다
 * — 처음 켤 때 조건이 비어 있으면 저절로, 그 뒤에는 '청약·임대 정보에서 불러오기' 로.
 */

/** 청약·임대 정보를 불러온 결과 — 세대 월소득은 %로 바꾸지 않고 합계만 알려 준다 */
type InfoNote = { state: 'loading' } | { state: 'done'; income: number; size: number } | { state: 'none' } | { state: 'error' }
export function EligibilityFilter({ counts }: { counts: VerdictCounts | null }) {
  const user = useCurrentUser()
  const openAuthModal = useUiStore((s) => s.openAuthModal)
  const { enabled, excludeUnsure, profile, setEnabled, setExcludeUnsure } = useEligibilityStore(
    useShallow((s) => ({ enabled: s.enabled, excludeUnsure: s.excludeUnsure, profile: s.profile, setEnabled: s.setEnabled, setExcludeUnsure: s.setExcludeUnsure })),
  )
  const [formOpen, setFormOpen] = useState(false)
  const [note, setNote] = useState<InfoNote | null>(null)
  const patch = useEligibilityStore((s) => s.patch)
  const active = enabled && !!user
  const [filled, total] = profileFilled(profile)

  const loadFromInfo = async () => {
    setNote({ state: 'loading' })
    try {
      const info = await getMemberInfo()
      if (!info.consented) return setNote({ state: 'none' })
      patch(profileFromInfo(info, new Date()))
      setNote({ state: 'done', income: info.summary?.monthlyIncome ?? 0, size: info.summary?.householdSize ?? 1 })
    } catch {
      setNote({ state: 'error' })
    }
  }

  const toggle = (v: boolean) => {
    if (v && !user) return openAuthModal(AUTH_REQUIRED_MESSAGE)
    setEnabled(v)
    // 처음 켤 때 조건이 비어 있으면 조건 칸부터 — 청약·임대 정보가 있으면 채워서
    if (v && filled === 0) {
      setFormOpen(true)
      void loadFromInfo()
    }
  }

  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <CheckOption checked={active} onChange={toggle}>
          <span className="font-medium">신청 가능한 공고만</span>
        </CheckOption>
        {/* 켜면 옆으로 스르륵 */}
        <div
          inert={!active}
          aria-hidden={!active}
          className={`flex items-center gap-3 overflow-hidden whitespace-nowrap transition-[max-width,opacity] duration-300 ease-out ${active ? 'max-w-96 opacity-100' : 'max-w-0 opacity-0'}`}
        >
          <CheckOption checked={excludeUnsure} onChange={setExcludeUnsure}>
            확인 필요 제외
          </CheckOption>
          <button
            type="button"
            aria-expanded={formOpen}
            onClick={() => setFormOpen((o) => !o)}
            className="cursor-pointer rounded-full border border-neutral-200 bg-white px-3 py-1 text-xs text-neutral-600 hover:border-neutral-400 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 dark:hover:border-neutral-500"
          >
            내 조건 {filled}/{total} {formOpen ? '▲' : '▼'}
          </button>
        </div>
        {active && counts && (
          <span className="text-xs text-neutral-500 dark:text-neutral-400">
            가능 <b className="text-neutral-800 dark:text-neutral-100">{counts['가능']}</b> · 확인 필요 <b className="text-neutral-800 dark:text-neutral-100">{counts['확인 필요']}</b> · 불가{' '}
            {counts['불가']}건 숨김
          </span>
        )}
      </div>
      {active && formOpen && <ProfileForm profile={profile} note={note} onLoad={loadFromInfo} />}
    </div>
  )
}

/** 내 조건 — 전부 구간·선택. 비운 칸이 판정에 필요하면 그 공고는 확인 필요 */
function ProfileForm({ profile: p, note, onLoad }: { profile: EligibilityProfile; note: InfoNote | null; onLoad: () => void }) {
  const patch = useEligibilityStore((s) => s.patch)
  const clear = useEligibilityStore((s) => s.reset)
  const setEnabled = useEligibilityStore((s) => s.setEnabled)
  const toggleSpecial = (k: Special) => {
    const cur = p.specials ?? []
    patch({ specials: cur.includes(k) ? cur.filter((x) => x !== k) : [...cur, k] })
  }
  return (
    <div className="mt-2.5 rounded-lg border border-neutral-200 bg-white p-3 dark:border-neutral-700 dark:bg-neutral-900/40">
      <InfoNoteLine note={note} onLoad={onLoad} />
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        <Pick label="나이 (만)" value={p.age} onChange={(age) => patch({ age })}>
          <option value="u19">19세 미만</option>
          <option value="19-39">19~39세</option>
          <option value="40-64">40~64세</option>
          <option value="65+">65세 이상</option>
        </Pick>
        <Pick label="세대 전원 무주택" value={p.homeless} onChange={(homeless) => patch({ homeless })}>
          <option value="yes">예</option>
          <option value="no">아니오 (유주택)</option>
        </Pick>
        <Pick label="혼인" value={p.marriage} onChange={(marriage) => patch({ marriage })}>
          <option value="single">미혼</option>
          <option value="engaged">결혼 예정 (예비부부)</option>
          <option value="newlywed">혼인 7년 이내</option>
          <option value="married">혼인 7년 넘게</option>
        </Pick>
        <Pick label="자녀" value={p.children} onChange={(children) => patch({ children })}>
          <option value="0">없음</option>
          <option value="1">1명</option>
          <option value="2">2명</option>
          <option value="3+">3명 이상</option>
        </Pick>
        <Pick label="세대 월소득" value={p.income} onChange={(income) => patch({ income })} title="세대 월평균소득을 같은 가구원 수 도시근로자 월평균소득과 견준 비율">
          <option value="50">도시근로자 평균 50% 이하</option>
          <option value="70">50~70%</option>
          <option value="100">70~100%</option>
          <option value="120">100~120%</option>
          <option value="150">120~150%</option>
          <option value="over">150% 넘게</option>
        </Pick>
        <Pick label="청약통장" value={p.account} onChange={(account) => patch({ account })}>
          <option value="none">없음</option>
          <option value="lt6">가입 6개월 미만</option>
          <option value="6-12">6개월~1년</option>
          <option value="12-24">1~2년</option>
          <option value="24+">2년 이상</option>
        </Pick>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        <span className="mr-1 text-xs font-semibold text-neutral-500 dark:text-neutral-400">해당하는 것</span>
        <SmallChip active={p.specials != null && p.specials.length === 0} onClick={() => patch({ specials: [] })}>
          해당 없음
        </SmallChip>
        {(Object.keys(SPECIAL_LABEL) as Special[]).map((k) => (
          <SmallChip key={k} active={!!p.specials?.includes(k)} onClick={() => toggleSpecial(k)}>
            {SPECIAL_LABEL[k]}
          </SmallChip>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap items-start gap-x-4 gap-y-1 border-t border-neutral-100 pt-2.5 text-xs text-neutral-500 dark:border-neutral-800 dark:text-neutral-400">
        <p className="min-w-0 flex-1 break-keep">
          🔒 여기서 고른 조건은 <b>저장하지 않아요</b> — 새로고침하거나 로그아웃하면 지워져요. 회원정보의 ‘청약·임대 정보’에 적어 두면 불러올 수 있어요. 판정은 참고용이에요: 자산·자동차 기준, 규제지역·공고별 세부 조건은 공고문에서 확인하세요 (
          <a href="https://www.myhome.go.kr" target="_blank" rel="noopener noreferrer" className="underline hover:text-orange-600">
            마이홈포털
          </a>{' '}
          ·{' '}
          <a href="https://www.applyhome.co.kr" target="_blank" rel="noopener noreferrer" className="underline hover:text-orange-600">
            청약홈
          </a>
          ).
        </p>
        <button
          type="button"
          onClick={() => {
            clear()
            setEnabled(true)
          }}
          className="cursor-pointer text-neutral-500 underline hover:text-neutral-800 dark:hover:text-neutral-100"
        >
          조건 지우기
        </button>
      </div>
    </div>
  )
}

/** 청약·임대 정보 불러오기 줄 */
function InfoNoteLine({ note, onLoad }: { note: InfoNote | null; onLoad: () => void }) {
  const button = (
    <button type="button" onClick={onLoad} disabled={note?.state === 'loading'} className="cursor-pointer font-medium text-orange-600 underline hover:text-orange-700 disabled:opacity-50 dark:text-orange-400">
      청약·임대 정보에서 불러오기
    </button>
  )
  return (
    <p className="mb-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-neutral-500 dark:text-neutral-400">
      {button}
      {note?.state === 'loading' && <span>불러오는 중…</span>}
      {note?.state === 'done' && (
        <span>
          불러왔어요. 세대 월소득 합계 <b className="text-neutral-800 dark:text-neutral-100">{Math.round(note.income / 10000).toLocaleString()}만 원</b> (가구원 {note.size}명) — 공고문의 도시근로자 월평균소득 표와 견줘 소득 칸을 골라 주세요.
        </span>
      )}
      {note?.state === 'none' && (
        <span>
          아직 적어 둔 청약·임대 정보가 없어요 —{' '}
          <Link to="/profile?tab=info" className="underline hover:text-orange-600">
            회원정보에서 적기
          </Link>
        </span>
      )}
      {note?.state === 'error' && <span>청약·임대 정보를 불러오지 못했어요.</span>}
    </p>
  )
}

function Pick<V extends string>({ label, value, onChange, title, children }: { label: string; value: V | ''; onChange: (v: V) => void; title?: string; children: ReactNode }) {
  return (
    <div title={title} className="min-w-0">
      <LabeledSelect label={label} value={value} onChange={(v) => onChange(v as V)}>
        <option value="">모름 · 안 고름</option>
        {children}
      </LabeledSelect>
    </div>
  )
}

function SmallChip({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`cursor-pointer rounded-full border px-2.5 py-0.5 text-xs ${
        active
          ? 'btn-accent border-transparent font-semibold'
          : 'border-neutral-200 bg-white text-neutral-600 hover:border-neutral-400 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 dark:hover:border-neutral-500'
      }`}
    >
      {children}
    </button>
  )
}

/** 카드·목록의 판정 배지 — 이유는 마우스를 올리면 */
export function VerdictBadge({ judgement: j }: { judgement?: Judgement }) {
  if (!j) return null
  const tone = j.verdict === '가능' ? 'bg-green-50 text-green-800' : j.verdict === '확인 필요' ? 'bg-amber-50 text-amber-800' : 'bg-neutral-100 text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400'
  const text = j.verdict === '가능' ? `신청 가능${j.via.length && j.via[0] !== '일반' ? ` · ${j.via.slice(0, 2).join('·')}` : ''}` : j.verdict === '확인 필요' ? '확인 필요' : '신청 불가'
  const title = [`${j.verdict}${j.via.length ? ` (${j.via.join(', ')})` : ''}`, ...j.reasons.map((r) => `· ${r}`), '최종 자격은 공고문에서 확인하세요'].join('\n')
  return (
    <span title={title} className={`rounded-md px-1.5 py-0.5 text-xs font-semibold whitespace-nowrap ${tone}`}>
      {text}
    </span>
  )
}
