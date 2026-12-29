import { type ReactNode, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  type AdminSanction,
  type ReviewReport,
  type SanctionLevel,
  answerSanction,
  fetchAppeals,
  fetchReportImage,
  fetchReports,
  fetchSanctions,
  handleReport,
} from '../api/safety'
import { ApiProblem } from '../components/ApiProblem'
import { AdminTabs } from '../components/admin/AdminTabs'
import { TextAreaField } from '../components/platform/Fields'
import { Badge, Empty, ErrorLine, Loading, LoginGate, Page } from '../components/platform/PageParts'
import { cardBox, mutedText, plainButton, primaryButton, smallButton } from '../components/platform/styles'
import { ReasonChip } from '../components/safety/SafetyDialogs'
import { useCurrentUser } from '../store/authStore'
import { CAUSE_NAME, TARGET_NAME, levelText, momentText, standingText } from '../utils/safetyText'
import { useAction } from '../utils/useAction'
import { useLoad } from '../utils/useLoad'

const TABS = { reports: '신고', appeals: '이의신청', sanctions: '최근 제재' }
type Tab = keyof typeof TABS

/** 관리자 — 신고를 증거와 함께 보고 처리한다. 불법행위는 여기서만 정할 수 있고, AI 는 비매너만 본다 */
export function ReportReviewPage() {
  const user = useCurrentUser()
  return (
    <Page title="신고 처리" summary="불법행위는 적어 둔 확인할 점과 증거를 보고 정해요. 확실하지 않으면 ‘확인하지 못함’으로 끝내 주세요.">
      {user?.admin && <AdminTabs />}
      <LoginGate text="관리자로 로그인해 주세요.">{user?.admin ? <Board /> : <Empty>관리자만 볼 수 있어요.</Empty>}</LoginGate>
    </Page>
  )
}

function Board() {
  const [tab, setTab] = useState<Tab>('reports')
  const [version, setVersion] = useState(0)
  const done = () => setVersion((v) => v + 1)
  const reports = useLoad(`reports#${version}`, fetchReports)
  const appeals = useLoad(`appeals#${version}`, fetchAppeals)
  const count = { reports: reports.data?.length, appeals: appeals.data?.length, sanctions: undefined }
  return (
    <>
      <div role="tablist" aria-label="볼 것" className="flex gap-1.5">
        {(Object.keys(TABS) as Tab[]).map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={t === tab}
            onClick={() => setTab(t)}
            className={`cursor-pointer rounded-full border px-3.5 py-1.5 text-sm ${t === tab ? 'border-orange-500 bg-orange-500/10 font-semibold text-orange-700' : 'border-neutral-200 text-neutral-600 dark:border-neutral-700 dark:text-neutral-300'}`}
          >
            {TABS[t]} {count[t] ? count[t] : ''}
          </button>
        ))}
      </div>
      {tab === 'reports' && (
        <Listed of={reports} empty="기다리는 신고가 없어요.">
          {(all) => all.map((r) => <ReportItem key={r.id} r={r} onDone={done} />)}
        </Listed>
      )}
      {tab === 'appeals' && (
        <Listed of={appeals} empty="기다리는 이의신청이 없어요.">
          {(all) => all.map((a) => <SanctionItem key={a.sanction.id} a={a} onDone={done} />)}
        </Listed>
      )}
      {tab === 'sanctions' && <Recent key={version} onDone={done} />}
    </>
  )
}

function Recent({ onDone }: { onDone: () => void }) {
  const loaded = useLoad('sanctions', fetchSanctions)
  return (
    <Listed of={loaded} empty="아직 제재가 없어요.">
      {(all) => all.map((a) => <SanctionItem key={a.sanction.id} a={a} onDone={onDone} />)}
    </Listed>
  )
}

function Listed<T>({ of, empty, children }: { of: { data: T[] | undefined; error: unknown }; empty: string; children: (all: T[]) => ReactNode }) {
  if (of.error != null) return <ApiProblem error={of.error} />
  if (!of.data) return <Loading />
  if (of.data.length === 0) return <Empty>{empty}</Empty>
  return <ul className="space-y-3">{children(of.data)}</ul>
}

const WHO = { REPORTED: '신고당한 사람', REPORTER: '신고한 사람', OTHER: '다른 사람' }
const TARGET_LINK: Partial<Record<ReviewReport['targetType'], string>> = { LISTING: '/listings/' }

function ReportItem({ r, onDone }: { r: ReviewReport; onDone: () => void }) {
  const chosen = r.reasons.filter((x) => x.reported)
  const illegal = chosen.some((x) => x.group === 'ILLEGAL')
  const lines = r.evidence?.lines ?? []
  return (
    <li className={cardBox}>
      <div className="flex flex-wrap items-center gap-1.5">
        <Badge tone={illegal ? 'bad' : 'plain'}>{illegal ? '불법행위' : '비매너'}</Badge>
        <Badge>{TARGET_NAME[r.targetType]}</Badge>
        {r.track === 'AI' && <Badge tone="accent">AI 가 보는 중</Badge>}
        <span className={mutedText}>{momentText(r.createdAt)}</span>
      </div>
      <p className="mt-2 font-semibold break-keep">
        {r.label ?? '지워진 글'}{' '}
        {TARGET_LINK[r.targetType] && (
          <Link to={`${TARGET_LINK[r.targetType]}${r.targetId}`} target="_blank" className="text-xs font-normal text-neutral-500 underline underline-offset-2 dark:text-neutral-400">
            매물 보기 ↗
          </Link>
        )}
      </p>
      <p className={mutedText}>
        신고당한 사람 {r.reportedName} (신고 {r.reportedCount}번) · 신고한 사람 {r.reporterName}
        {r.reporterFalseReports > 0 && <b className="text-red-600 dark:text-red-400"> (허위 신고 {r.reporterFalseReports}번)</b>}
      </p>
      {r.history.length > 0 && <p className={mutedText}>전에 받은 제재: {r.history.map((h) => `${levelText(h)}(${h.reasons.join(', ') || '허위 신고'})`).join(' / ')}</p>}

      <ul className="mt-3 space-y-2">
        {chosen.map((x) => (
          <li key={x.code} className="rounded-lg bg-neutral-500/8 px-3 py-2 text-sm break-keep">
            <p className="font-medium">{x.label}</p>
            {x.law && <p className={mutedText}>{x.law}</p>}
            {x.check && <p className="mt-0.5 text-[13px]">확인할 점: {x.check}</p>}
          </li>
        ))}
      </ul>
      {r.detail && <p className="mt-3 text-sm break-words whitespace-pre-line">“{r.detail}”</p>}
      {r.aiNote && <p className={`mt-2 break-keep ${mutedText}`}>AI 메모: {r.aiNote}</p>}

      {r.evidence && (r.evidence.facts.length > 0 || lines.length > 0) && (
        <details className="mt-3" open={lines.length <= 6}>
          <summary className="cursor-pointer text-sm font-medium">신고할 때의 내용</summary>
          {r.evidence.facts.length > 0 && (
            <ul className="mt-2 space-y-0.5 text-[13px] break-keep">
              {r.evidence.facts.map((f) => (
                <li key={f}>{f}</li>
              ))}
            </ul>
          )}
          {lines.length > 0 && (
            <ol className="mt-2 max-h-80 space-y-1.5 overflow-y-auto rounded-lg border border-neutral-200 p-3 text-[13px] dark:border-neutral-700">
              {lines.map((l, i) => (
                <li key={i} className={l.who === 'REPORTED' ? '' : 'text-neutral-500 dark:text-neutral-400'}>
                  <span className="font-semibold">{WHO[l.who]}</span> <span className={mutedText}>{l.at && momentText(l.at)}</span>
                  <span className="block break-words whitespace-pre-line">{l.text}</span>
                </li>
              ))}
            </ol>
          )}
        </details>
      )}
      {r.images.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-2">
          {r.images.map((i) => (
            <li key={i.id}>
              <Photo id={i.id} note={i.fromTarget ? '올렸던 사진' : '신고한 사람이 붙임'} />
            </li>
          ))}
        </ul>
      )}
      <Decide r={r} onDone={onDone} />
    </li>
  )
}

/** 증거 사진 — 로그인한 관리자만 받을 수 있어 주소 대신 내용을 받아 보인다. 불쾌할 수 있어 눌러야 보인다 */
function Photo({ id, note }: { id: string; note: string }) {
  const [url, setUrl] = useState<string | null>(null)
  const { busy, error, run } = useAction()
  useEffect(() => () => (url ? URL.revokeObjectURL(url) : undefined), [url])
  if (url)
    return (
      <a href={url} target="_blank" rel="noreferrer" title={note}>
        <img src={url} alt={note} className="h-28 w-28 rounded-lg object-cover" />
      </a>
    )
  return (
    <button type="button" disabled={busy} onClick={() => run(async () => setUrl(URL.createObjectURL(await fetchReportImage(id))))} className="flex h-28 w-28 cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-neutral-300 px-2 text-xs break-keep dark:border-neutral-600">
      <span className="font-semibold">사진 보기</span>
      <span className={mutedText}>{error ?? note}</span>
    </button>
  )
}

const LEVELS: { level: SanctionLevel; days: number | null; label: string }[] = [
  { level: 'WARNING', days: null, label: '경고' },
  { level: 'LIMIT', days: 3, label: '3일 정지' },
  { level: 'LIMIT', days: 7, label: '7일 정지' },
  { level: 'LIMIT', days: 30, label: '30일 정지' },
  { level: 'BAN', days: null, label: '영구 정지' },
]
const MIN_BASIS = 20

function Decide({ r, onDone }: { r: ReviewReport; onDone: () => void }) {
  const [open, setOpen] = useState<'CONFIRMED' | 'FALSE_REPORT' | null>(null)
  const [reasons, setReasons] = useState(() => r.reasons.filter((x) => x.reported && x.code !== 'ETC').map((x) => x.code))
  const [pick, setPick] = useState(0)
  const [takeDown, setTakeDown] = useState(r.targetType !== 'CHAT')
  const [explanation, setExplanation] = useState<string | null>(null)
  const [basis, setBasis] = useState<string | null>(null)
  const { busy, error, run } = useAction()
  const { level, days } = LEVELS[pick]
  const ban = level === 'BAN'
  const short = (basis?.trim().length ?? 0) < MIN_BASIS
  const send = async (verdict: Parameters<typeof handleReport>[1]) => {
    if (await run(() => handleReport(r.id, verdict))) onDone()
  }
  if (!open)
    return (
      <div className="mt-4 border-t border-neutral-100 pt-3 dark:border-neutral-800">
        <div className="flex flex-wrap gap-2">
          <button type="button" className={`${primaryButton} h-9 px-4`} disabled={busy} onClick={() => setOpen('CONFIRMED')}>
            위반 확인
          </button>
          <button type="button" className={`${plainButton} h-9`} disabled={busy} onClick={() => window.confirm('위반을 확인하지 못한 것으로 끝낼까요? 신고한 사람에게 알려요.') && void send({ outcome: 'DISMISSED' })}>
            확인하지 못함
          </button>
          <button type="button" className={`${plainButton} h-9`} disabled={busy} onClick={() => setOpen('FALSE_REPORT')}>
            허위 신고
          </button>
        </div>
        <ErrorLine error={error} />
      </div>
    )
  return (
    <div className="mt-4 space-y-4 border-t border-neutral-100 pt-4 dark:border-neutral-800">
      {open === 'CONFIRMED' && (
        <>
          <Row title="확인한 위반">
            {r.reasons.map((x) => (
              <ReasonChip key={x.code} on={reasons.includes(x.code)} onClick={() => setReasons((all) => (all.includes(x.code) ? all.filter((c) => c !== x.code) : [...all, x.code]))}>
                {x.label}
              </ReasonChip>
            ))}
          </Row>
          <Row title="제재">
            {LEVELS.map((l, i) => (
              <button
                key={l.label}
                type="button"
                aria-pressed={i === pick}
                onClick={() => setPick(i)}
                className={`cursor-pointer rounded-lg border px-3 py-1.5 text-sm ${i === pick ? (l.level === 'BAN' ? 'border-red-500 bg-red-500/10 font-semibold text-red-700' : 'border-orange-500 bg-orange-500/10 font-semibold text-orange-700') : 'border-neutral-200 dark:border-neutral-700'}`}
              >
                {l.label}
              </button>
            ))}
          </Row>
          {ban && <p className="rounded-lg bg-red-500/10 px-3 py-2 text-sm break-keep text-red-700">영구 정지는 불법행위를 증거로 확인했거나 세 번 이상 정지된 사람에게만 할 수 있어요. 매물·글이 모두 가려지고 1년 동안 다시 가입할 수 없어요.</p>}
          {r.targetType !== 'CHAT' && (
            <label className="flex cursor-pointer items-center gap-2 text-sm">
              <input type="checkbox" className="accent-orange-600" checked={takeDown} onChange={(e) => setTakeDown(e.target.checked)} />이 {TARGET_NAME[r.targetType]}도 내리기
            </label>
          )}
          <TextAreaField label="신고당한 사람에게 보일 설명" value={explanation} onChange={setExplanation} maxLength={1000} rows={2} placeholder="무엇이 어떤 원칙에 맞지 않는지" />
        </>
      )}
      <TextAreaField label={open === 'CONFIRMED' ? `판단 근거와 증거 — 관리자만 봐요${ban ? ` (${MIN_BASIS}자 이상)` : ''}` : '허위라고 판단한 근거 — 관리자만 봐요'} value={basis} onChange={setBasis} maxLength={1000} rows={3} />
      {open === 'FALSE_REPORT' && <p className={`break-keep ${mutedText}`}>사실이 아닌 줄 알면서 한 신고일 때만 골라 주세요. 증거가 모자란 것뿐이면 ‘확인하지 못함’이에요. 횟수에 따라 경고 → 신고 제한 → 정지로 저절로 올라가요.</p>}
      <ErrorLine error={error} />
      <div className="flex gap-2">
        <button type="button" className={plainButton} onClick={() => setOpen(null)}>
          취소
        </button>
        {open === 'CONFIRMED' ? (
          <button
            type="button"
            className={primaryButton}
            disabled={busy || reasons.length === 0 || !explanation?.trim() || (ban && short)}
            onClick={() => (!ban || window.confirm(`${r.reportedName}님을 영구 정지할까요?`)) && void send({ outcome: 'CONFIRMED', reasons, level, days, explanation, basis, takeDown: takeDown && r.targetType !== 'CHAT' })}
          >
            {LEVELS[pick].label}로 처리
          </button>
        ) : (
          <button type="button" className={primaryButton} disabled={busy || !basis?.trim()} onClick={() => send({ outcome: 'FALSE_REPORT', basis })}>
            허위 신고로 처리
          </button>
        )}
      </div>
    </div>
  )
}

const Row = ({ title, children }: { title: string; children: ReactNode }) => (
  <div>
    <p className="text-sm font-medium">{title}</p>
    <div className="mt-1.5 flex flex-wrap gap-1.5">{children}</div>
  </div>
)

/** 이미 내린 제재 — 이의신청에 답하거나, 잘못된 것을 거둔다 */
function SanctionItem({ a, onDone }: { a: AdminSanction; onDone: () => void }) {
  const s = a.sanction
  const [reply, setReply] = useState<string | null>(null)
  const [open, setOpen] = useState(s.appeal === 'OPEN')
  const { busy, error, run } = useAction()
  const answer = async (accept: boolean) => {
    if (await run(() => answerSanction(s.id, accept, reply!.trim()))) onDone()
  }
  return (
    <li className={cardBox}>
      <p className="flex flex-wrap items-center gap-1.5">
        <Badge tone={s.canceledAt ? 'plain' : 'bad'}>{levelText(s)}</Badge>
        <span className="font-semibold">{a.memberName}</span>
        <span className="text-sm">{CAUSE_NAME[s.cause]}</span>
        <Badge tone={s.byAi ? 'accent' : 'plain'}>{s.byAi ? 'AI' : '관리자'}</Badge>
        <span className={mutedText}>
          {momentText(s.startsAt)} · {standingText(s)}
        </span>
      </p>
      <p className="mt-2 text-sm break-keep">{s.explanation}</p>
      <p className={`mt-1 break-keep ${mutedText}`}>{[s.reasons.join(', '), s.targetLabel, a.basis && `근거: ${a.basis}`].filter(Boolean).join(' · ')}</p>
      {s.appealText && (
        <p className="mt-2 rounded-lg bg-neutral-500/8 px-3 py-2 text-sm break-words whitespace-pre-line">
          <b className="font-semibold">이의신청{a.appealedAt && ` (${momentText(a.appealedAt)})`}</b> {s.appealText}
        </p>
      )}
      {s.appealReply && <p className={`mt-1 break-keep ${mutedText}`}>답: {s.appealReply}</p>}
      {!s.canceledAt &&
        (open ? (
          <div className="mt-3 space-y-2">
            <TextAreaField label="그 사람에게 보일 답" value={reply} onChange={setReply} maxLength={500} rows={2} />
            <ErrorLine error={error} />
            <div className="flex flex-wrap gap-2">
              <button type="button" className={`${primaryButton} h-9 px-4`} disabled={busy || !reply?.trim()} onClick={() => answer(true)}>
                제재 거두기
              </button>
              {s.appeal === 'OPEN' && (
                <button type="button" className={`${plainButton} h-9`} disabled={busy || !reply?.trim()} onClick={() => answer(false)}>
                  그대로 두기
                </button>
              )}
            </div>
          </div>
        ) : (
          <button type="button" className={`${smallButton} mt-3`} onClick={() => setOpen(true)}>
            잘못된 제재 거두기
          </button>
        ))}
    </li>
  )
}
