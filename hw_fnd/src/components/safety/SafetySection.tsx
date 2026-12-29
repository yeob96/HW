import { type ReactNode, useState } from 'react'
import { Link } from 'react-router-dom'
import type { FavoriteType } from '../../api/client'
import { type Sanction, appealSanction, fetchBlocks, fetchMyReports, fetchMySanctions, unblockPerson } from '../../api/safety'
import { unhide, useFind } from '../../store/findStore'
import { useAuthStore } from '../../store/authStore'
import { useSafetyStore } from '../../store/safetyStore'
import { CAUSE_NAME, REPORT_STATUS, TARGET_NAME, dayText, levelText, standingText } from '../../utils/safetyText'
import { useAction } from '../../utils/useAction'
import { useLoad } from '../../utils/useLoad'
import { TextAreaField } from '../platform/Fields'
import { Badge, ErrorLine, Switch } from '../platform/PageParts'
import { cardBox, mutedText, primaryButton, smallButton } from '../platform/styles'

/** 회원정보의 '차단·신고' — 차단한 사람, 추천에서 안 보는 것, 내가 한 신고, 내가 받은 제재 */
export function SafetySection() {
  const version = useSafetyStore((s) => s.version)
  return (
    <div className="mt-6 space-y-4 text-neutral-900 dark:text-neutral-100">
      <Sanctions />
      <Blocks key={version} />
      <Hidden />
      <Reports />
      <AiJudgeSwitch />
      <p className={`break-keep ${mutedText}`}>
        무엇이 위반이고 어떻게 처리되는지는{' '}
        <Link to="/legal/policy" className="underline underline-offset-2">
          운영정책
        </Link>
        에 적어 두었어요.
      </p>
    </div>
  )
}

function Box({ title, count, note, children }: { title: string; count?: number; note: string; children: ReactNode }) {
  return (
    <section className={cardBox}>
      <h2 className="text-sm font-semibold">
        {title} {count != null && count > 0 && <span className="text-orange-600 dark:text-orange-400">{count}</span>}
      </h2>
      <p className={`mt-0.5 break-keep ${mutedText}`}>{note}</p>
      <div className="mt-3">{children}</div>
    </section>
  )
}
const None = ({ children }: { children: ReactNode }) => <p className="text-sm text-neutral-500 dark:text-neutral-400">{children}</p>
const Failed = () => <p className="text-sm text-neutral-500 dark:text-neutral-400">불러오지 못했어요. 잠시 뒤 다시 열어 주세요.</p>
const LIST = 'divide-y divide-neutral-100 dark:divide-neutral-800'

function Blocks() {
  const changed = useSafetyStore((s) => s.changed)
  const { data, error } = useLoad('blocks', fetchBlocks)
  const { busy, error: failed, run } = useAction()
  return (
    <Box title="차단한 사람" count={data?.length} note="이 사람의 매물·메시지·글이 나에게 보이지 않고, 서로 채팅을 보낼 수 없어요.">
      {error != null ? (
        <Failed />
      ) : data?.length === 0 ? (
        <None>차단한 사람이 없어요.</None>
      ) : (
        <ul className={LIST}>
          {data?.map((b) => (
            <li key={b.id} className="flex items-center gap-3 py-2">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{b.name}</span>
                <span className={mutedText}>{dayText(b.createdAt)} 차단</span>
              </span>
              <button type="button" className={smallButton} disabled={busy} onClick={async () => (await run(() => unblockPerson(b.id))) && changed()}>
                차단 풀기
              </button>
            </li>
          ))}
        </ul>
      )}
      <ErrorLine error={failed} />
    </Box>
  )
}

const HIDDEN_NAME: Record<FavoriteType, string> = { LISTING: '매물', COMPLEX: '단지', PRESALE: '청약 공고', RENTAL: '임대 공고', AUCTION: '공매 물건' }

function Hidden() {
  const { hidden } = useFind()
  const [all, setAll] = useState(false)
  const shown = all ? hidden : hidden.slice(0, 5)
  return (
    <Box title="추천에서 안 보는 매물" count={hidden.length} note="이 매물만 추천에 나오지 않아요. 올린 사람의 다른 매물은 그대로 보여요.">
      {hidden.length === 0 ? (
        <None>안 보기로 한 매물이 없어요.</None>
      ) : (
        <ul className={LIST}>
          {shown.map((h) => (
            <li key={`${h.type}:${h.id}`} className="flex items-center gap-3 py-2">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{h.title}</span>
                <span className={mutedText}>{HIDDEN_NAME[h.type]}</span>
              </span>
              <button type="button" className={smallButton} onClick={() => unhide(h.type, h.id)}>
                다시 추천받기
              </button>
            </li>
          ))}
        </ul>
      )}
      {!all && hidden.length > shown.length && (
        <button type="button" className={`${smallButton} mt-2 w-full`} onClick={() => setAll(true)}>
          {hidden.length - shown.length}개 더 보기
        </button>
      )}
    </Box>
  )
}

function Reports() {
  const { data, error } = useLoad('mine', fetchMyReports)
  return (
    <Box title="내가 한 신고" count={data?.length} note="상대에게는 누가 신고했는지 알리지 않아요.">
      {error != null ? (
        <Failed />
      ) : data?.length === 0 ? (
        <None>신고한 적이 없어요.</None>
      ) : (
        <ul className={LIST}>
          {data?.map((r) => (
            <li key={r.id} className="py-2.5">
              <div className="flex items-start gap-3">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">
                    {TARGET_NAME[r.targetType]} · {r.label ?? '지워진 글'}
                  </span>
                  <span className={`block break-keep ${mutedText}`}>{r.reasons.join(', ')}</span>
                </span>
                <Badge tone={r.status === 'CONFIRMED' ? 'good' : r.status === 'OPEN' ? 'accent' : 'plain'}>{REPORT_STATUS[r.status]}</Badge>
              </div>
              <p className={`mt-0.5 ${mutedText}`}>
                {dayText(r.createdAt)} 신고{r.handledAt ? ` · ${dayText(r.handledAt)} 처리` : r.track === 'AI' ? ' · AI 가 먼저 보는 중' : ' · 관리자가 보는 중'}
              </p>
            </li>
          ))}
        </ul>
      )}
    </Box>
  )
}

/** 비매너 신고를 AI 가 봐도 되는지 — 끄면 사람이 본다 */
function AiJudgeSwitch() {
  const ok = useAuthStore((s) => s.me?.aiJudgeOk)
  const setAiJudge = useAuthStore((s) => s.setAiJudge)
  const { busy, error, run } = useAction()
  if (ok === undefined) return null
  return (
    <section className={cardBox}>
      <Switch
        on={ok}
        disabled={busy}
        label="비매너 신고를 AI 가 먼저 보기"
        note="끄면 나와 관련된 신고를 AI 에 보내지 않고 사람이 봐요. 조금 더 걸릴 수 있어요."
        onClick={() =>
          run(async () => {
            const saved = await setAiJudge(!ok)
            if (!saved.ok) throw new Error(saved.error)
          })
        }
      />
      <ErrorLine error={error} />
    </section>
  )
}

/** 받은 제재 — 있을 때만 보인다 */
function Sanctions() {
  const [version, setVersion] = useState(0)
  const { data } = useLoad(`sanctions#${version}`, fetchMySanctions)
  if (!data || data.length === 0) return null
  return (
    <Box title="내가 받은 제재" count={data.length} note="사실과 다르면 30일 안에 한 번 이의신청할 수 있어요. AI 가 정한 것도 관리자가 다시 봐요.">
      <ul className={LIST}>
        {data.map((s) => (
          <SanctionItem key={s.id} s={s} onDone={() => setVersion((v) => v + 1)} />
        ))}
      </ul>
    </Box>
  )
}

function SanctionItem({ s, onDone }: { s: Sanction; onDone: () => void }) {
  const [open, setOpen] = useState(false)
  const [text, setText] = useState<string | null>(null)
  const { busy, error, run } = useAction()
  return (
    <li className="py-3">
      <p className="flex flex-wrap items-center gap-1.5">
        <Badge tone={s.canceledAt ? 'plain' : 'bad'}>{levelText(s)}</Badge>
        <span className="text-sm font-medium">{CAUSE_NAME[s.cause]}</span>
        <span className={mutedText}>{standingText(s)}</span>
      </p>
      <p className="mt-1.5 text-sm break-keep">{s.explanation}</p>
      <p className={`mt-1 break-keep ${mutedText}`}>
        {[s.reasons.join(', '), s.targetLabel, `${dayText(s.startsAt)} ${s.byAi ? 'AI 가 판단' : '관리자가 판단'}`].filter(Boolean).join(' · ')}
      </p>
      {s.appeal && (
        <div className="mt-2 rounded-lg bg-neutral-500/8 px-3 py-2 text-[13px] break-keep">
          <p>
            <b className="font-semibold">이의신청</b> <span translate="no">{s.appealText}</span>
          </p>
          <p className="mt-1">
            <b className="font-semibold">{s.appeal === 'OPEN' ? '관리자가 보고 있어요' : s.appeal === 'ACCEPTED' ? '받아들였어요' : '그대로 두기로 했어요'}</b> <span translate="no">{s.appealReply}</span>
          </p>
        </div>
      )}
      {s.canAppeal &&
        (open ? (
          <div className="mt-3 space-y-2">
            <TextAreaField label="무엇이 사실과 다른가요?" value={text} onChange={setText} maxLength={1000} rows={4} />
            <ErrorLine error={error} />
            <div className="flex gap-2">
              <button type="button" className={smallButton} onClick={() => setOpen(false)}>
                취소
              </button>
              <button type="button" className={`${primaryButton} h-8 px-3 text-xs`} disabled={busy || !text?.trim()} onClick={async () => (await run(() => appealSanction(s.id, text!.trim()))) && onDone()}>
                이의신청 보내기
              </button>
            </div>
          </div>
        ) : (
          <button type="button" className={`${smallButton} mt-2`} onClick={() => setOpen(true)}>
            이의신청하기 ({dayText(s.appealUntil)}까지)
          </button>
        ))}
    </li>
  )
}
