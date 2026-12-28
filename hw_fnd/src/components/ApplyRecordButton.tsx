import { useState } from 'react'
import { Link } from 'react-router-dom'
import { getMemberInfo, saveApplySnapshot } from '../api/memberInfo'
import { useCurrentUser } from '../store/authStore'
import { useEligibilityStore } from '../store/eligibilityStore'
import { EMPTY_PROFILE, type EligibilityProfile, type Judgement } from '../utils/eligibility'
import { profileFromInfo } from '../utils/profileFromInfo'

type Phase = { kind: 'idle' } | { kind: 'busy' } | { kind: 'saved'; verdict: string } | { kind: 'consent' } | { kind: 'error'; message: string }

/**
 * "판정 기록 남기기" — 지금의 내 정보와 이 공고의 신청 자격 판정을 함께 남긴다 (백엔드 POST /api/auth/me/info/snapshots).
 * 나중에 "신청할 때 내 정보가 어땠는지" 를 다시 볼 수 있게. 남긴 기록은 회원정보 → 청약·임대 정보 아래 '신청 기록' 에서 본다.
 * 판정은 목록의 "신청 가능한 공고만" 과 같은 규칙(utils/eligibility.ts) — 내 정보에서 읽은 사실 위에 그 화면에서 고른 조건(소득 구간 등)을 얹는다.
 * 로그인하지 않았으면 그리지 않는다. 청약·임대 정보에 동의하지 않았으면 동의하러 가는 길을 알린다.
 */
export function ApplyRecordButton({
  noticeType,
  noticeId,
  noticeTitle,
  judge,
}: {
  noticeType: 'RENTAL' | 'PRESALE'
  noticeId: string
  noticeTitle: string | null
  judge: (p: EligibilityProfile) => Judgement
}) {
  const user = useCurrentUser()
  const chosen = useEligibilityStore((s) => s.profile)
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' })
  if (!user) return null

  const record = async () => {
    setPhase({ kind: 'busy' })
    try {
      const info = await getMemberInfo()
      if (!info.consented) {
        setPhase({ kind: 'consent' })
        return
      }
      // 내 정보에 적힌 사실이 고른 조건보다 앞선다 — 고른 조건은 내 정보로 알 수 없는 칸(소득 구간 등)만 채운다
      const profile: EligibilityProfile = { ...EMPTY_PROFILE, ...chosen, ...profileFromInfo(info, new Date()) }
      const j = judge(profile)
      // 백엔드 상한 — 공고 이름 200자, 이유는 줄바꿈으로 이어 2000자
      const reasons = (j.via.length > 0 ? [`${j.verdict === '가능' ? '해당 계층' : '확인할 계층'}: ${j.via.join(', ')}`, ...j.reasons] : j.reasons).slice(0, 10).map((r) => r.slice(0, 180))
      await saveApplySnapshot({ noticeType, noticeId, noticeTitle: noticeTitle?.slice(0, 200) ?? null, verdict: j.verdict, reasons })
      setPhase({ kind: 'saved', verdict: j.verdict })
    } catch {
      setPhase({ kind: 'error', message: '기록하지 못했어요. 잠시 뒤 다시 눌러 주세요.' })
    }
  }

  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        onClick={record}
        disabled={phase.kind === 'busy'}
        className="flex h-10 cursor-pointer items-center gap-1.5 rounded-lg border border-neutral-200 px-3 text-sm font-medium text-neutral-700 transition-colors hover:border-neutral-400 hover:text-neutral-900 disabled:cursor-wait disabled:opacity-60 dark:border-neutral-700 dark:text-neutral-200 dark:hover:border-neutral-500 dark:hover:text-neutral-50"
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M9 4h6a1 1 0 0 1 1 1v1H8V5a1 1 0 0 1 1-1Z" />
          <path d="M16 5h2a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h2" />
          <path d="m9 13 2 2 4-4" />
        </svg>
        {phase.kind === 'busy' ? '기록하는 중…' : '판정 기록 남기기'}
      </button>
      {phase.kind === 'saved' && (
        <p className="text-xs text-neutral-500 dark:text-neutral-400" role="status">
          &lsquo;{phase.verdict}&rsquo;(으)로 기록했어요 ·{' '}
          <Link to="/profile?tab=info" className="font-semibold text-orange-600 underline-offset-2 hover:underline dark:text-orange-400">
            회원정보 → 청약·임대 정보
          </Link>
          에서 볼 수 있어요
        </p>
      )}
      {phase.kind === 'consent' && (
        <p className="text-xs text-neutral-500 dark:text-neutral-400" role="status">
          기록하려면{' '}
          <Link to="/profile?tab=info" className="font-semibold text-orange-600 underline-offset-2 hover:underline dark:text-orange-400">
            회원정보 → 청약·임대 정보
          </Link>
          에서 개인정보 수집·이용에 먼저 동의해 주세요
        </p>
      )}
      {phase.kind === 'error' && (
        <p className="text-xs text-red-500" role="alert">
          {phase.message}
        </p>
      )}
    </div>
  )
}
