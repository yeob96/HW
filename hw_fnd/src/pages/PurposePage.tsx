import { useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import type { Purpose } from '../api/client'
import { NavIcon } from '../components/NavIcon'
import { ErrorLine, Page } from '../components/platform/PageParts'
import { choosePurpose, usePurpose } from '../store/purposeStore'
import { PURPOSES, PURPOSE_ORDER } from '../utils/purpose'

/** 첫 화면 — 목적을 골랐으면 그 목적의 화면으로, 아니면 고르기 */
export function HomePage() {
  const purpose = usePurpose()
  return purpose ? <Navigate to={PURPOSES[purpose].home} replace /> : <PurposePage />
}

/** 무엇을 하러 왔는지 고르기 */
export function PurposePage() {
  const navigate = useNavigate()
  const current = usePurpose()
  const [error, setError] = useState<string | null>(null)
  const pick = async (purpose: Purpose) => {
    setError(null)
    const result = await choosePurpose(purpose)
    if (result.ok) navigate(PURPOSES[purpose].home)
    else setError(result.error)
  }
  return (
    <Page title="무엇을 도와드릴까요?" summary="고른 목적에 맞춰 첫 화면과 메뉴가 바뀌어요. 위 메뉴에서 언제든 바꿀 수 있어요.">
      <ErrorLine error={error} />
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {PURPOSE_ORDER.map((p) => (
          <li key={p}>
            <button
              type="button"
              onClick={() => pick(p)}
              aria-current={p === current ? 'true' : undefined}
              className={`flex h-full w-full cursor-pointer flex-col gap-2 rounded-xl border p-5 text-left transition-colors ${
                p === current ? 'border-orange-400 bg-orange-50 dark:border-orange-500/60 dark:bg-orange-500/10' : 'border-neutral-200 hover:border-orange-400 dark:border-neutral-800 dark:hover:border-orange-500/60'
              }`}
            >
              <span className="text-orange-600 dark:text-orange-400">
                <NavIcon name={PURPOSES[p].icon} size={28} />
              </span>
              <span className="font-semibold">{PURPOSES[p].label}</span>
              <span className="text-sm break-keep text-neutral-500 dark:text-neutral-400">{PURPOSES[p].summary}</span>
            </button>
          </li>
        ))}
      </ul>
    </Page>
  )
}
