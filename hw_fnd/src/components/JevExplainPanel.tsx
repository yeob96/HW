import { useState } from 'react'
import { type RegistryExplanation, explainAnalysis } from '../api/client'
import { ApiProblem } from './ApiProblem'

/**
 * 규칙 기반 권리분석 결과를 JEV(LLM)가 쉬운 말로 풀어준다.
 * 권리자 이름은 서버가 가려서 보낸다. LLM 이 판정을 바꾸지 못하게 그래프가 막는다.
 */
export function JevExplainPanel({ analysisId }: { analysisId: string }) {
  const [data, setData] = useState<RegistryExplanation | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<unknown>(null)

  // 다른 분석으로 바뀌면 앞 설명을 비운다 — 그리는 중에 바로 맞춘다
  const [prevId, setPrevId] = useState(analysisId)
  if (analysisId !== prevId) {
    setPrevId(analysisId)
    setData(null)
    setError(null)
  }

  const run = async (refresh = false) => {
    setLoading(true)
    setError(null)
    try {
      setData(await explainAnalysis(analysisId, refresh))
    } catch (err) {
      setError(err)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4">
      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold text-emerald-800">🤖 JEV 쉬운 설명</p>
        {!data && (
          <button
            onClick={() => run()}
            disabled={loading}
            className="cursor-pointer rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-60"
          >
            {loading ? '작성 중…' : '쉬운 말로 풀어보기'}
          </button>
        )}
        {data && !data.llm.used && (
          <button onClick={() => run(true)} className="cursor-pointer text-xs text-emerald-700 hover:underline">
            다시 시도
          </button>
        )}
      </div>

      {error != null && (
        <div className="mt-3">
          <ApiProblem error={error} />
        </div>
      )}

      {data && !data.llm.used && <p className="mt-3 text-xs text-amber-700">{data.llm.note}</p>}

      {data && data.llm.used && (
        <div className="mt-3 space-y-3 text-sm text-slate-700">
          <p className="leading-relaxed">{data.summary}</p>
          {data.keyPoints.length > 0 && (
            <div>
              <p className="text-xs font-semibold text-slate-500">핵심</p>
              <ul className="mt-1 list-disc space-y-1 pl-5">
                {data.keyPoints.map((k, i) => (
                  <li key={i}>{k}</li>
                ))}
              </ul>
            </div>
          )}
          {data.checklist.length > 0 && (
            <div>
              <p className="text-xs font-semibold text-slate-500">입찰 전 확인할 것</p>
              <ul className="mt-1 space-y-1">
                {data.checklist.map((k, i) => (
                  <li key={i}>☐ {k}</li>
                ))}
              </ul>
            </div>
          )}
          <p className="text-xs text-slate-400">{data.llm.note} · 권리자 이름은 가린 뒤 보냈어요.</p>
        </div>
      )}
    </div>
  )
}
