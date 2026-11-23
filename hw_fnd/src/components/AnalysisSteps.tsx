import type { AnalysisProvenance, AnalysisStepView, AnalysisView } from '../api/client'

const STEP_STYLE: Record<AnalysisStepView['status'], { mark: string; className: string }> = {
  SUCCESS: { mark: '✓', className: 'text-emerald-600' },
  RUNNING: { mark: '…', className: 'text-sky-600' },
  FAILED: { mark: '✕', className: 'text-red-600' },
  SKIPPED: { mark: '–', className: 'text-slate-400' },
}

const FAILURE_LABEL: Record<NonNullable<AnalysisStepView['failureKind']>, string> = {
  COLLECTION: '자료 수집 실패',
  PARSE: '문서 해석 실패',
  RULE: '규칙 엔진 오류',
  LLM: 'LLM 실패',
  SAVE: '저장 실패',
  UNEXPECTED: '예기치 못한 오류',
}

const STATUS_TEXT: Record<AnalysisView['status'], string> = {
  READY: '접수됨',
  QUEUED: '대기 중',
  PROCESSING: '진행 중',
  RETRYING: '재시도 대기',
  COMPLETED: '완료',
  FAILED: '실패',
  CANCELLED: '취소됨',
}

/** 분석 단계 이력 — 마지막 실행(attempt)의 단계만 보여주고, 이전 실패 시도는 횟수로 알린다 */
export function AnalysisSteps({ view, onCancel, cancelling }: {
  view: AnalysisView
  onCancel?: () => void
  cancelling?: boolean
}) {
  const lastAttempt = Math.max(0, ...view.steps.filter((s) => s.step !== 'EXPLAIN').map((s) => s.attempt))
  const steps = view.steps.filter((s) => s.attempt === lastAttempt || s.step === 'EXPLAIN')
  const running = ['READY', 'QUEUED', 'PROCESSING', 'RETRYING'].includes(view.status)

  return (
    <section className="rounded-lg border border-slate-200 bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-slate-900">
          처리 단계 <span className="ml-1 text-xs font-normal text-slate-500">{STATUS_TEXT[view.status]}</span>
          {running && view.currentStepLabel && (
            <span className="ml-2 text-xs font-normal text-sky-600">· {view.currentStepLabel}</span>
          )}
        </h2>
        {running && onCancel && (
          <button
            onClick={onCancel}
            disabled={cancelling}
            className="cursor-pointer rounded-lg border border-slate-200 px-3 py-1 text-xs text-slate-600 hover:border-slate-300 disabled:opacity-50"
          >
            {cancelling ? '취소 중…' : '분석 취소'}
          </button>
        )}
      </div>

      {view.status === 'RETRYING' && view.nextRetryAt && (
        <p className="mt-2 rounded bg-amber-50 px-3 py-2 text-xs text-amber-700">
          일시 오류로 {new Date(view.nextRetryAt).toLocaleTimeString('ko-KR')}에 다시 시도합니다 ({view.retryCount}번째
          재시도). {view.errorSummary}
        </p>
      )}
      {lastAttempt > 1 && view.status !== 'RETRYING' && (
        <p className="mt-2 text-xs text-slate-400">{lastAttempt}번째 실행 기록입니다.</p>
      )}

      {steps.length === 0 ? (
        <p className="mt-3 text-xs text-slate-400">아직 시작한 단계가 없습니다.</p>
      ) : (
        <ol className="mt-3 space-y-1.5">
          {steps.map((s) => {
            const style = STEP_STYLE[s.status]
            return (
              <li key={`${s.step}-${s.attempt}-${s.startedAt}`} className="flex gap-2 text-sm">
                <span className={`w-4 shrink-0 text-center font-bold ${style.className}`}>{style.mark}</span>
                <div className="min-w-0">
                  <span className={s.status === 'SKIPPED' ? 'text-slate-400' : 'text-slate-800'}>{s.label}</span>
                  {s.status === 'FAILED' && s.failureKind && (
                    <span className="ml-2 rounded bg-red-50 px-1.5 py-0.5 text-[11px] text-red-600">
                      {FAILURE_LABEL[s.failureKind]}
                    </span>
                  )}
                  {s.summary && <p className="text-xs text-slate-500">{s.summary}</p>}
                </div>
              </li>
            )
          })}
        </ol>
      )}
    </section>
  )
}

/** 이 결과가 무엇으로, 언제 기준으로 만들어졌는지 */
export function AnalysisProvenancePanel({ provenance }: { provenance: AnalysisProvenance }) {
  const partial = provenance.completeness === 'PARTIAL'
  const versions = [
    ['규칙', provenance.ruleVersion],
    ['파서', provenance.parserVersion],
    ['결과 형식', provenance.resultSchemaVersion],
    ['설명 모델', provenance.llmModel && `${provenance.llmProvider ?? ''} ${provenance.llmModel}`.trim()],
    ['프롬프트', provenance.promptVersion],
    ['지식 색인', provenance.ragIndexVersion],
  ].filter(([, v]) => v) as [string, string][]

  return (
    <section
      className={[
        'rounded-lg border p-5',
        partial ? 'border-amber-200 bg-amber-50/50' : 'border-slate-200 bg-white',
      ].join(' ')}
    >
      <h2 className="text-sm font-semibold text-slate-900">
        {partial ? '부분 분석입니다' : '분석에 쓴 자료'}
        <span className="ml-2 text-xs font-normal text-slate-500">
          기준일 {provenance.dataAsOf ?? '미확인 (등기부 발급일시를 읽지 못함)'}
        </span>
      </h2>
      {partial && provenance.missingItems.length > 0 && (
        <>
          <p className="mt-2 text-xs text-amber-800">아래 자료 없이 만든 결과라, 이 부분은 직접 확인해야 합니다.</p>
          <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm text-slate-700">
            {provenance.missingItems.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </>
      )}
      <p className="mt-3 text-[11px] text-slate-400">{versions.map(([k, v]) => `${k} ${v}`).join(' · ')}</p>
    </section>
  )
}
