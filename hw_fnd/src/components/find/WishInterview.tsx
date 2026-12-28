import { AnimatePresence, MotionConfig, motion } from 'framer-motion'
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import type { Workplace } from '../../api/client'
import type { Priority, Wish } from '../../api/home'
import { type PropertyType, type Tenure, type TradeType, fetchAssets } from '../../api/platform'
import { useAuthStore } from '../../store/authStore'
import { forgetWish, saveWish } from '../../store/findStore'
import { rememberWorkplace, useWorkplace } from '../../store/workplaceStore'
import { formatWon } from '../../utils/format'
import { PROPERTY_LABEL, TENURE_LABEL, TRADE_LABEL } from '../../utils/platformText'
import { useLoad } from '../../utils/useLoad'
import { useSigungu } from '../../utils/useSigungu'
import { EMPTY_WISH, MAX_REGIONS, PRIORITY_LABEL, budgetOf, commuteText, moneyText, regionText, sizeText, tradesText, typesText } from '../../utils/wish'
import { mutedText, primaryButton } from '../platform/styles'
import { Choice, Choices, MoneyPick, PlacePick, Question, RegionPick } from './InterviewParts'

export type StepId = 'now' | 'where' | 'what' | 'money' | 'work' | 'size' | 'first'

const STEPS: { id: StepId; label: string; title: string; hint: string }[] = [
  { id: 'now', label: '지금 사는 집', title: '지금은 어디에 살고 계세요?', hint: '새집과 견줘 드려요. 자세한 주소가 싫으면 동 이름만 적어도 돼요.' },
  { id: 'where', label: '찾는 지역', title: '어디에서 찾을까요?', hint: `시·군·구를 ${MAX_REGIONS}곳까지 고를 수 있어요.` },
  { id: 'what', label: '집과 거래', title: '어떤 집을 찾으세요?', hint: '여러 개 골라도 돼요.' },
  { id: 'money', label: '예산', title: '얼마까지 생각하세요?', hint: '사는 집은 취득세와 중개보수까지 넣어 셈해요.' },
  { id: 'work', label: '다니는 곳', title: '매일 어디로 다니세요?', hint: '집마다 걸리는 시간을 재서 가까운 곳부터 보여 드려요.' },
  { id: 'size', label: '크기·연식', title: '크기와 연식도 볼까요?', hint: '상관없으면 그대로 넘어가세요.' },
  { id: 'first', label: '중요한 것', title: '무엇이 가장 중요해요?', hint: '중요한 차례로 세 개까지 눌러 주세요.' },
]
const stepAt = (id: StepId) => STEPS.findIndex((s) => s.id === id)

const TYPE_ICON: Record<PropertyType, string> = { APT: '🏢', OFFI: '🏙️', VILLA: '🏘️', HOUSE: '🏡', STORE: '🏪', LAND: '🌳', ETC: '🏚️' }
const TYPES = Object.keys(PROPERTY_LABEL) as PropertyType[]
const HOME_TYPES = TYPES.filter((t) => t !== 'STORE' && t !== 'LAND')
const TRADES = Object.keys(TRADE_LABEL) as TradeType[]
const MINUTES = [30, 45, 60, 90] as const
const AREAS: { label: string; sub: string; min: number | null; max: number | null }[] = [
  { label: '상관없어요', sub: '모두', min: null, max: null },
  { label: '소형', sub: '전용 60㎡까지 · 20평대', min: null, max: 60 },
  { label: '중형', sub: '60~85㎡ · 30평대', min: 60, max: 85 },
  { label: '대형', sub: '85㎡부터 · 40평대', min: 85, max: null },
]
const YEARS = [5, 10, 20] as const
const MONTHS = [
  [1, '한 달 안'],
  [3, '석 달 안'],
  [6, '반년 안'],
  [12, '1년 안'],
] as const

const thisYear = new Date().getFullYear()
const afterMonths = (n: number) => {
  const d = new Date()
  d.setMonth(d.getMonth() + n)
  return d.toISOString().slice(0, 10)
}
const toggled = <T,>(xs: readonly T[], x: T): T[] => (xs.includes(x) ? xs.filter((v) => v !== x) : [...xs, x])

interface Draft {
  wish: Wish
  work: Workplace | null
  step: number
}
/** 묻다가 닫은 것 — 이번 접속에 다시 열면 이어서 */
let unfinished: Draft | null = null

/**
 * 집 구하기 인터뷰 — 한 화면에 한 가지씩. 지역만 답하면 언제든 '바로 추천 보기'로 끝낼 수 있고 나머지는 건너뛴다.
 * 이미 답했으면 답 목록을 먼저 보여 바꾸고 싶은 것만 고친다.
 */
export function WishInterview({ wish: saved, start, onClose, onDone }: { wish: Wish | null; /** 이 질문부터 (조건 고치기) */ start?: StepId | null; onClose: () => void; onDone: () => void }) {
  const workplace = useWorkplace()
  const [draft, setDraft] = useState<Draft>(() => (saved ? { wish: saved, work: workplace, step: start ? stepAt(start) : 0 } : (unfinished ?? { wish: EMPTY_WISH, work: workplace, step: 0 })))
  const { wish, work, step } = draft
  /** 답 목록에서 하나를 고치는 중인지, 목록을 보는 중인지 — 처음 묻는 것이면 차례로 */
  const [editing, setEditing] = useState(saved != null && start != null)
  const listing = saved != null && !editing
  const [forward, setForward] = useState(1)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const title = useRef<HTMLHeadingElement>(null)
  const { regions, nameOf } = useSigungu()

  useEffect(() => {
    if (!saved) unfinished = draft
  }, [saved, draft])
  // 질문이 바뀌면 맨 위부터, 스크린 리더는 새 질문부터
  useEffect(() => {
    scroller.current?.scrollTo(0, 0)
    title.current?.focus({ preventScroll: true })
  }, [step, listing])

  const set = (patch: Partial<Wish>) => {
    setError(null)
    setDraft((d) => ({ ...d, wish: { ...d.wish, ...patch } }))
  }
  const setNow = (patch: Partial<Wish['now']>) => setDraft((d) => ({ ...d, wish: { ...d.wish, now: { ...d.wish.now, ...patch } } }))
  const go = (next: number) => {
    setForward(next >= step ? 1 : -1)
    setDraft((d) => ({ ...d, step: next }))
  }

  // 부동산 관리에 지금 사는 집을 적어 두었으면 그대로 채운다
  const member = useAuthStore((s) => s.me?.id ?? null) // 로그인하기 전에는 적어 둔 집이 없다 (부르면 401)
  const assets = useLoad(!member || saved || unfinished?.wish.now.address ? null : 'home', () => fetchAssets().catch(() => null))
  const residence = assets.data?.items.find((a) => a.property.residence)?.property
  const [filled, setFilled] = useState(false)
  if (residence && !filled) {
    setFilled(true)
    if (!wish.now.address && !wish.now.tenure) setNow({ address: residence.address, lat: residence.lat, lng: residence.lng, tenure: residence.tenure, type: residence.propertyType })
  }

  /** 주소가 든 시군구 — 지역 고르기에서 바로 누르게 */
  const suggest = useMemo(() => {
    const at = (address: string | null | undefined, why: string) => {
      if (!address) return []
      const [sido = '', ...rest] = address.split(/\s+/)
      const tail = rest.join(' ')
      const hit = regions.filter((r) => r.sido.startsWith(sido.slice(0, 2)) && tail.startsWith(r.name)).sort((a, b) => b.name.length - a.name.length)[0]
      return hit ? [{ code: hit.code, why }] : []
    }
    const all = [...at(wish.now.address, '지금 사는 곳'), ...at(work?.address, '다니는 곳')]
    return all.filter((s, i) => all.findIndex((x) => x.code === s.code) === i)
  }, [regions, wish.now.address, work])

  const finish = async () => {
    if (wish.lawdCds.length === 0) {
      setEditing(true)
      go(stepAt('where'))
      setError('찾는 지역을 한 곳은 골라 주세요.')
      return
    }
    setBusy(true)
    setError(null)
    if (JSON.stringify(work) !== JSON.stringify(workplace)) {
      const kept = await rememberWorkplace(work)
      if (!kept.ok) {
        setBusy(false)
        setError(kept.error)
        return
      }
    }
    const done = await saveWish(work ? wish : { ...wish, commuteMax: null })
    setBusy(false)
    if (!done.ok) {
      setError(done.error)
      return
    }
    unfinished = null
    onDone()
  }
  const last = step === STEPS.length - 1
  const next = () => {
    if (STEPS[step].id === 'where' && wish.lawdCds.length === 0) {
      setError('찾는 지역을 한 곳은 골라 주세요.')
      return
    }
    if (saved) {
      setForward(-1)
      setEditing(false)
    } else if (last) void finish()
    else go(step + 1)
  }

  // Esc 는 고치던 질문에서 목록으로, 그다음은 닫기
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      if (saved && editing) setEditing(false)
      else onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [saved, editing, onClose])

  const current = STEPS[step]
  /** 이 질문에 답했는지 — 안 했으면 '건너뛰기' */
  const answered = {
    now: !!(wish.now.address || wish.now.tenure || wish.now.type),
    where: wish.lawdCds.length > 0,
    what: wish.types.length > 0 || wish.trades.length > 0,
    money: wish.cash != null || wish.loan != null || wish.monthlyMax != null,
    work: work != null,
    size: wish.areaMin != null || wish.areaMax != null || wish.roomsMin != null || wish.buildYearMin != null || wish.moveInBy != null,
    first: wish.priorities.length > 0,
  }[current.id]

  const body: Record<StepId, () => ReactNode> = {
    now: () => (
      <>
        <Question label="사는 곳">
          <PlacePick
            here
            label="지금 사는 곳"
            placeholder="주소·건물·동 이름"
            picked={wish.now.address ? { name: wish.now.address, address: residence?.address === wish.now.address ? '부동산 관리에 적어 둔 집이에요' : null } : null}
            onPick={(p) => setNow({ address: p ? p.address || p.name : null, lat: p?.lat ?? null, lng: p?.lng ?? null })}
          />
        </Question>
        <Question label="어떻게 살고 있나요?">
          <Choices>
            {(Object.keys(TENURE_LABEL) as Tenure[]).map((t) => (
              <Choice key={t} on={wish.now.tenure === t} onClick={() => setNow({ tenure: wish.now.tenure === t ? null : t })}>
                {TENURE_LABEL[t]}
              </Choice>
            ))}
          </Choices>
        </Question>
        <Question label="집의 형태는요?">
          <Choices>
            {HOME_TYPES.map((t) => (
              <Choice key={t} on={wish.now.type === t} onClick={() => setNow({ type: wish.now.type === t ? null : t })}>
                {PROPERTY_LABEL[t]}
              </Choice>
            ))}
          </Choices>
        </Question>
      </>
    ),
    where: () => <RegionPick value={wish.lawdCds} onChange={(lawdCds) => set({ lawdCds })} max={MAX_REGIONS} suggest={suggest} />,
    what: () => (
      <>
        <Question label="형태" hint="안 고르면 모두 보여 드려요">
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {TYPES.map((t) => (
              <Choice key={t} on={wish.types.includes(t)} onClick={() => set({ types: toggled(wish.types, t) })}>
                <span className="block text-2xl" aria-hidden>
                  {TYPE_ICON[t]}
                </span>
                <span className="text-[13px] whitespace-nowrap">{PROPERTY_LABEL[t]}</span>
              </Choice>
            ))}
          </div>
        </Question>
        <Question label="거래 방식">
          <Choices>
            {TRADES.map((t) => (
              <Choice key={t} on={wish.trades.includes(t)} onClick={() => set({ trades: toggled(wish.trades, t) })}>
                {TRADE_LABEL[t]}
              </Choice>
            ))}
          </Choices>
        </Question>
      </>
    ),
    money: () => (
      <>
        <Question label="가진 돈" hint="지금 집을 정리해 생기는 돈까지">
          <MoneyPick label="가진 돈" value={wish.cash} onChange={(cash) => set({ cash })} steps={[1000, 5000, 10_000, 50_000]} />
        </Question>
        <Question label="빌릴 돈" hint="대출을 생각한다면">
          <MoneyPick label="빌릴 돈" value={wish.loan} onChange={(loan) => set({ loan })} steps={[5000, 10_000, 30_000]} />
        </Question>
        {(wish.trades.length === 0 || wish.trades.includes('MONTHLY')) && (
          <Question label="월세는 한 달에 얼마까지?">
            <MoneyPick label="월세" value={wish.monthlyMax} onChange={(monthlyMax) => set({ monthlyMax })} steps={[10, 50]} placeholder="상관없음" />
          </Question>
        )}
        {budgetOf(wish) != null && (
          <p className="rounded-xl bg-neutral-500/10 px-4 py-3 text-sm break-keep" role="status">
            모두 더해 <b className="text-orange-600 dark:text-orange-400">{formatWon(budgetOf(wish))}</b> 안에서 찾을게요.
          </p>
        )}
      </>
    ),
    work: () => (
      <>
        <Question label="다니는 곳" hint="회사·학교·학원 어디든">
          <PlacePick
            label="다니는 곳"
            placeholder="회사·학교·학원·역 이름이나 주소"
            picked={work ? { name: work.name || work.address || '다니는 곳', address: work.address ?? null } : null}
            onPick={(p) => setDraft((d) => ({ ...d, work: p && { name: p.name, address: p.address, lat: p.lat, lng: p.lng } }))}
          />
        </Question>
        {work && (
          <>
            <Question label="무엇을 타고 가나요?">
              <Choices>
                <Choice on={wish.commuteMode === 'TRANSIT'} onClick={() => set({ commuteMode: 'TRANSIT' })}>
                  🚇 대중교통
                </Choice>
                <Choice on={wish.commuteMode === 'CAR'} onClick={() => set({ commuteMode: 'CAR' })}>
                  🚗 자차
                </Choice>
              </Choices>
            </Question>
            <Question label="얼마 안에 가면 좋겠어요?">
              <Choices>
                {MINUTES.map((m) => (
                  <Choice key={m} on={wish.commuteMax === m} onClick={() => set({ commuteMax: m })}>
                    {m < 60 ? `${m}분` : m === 60 ? '1시간' : '1시간 반'}
                  </Choice>
                ))}
                {wish.commuteMax != null && !MINUTES.some((m) => m === wish.commuteMax) && (
                  <Choice on onClick={() => set({ commuteMax: null })}>
                    {wish.commuteMax}분
                  </Choice>
                )}
                <Choice on={wish.commuteMax == null} onClick={() => set({ commuteMax: null })}>
                  상관없어요
                </Choice>
              </Choices>
            </Question>
          </>
        )}
      </>
    ),
    size: () => (
      <>
        <Question label="크기">
          <div className="grid grid-cols-2 gap-2">
            {AREAS.map((a) => (
              <Choice key={a.label} on={wish.areaMin === a.min && wish.areaMax === a.max} sub={a.sub} onClick={() => set({ areaMin: a.min, areaMax: a.max })}>
                {a.label}
              </Choice>
            ))}
          </div>
        </Question>
        <Question label="방">
          <Choices>
            <Choice on={wish.roomsMin == null} onClick={() => set({ roomsMin: null })}>
              상관없어요
            </Choice>
            {[2, 3, 4].map((n) => (
              <Choice key={n} on={wish.roomsMin === n} onClick={() => set({ roomsMin: n })}>
                {n}개부터
              </Choice>
            ))}
          </Choices>
        </Question>
        <Question label="지은 지">
          <Choices>
            <Choice on={wish.buildYearMin == null} onClick={() => set({ buildYearMin: null })}>
              상관없어요
            </Choice>
            {YEARS.map((y) => (
              <Choice key={y} on={wish.buildYearMin === thisYear - y} onClick={() => set({ buildYearMin: thisYear - y })}>
                {y}년 안
              </Choice>
            ))}
          </Choices>
        </Question>
        <Question label="언제까지 들어가야 하나요?">
          <Choices>
            <Choice on={wish.moveInBy == null} onClick={() => set({ moveInBy: null })}>
              천천히
            </Choice>
            {MONTHS.map(([n, label]) => (
              <Choice key={n} on={wish.moveInBy === afterMonths(n)} onClick={() => set({ moveInBy: afterMonths(n) })}>
                {label}
              </Choice>
            ))}
            {wish.moveInBy != null && !MONTHS.some(([n]) => afterMonths(n) === wish.moveInBy) && (
              <Choice on onClick={() => set({ moveInBy: null })}>
                {wish.moveInBy.replaceAll('-', '.')}까지
              </Choice>
            )}
          </Choices>
        </Question>
      </>
    ),
    first: () => (
      <div className="grid gap-2 sm:grid-cols-2">
        {(Object.keys(PRIORITY_LABEL) as Priority[])
          .filter((p) => p !== 'COMMUTE' || work)
          .map((p) => {
            const at = wish.priorities.indexOf(p)
            return (
              <Choice key={p} on={at >= 0} mark={at + 1} onClick={() => (at >= 0 || wish.priorities.length < 3) && set({ priorities: toggled(wish.priorities, p) })}>
                {PRIORITY_LABEL[p]}
              </Choice>
            )
          })}
      </div>
    ),
  }

  const answers: Record<StepId, string> = {
    now: [wish.now.address, wish.now.tenure && TENURE_LABEL[wish.now.tenure], wish.now.type && PROPERTY_LABEL[wish.now.type]].filter(Boolean).join(' · ') || '안 적었어요',
    where: wish.lawdCds.length > 1 ? wish.lawdCds.map((c) => nameOf(c).split(' ').slice(1).join(' ')).join(', ') : regionText(wish.lawdCds, nameOf),
    what: `${typesText(wish.types)} · ${tradesText(wish.trades)}`,
    money: moneyText(wish),
    work: commuteText(wish, work ? work.name || work.address || '다니는 곳' : null),
    size: [sizeText(wish), wish.moveInBy && `${wish.moveInBy.replaceAll('-', '.')}까지 입주`].filter(Boolean).join(' · '),
    first: wish.priorities.map((p) => PRIORITY_LABEL[p]).join(' → ') || '안 골랐어요',
  }

  return (
    <MotionConfig reducedMotion="user">
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-label="찾는 집 조건"
        className="fixed inset-x-0 top-(--header-h,57px) bottom-0 z-[79] flex justify-center bg-neutral-900/25 backdrop-blur-sm sm:items-center sm:p-6 dark:bg-black/45"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.25 }}
      >
        <motion.div
          className="flex w-full flex-col overflow-hidden bg-white text-neutral-900 sm:h-[min(46rem,100%)] sm:max-w-xl sm:rounded-3xl sm:shadow-2xl dark:bg-neutral-900 dark:text-neutral-100"
          initial={{ y: 40 }}
          animate={{ y: 0 }}
          exit={{ y: 40 }}
          transition={{ type: 'spring', stiffness: 380, damping: 36 }}
        >
          <div className="flex h-13 shrink-0 items-center gap-2 px-3 sm:px-5">
            {(saved ? editing : step > 0) ? (
              <IconButton label={saved ? '답 목록으로' : '앞 질문으로'} path="m15 6-6 6 6 6" onClick={() => (saved ? setEditing(false) : go(step - 1))} />
            ) : (
              <span className="w-1" />
            )}
            {saved ? (
              <span className="flex-1" />
            ) : (
              <div role="progressbar" aria-label="인터뷰 진행" aria-valuemin={1} aria-valuemax={STEPS.length} aria-valuenow={step + 1} className="h-1.5 flex-1 overflow-hidden rounded-full bg-neutral-500/15">
                <div className="h-full rounded-full bg-orange-500 transition-[width] duration-500 ease-out" style={{ width: `${((step + 1) / STEPS.length) * 100}%` }} />
              </div>
            )}
            <IconButton label="닫기" path="M6 6l12 12M18 6 6 18" onClick={onClose} />
          </div>

          <div ref={scroller} className="relative min-h-0 flex-1 overflow-x-hidden overflow-y-auto px-5 pb-6 sm:px-8">
            <AnimatePresence mode="wait" initial={false} custom={forward}>
              <motion.div
                key={listing ? 'list' : current.id}
                custom={forward}
                variants={{ in: (d: number) => ({ x: d * 36, opacity: 0 }), at: { x: 0, opacity: 1 }, out: (d: number) => ({ x: d * -36, opacity: 0 }) }}
                initial="in"
                animate="at"
                exit="out"
                transition={{ duration: 0.18, ease: 'easeOut' }}
              >
                {listing ? (
                  <>
                    <h2 ref={title} tabIndex={-1} className="text-xl font-bold outline-none">
                      이런 집을 찾고 있어요
                    </h2>
                    <p className={`mt-1 ${mutedText}`}>바꾸고 싶은 것을 눌러 주세요.</p>
                    <ul className="mt-4 divide-y divide-neutral-500/15">
                      {STEPS.map((s, i) => (
                        <li key={s.id}>
                          <button
                            type="button"
                            className="flex min-h-14 w-full cursor-pointer items-center gap-3 py-2.5 text-left hover:bg-neutral-500/5"
                            onClick={() => {
                              setForward(1)
                              setDraft((d) => ({ ...d, step: i }))
                              setEditing(true)
                            }}
                          >
                            <span className={`w-20 shrink-0 ${mutedText}`}>{s.label}</span>
                            <span className="min-w-0 flex-1 text-sm font-medium break-keep">{answers[s.id]}</span>
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-neutral-400" aria-hidden>
                              <path d="m9 6 6 6-6 6" />
                            </svg>
                          </button>
                        </li>
                      ))}
                    </ul>
                    <Privacy>
                      <button
                        type="button"
                        disabled={busy}
                        className="cursor-pointer underline underline-offset-2 hover:text-red-600"
                        onClick={async () => {
                          if (!window.confirm('답을 모두 지울까요? 맞는 매물 알림도 함께 꺼져요.')) return
                          setBusy(true)
                          const gone = await forgetWish()
                          setBusy(false)
                          if (gone.ok) onClose()
                          else setError(gone.error)
                        }}
                      >
                        답 모두 지우기
                      </button>
                    </Privacy>
                  </>
                ) : (
                  <>
                    <h2 ref={title} tabIndex={-1} className="text-xl font-bold break-keep outline-none sm:text-2xl">
                      {current.title}
                    </h2>
                    <p className={`mt-1 break-keep ${mutedText}`}>{current.hint}</p>
                    <div className="mt-5 space-y-6">{body[current.id]()}</div>
                    {!saved && step === 0 && <Privacy />}
                  </>
                )}
              </motion.div>
            </AnimatePresence>
          </div>

          <div className="shrink-0 border-t border-neutral-500/15 px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-8">
            {error && (
              <p role="alert" className="mb-2 text-sm text-red-600 dark:text-red-400">
                {error}
              </p>
            )}
            <div className="flex items-center gap-2">
              {!saved && !last && wish.lawdCds.length > 0 && step > stepAt('where') && (
                <button type="button" disabled={busy} onClick={() => void finish()} className="h-12 cursor-pointer rounded-xl px-3 text-sm whitespace-nowrap text-neutral-600 hover:bg-neutral-500/10 dark:text-neutral-300">
                  바로 추천 보기
                </button>
              )}
              <button type="button" disabled={busy} onClick={listing ? () => void finish() : next} className={`${primaryButton} h-12 flex-1 rounded-xl text-base`}>
                {busy ? '저장하는 중…' : listing ? '이 조건으로 추천 보기' : saved ? '바꾸기' : last ? '추천 보기' : answered || current.id === 'where' ? '다음' : '건너뛰기'}
              </button>
            </div>
          </div>
        </motion.div>
      </motion.div>
    </MotionConfig>
  )
}

const Privacy = ({ children }: { children?: ReactNode }) => (
  <p className={`mt-6 break-keep ${mutedText}`}>
    답은 집을 골라 드리고 맞는 매물을 알리는 데만 써요. 파는 사람에게는 ‘찾는 사람 수’로만 보여요. {children}
  </p>
)

function IconButton({ label, path, onClick }: { label: string; path: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} title={label} className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full text-neutral-500 hover:bg-neutral-500/10 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d={path} />
      </svg>
    </button>
  )
}
