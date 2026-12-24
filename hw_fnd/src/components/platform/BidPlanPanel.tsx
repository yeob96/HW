import { useState } from 'react'
import type { OnbidItemDetail } from '../../api/client'
import {
  type AuctionNote,
  type AuctionNoteInput,
  type BidPlan,
  type BidPlanQuery,
  type CheckItem,
  type CheckResult,
  type NoteStage,
  deleteAuctionNote,
  fetchAuctionNote,
  fetchBidPlan,
  saveAuctionNote,
} from '../../api/platform'
import { useCurrentUser } from '../../store/authStore'
import { AUTH_REQUIRED_MESSAGE, useUiStore } from '../../store/uiStore'
import { formatWon } from '../../utils/format'
import { STAGE_LABEL, signedWon } from '../../utils/platformText'
import { useAction } from '../../utils/useAction'
import { useLoad } from '../../utils/useLoad'
import { ApiProblem } from '../ApiProblem'
import { CautionIcon, WarningIcon } from '../CautionBadges'
import { DetailSection, InfoList } from '../DetailParts'
import { CheckOption, Chip } from '../ListTemplate'
import { MoneyField, NumberField, SelectField, TextAreaField } from './Fields'
import { ErrorLine, Loading, Notes, Stat } from './PageParts'
import { mutedText, primaryButton, smallButton } from './styles'

type Checks = Partial<Record<CheckItem, CheckResult>>

/**
 * 공매 물건 상세의 입찰 준비 — 총비용·예상 이익·상한 입찰가와 권리조사 점검표, 내 노트.
 * 계산은 누구나, 저장은 로그인한 회원만.
 */
export function BidPlanPanel({ item }: { item: OnbidItemDetail }) {
  const user = useCurrentUser()
  // 저장해 둔 노트가 있으면 그 값으로 시작한다. 노트를 못 받아도 계산은 할 수 있게 둔다
  const { data, loading } = useLoad(`${user?.memberId ?? 'guest'}:${item.onbidCltrno}`, async () => ({
    note: user ? await fetchAuctionNote(item.onbidCltrno).catch(() => null) : null,
  }))
  if (item.dspsMthodNm?.includes('임대')) return null
  if (!data || loading) return <Loading />
  return <Panel key={`${user?.memberId ?? 'guest'}:${data.note?.updatedAt ?? ''}`} item={item} note={data.note} />
}

function Panel({ item, note }: { item: OnbidItemDetail; note: AuctionNote | null }) {
  const user = useCurrentUser()
  const openAuthModal = useUiStore((s) => s.openAuthModal)
  const [query, setQuery] = useState<BidPlanQuery>({
    bid: note?.myBid ?? item.lowstBidPrc,
    assumed: note?.assumedCost ?? null,
    repair: note?.repairCost ?? null,
    eviction: note?.evictionCost ?? null,
    loan: note?.loanAmount ?? null,
    loanRate: null,
    months: null,
    houseCount: null,
    regulated: false,
    marginPct: null,
  })
  const [checks, setChecks] = useState<Checks>(() => Object.fromEntries((note?.checklist ?? []).filter((c) => c.result).map((c) => [c.item, c.result])))
  const [stage, setStage] = useState<NoteStage>(note?.stage ?? 'RESEARCH')
  const [memo, setMemo] = useState<string | null>(note?.memo ?? null)
  const [saved, setSaved] = useState(note != null)
  const [dirty, setDirty] = useState(false)
  const { busy, error: failed, run } = useAction()
  const { data: plan, error, loading } = useLoad(JSON.stringify([item.onbidCltrno, query]), (signal) => fetchBidPlan(item.onbidCltrno, query, signal), 300)

  const set = (patch: Partial<BidPlanQuery>) => {
    setQuery((q) => ({ ...q, ...patch }))
    setDirty(true)
  }
  const save = async () => {
    if (!user) {
      openAuthModal(AUTH_REQUIRED_MESSAGE)
      return
    }
    const input: AuctionNoteInput = {
      stage,
      myBid: query.bid,
      assumedCost: query.assumed,
      repairCost: query.repair,
      evictionCost: query.eviction,
      loanAmount: query.loan,
      memo,
      checks: (Object.entries(checks) as [CheckItem, CheckResult][]).map(([k, result]) => ({ item: k, result, memo: null })),
    }
    if (await run(() => saveAuctionNote(item.onbidCltrno, input))) {
      setSaved(true)
      setDirty(false)
    }
  }

  return (
    <>
      <DetailSection title="입찰가 계산" aside={loading ? '셈하는 중…' : '표준세율로 어림한 값'}>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
          <MoneyField label="입찰할 금액" value={query.bid} onChange={(v) => set({ bid: v })} hint="비우면 최저입찰가로 셈해요." />
          <MoneyField label="떠안을 돈" value={query.assumed} onChange={(v) => set({ assumed: v })} hint="대항력 임차인 보증금, 유치권 등" />
          <MoneyField label="수리비" value={query.repair} onChange={(v) => set({ repair: v })} />
          <MoneyField label="내보내는 비용" value={query.eviction} onChange={(v) => set({ eviction: v })} hint="이사비·소송비" />
          <MoneyField label="대출" value={query.loan} onChange={(v) => set({ loan: v })} />
          <NumberField label="대출 금리" unit="%" value={query.loanRate} onChange={(v) => set({ loanRate: v })} />
          <NumberField label="들고 있을 기간" unit="달" integer value={query.months} onChange={(v) => set({ months: v })} />
          <NumberField label="산 뒤 집 수" unit="채" integer value={query.houseCount} onChange={(v) => set({ houseCount: v })} hint="주택이면 취득세가 달라져요." />
          <NumberField label="목표 이익" unit="%" value={query.marginPct} onChange={(v) => set({ marginPct: v })} hint="시세의 몇 %를 남길지" />
        </div>
        <div className="mt-3">
          <CheckOption checked={query.regulated} onChange={(v) => set({ regulated: v })}>
            조정대상지역이에요 (다주택 취득세 중과)
          </CheckOption>
        </div>
        <div className="mt-4 space-y-4">
          {error != null && <ApiProblem error={error} />}
          {plan && error == null && <PlanResult plan={plan} />}
        </div>
      </DetailSection>

      <DetailSection title="권리조사 점검표" aside={`${Object.keys(checks).length} / ${plan?.checklist.length ?? 10} 확인`}>
        <p className={`mb-3 break-keep ${mutedText}`}>온비드 자료에 경고가 없다고 안전한 것은 아니에요. 서류와 현장을 직접 보고 하나씩 표시하세요.</p>
        <ul className="divide-y divide-neutral-100 dark:divide-neutral-800">
          {(plan?.checklist ?? []).map((c) => (
            <li key={c.item} className="flex flex-wrap items-start gap-3 py-3">
              <div className="min-w-0 flex-1 basis-60">
                <p className="flex items-center gap-1.5 text-sm font-semibold">
                  {c.level === 'WARNING' && <WarningIcon size={16} />}
                  {c.level === 'CAUTION' && <CautionIcon size={16} />}
                  {c.label}
                </p>
                {c.messages.map((m) => (
                  <p key={m} className="mt-0.5 text-sm text-orange-700">
                    {m}
                  </p>
                ))}
                <p className={`mt-0.5 break-keep ${mutedText}`}>{c.help}</p>
              </div>
              <div className="flex gap-1.5">
                {(['OK', 'PROBLEM'] as const).map((r) => (
                  <Chip
                    key={r}
                    active={checks[c.item] === r}
                    onClick={() => {
                      setDirty(true)
                      setChecks((all) => {
                        const next = { ...all }
                        if (next[c.item] === r) delete next[c.item]
                        else next[c.item] = r
                        return next
                      })
                    }}
                  >
                    {r === 'OK' ? '괜찮아요' : '문제 있어요'}
                  </Chip>
                ))}
              </div>
            </li>
          ))}
        </ul>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <SelectField
            label="진행 단계"
            value={stage}
            onChange={(v) => {
              if (!v) return
              setStage(v)
              setDirty(true)
            }}
            options={STAGE_LABEL}
          />
          <TextAreaField
            label="메모"
            value={memo}
            onChange={(v) => {
              setMemo(v)
              setDirty(true)
            }}
            maxLength={1000}
            rows={3}
          />
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button type="button" className={primaryButton} disabled={busy || (saved && !dirty)} onClick={save}>
            {saved && !dirty ? '저장했어요' : '내 물건으로 저장'}
          </button>
          {saved && (
            <button
              type="button"
              className={smallButton}
              disabled={busy}
              onClick={async () => {
                if (window.confirm('이 물건의 점검 기록과 메모를 지울까요?') && (await run(() => deleteAuctionNote(item.onbidCltrno)))) {
                  setSaved(false)
                  setChecks({})
                  setMemo(null)
                  setStage('RESEARCH')
                }
              }}
            >
              기록 지우기
            </button>
          )}
          <span className={mutedText}>나만 볼 수 있어요.</span>
        </div>
        <ErrorLine error={failed} />
      </DetailSection>
    </>
  )
}

function PlanResult({ plan: p }: { plan: BidPlan }) {
  const c = p.cost
  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="총비용" value={formatWon(c.total)} note={c.cash !== c.total ? `내 돈 ${formatWon(c.cash)}` : undefined} />
        <Stat label="시세" value={p.marketPrice != null ? formatWon(p.marketPrice) : '모름'} note={p.marketScope ?? p.marketReason} />
        <Stat label="예상 이익" value={p.profit != null ? signedWon(p.profit) : '-'} note={p.roiPct != null ? `내 돈의 ${p.roiPct}% · 양도세 전` : '시세를 알아야 셈할 수 있어요'} />
        <Stat label="상한 입찰가" value={p.maxBid != null ? (p.maxBid > 0 ? formatWon(p.maxBid) : '없음') : '-'} note={p.maxBid === 0 ? `어떤 값에도 ${p.marginPct}%가 남지 않아요` : `이보다 높으면 시세의 ${p.marginPct}%가 안 남아요`} />
      </div>
      <InfoList
        rows={[
          ['입찰가', formatWon(c.bid)],
          ['취득세', `${formatWon(c.acquisitionTax)} (세율 ${c.acquisitionRatePct}% + 부가세)`],
          ['등기 비용', formatWon(c.legal)],
          ['떠안을 돈', c.assumed > 0 ? formatWon(c.assumed) : null],
          ['수리비', c.repair > 0 ? formatWon(c.repair) : null],
          ['내보내는 비용', c.eviction > 0 ? formatWon(c.eviction) : null],
          ['대출 이자', c.interest > 0 ? formatWon(c.interest) : null],
          ['예상 낙찰가', p.expectedBid != null ? `${formatWon(p.expectedBid)} (비슷한 물건의 낙찰가율 ${p.medianRatePct}%)` : null],
        ]}
      />
      <Notes notes={p.notes} />
    </>
  )
}
