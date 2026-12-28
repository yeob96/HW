import { Link, useParams } from 'react-router-dom'
import type { Block } from '../legal/doc'
import { POLICY } from '../legal/policy'
import { PRIVACY } from '../legal/privacy'
import { TERMS } from '../legal/terms'
import { TERMS_VERSION } from '../legal/version'
import { NotFoundPage } from './NotFoundPage'

const DOCS = { terms: TERMS, privacy: PRIVACY, policy: POLICY }

/** 이용약관 · 개인정보 처리방침 · 운영정책 */
export function LegalPage() {
  const { doc: key = '' } = useParams()
  if (!(key in DOCS)) return <NotFoundPage />
  const doc = DOCS[key as keyof typeof DOCS]
  return (
    <div className="min-h-[calc(100dvh-var(--header-h,57px))] bg-white text-neutral-900 dark:bg-neutral-900 dark:text-neutral-100">
      <div className="mx-auto max-w-3xl px-4 py-6 sm:px-6 sm:py-10">
        <nav aria-label="문서" className="flex flex-wrap gap-1.5">
          {Object.entries(DOCS).map(([k, d]) => (
            <Link
              key={k}
              to={`/legal/${k}`}
              aria-current={k === key ? 'page' : undefined}
              className={`rounded-full border px-3.5 py-1.5 text-sm ${k === key ? 'border-orange-500 bg-orange-500/10 font-semibold text-orange-700' : 'border-neutral-200 text-neutral-600 hover:border-neutral-400 dark:border-neutral-700 dark:text-neutral-300'}`}
            >
              {d.title}
            </Link>
          ))}
        </nav>
        <h1 className="mt-6 text-2xl font-bold">{doc.title}</h1>
        <p className="mt-1.5 text-sm break-keep text-neutral-500 dark:text-neutral-400">
          {doc.summary} 시행일 {TERMS_VERSION.replaceAll('-', '. ')}.
        </p>
        <div className="mt-8 space-y-8">
          {doc.sections.map((s) => (
            <section key={s.title}>
              <h2 className="text-base font-bold">{s.title}</h2>
              <div className="mt-2 space-y-3 text-sm leading-relaxed break-keep text-neutral-700 dark:text-neutral-200">
                {s.body.map((b, i) => (
                  <Part key={i} b={b} />
                ))}
              </div>
            </section>
          ))}
        </div>
      </div>
    </div>
  )
}

function Part({ b }: { b: Block }) {
  if (typeof b === 'string') return <p>{b}</p>
  if ('strong' in b) return <p className="rounded-xl bg-orange-500/8 px-4 py-3 font-semibold text-neutral-900 dark:text-neutral-100">{b.strong}</p>
  if ('list' in b)
    return (
      <ul className="list-disc space-y-1.5 pl-5">
        {b.list.map((t) => (
          <li key={t}>{t}</li>
        ))}
      </ul>
    )
  const [head, ...rows] = b.table
  return (
    // 휴대폰에서도 폭에 맞춘다 — 옆으로 밀어야 하면 셋째 칸('왜'·'얼마나')이 있는 줄도 모른다. 정 안 들어가면 표만 밀린다
    <div className="overflow-x-auto rounded-xl border border-neutral-200 dark:border-neutral-700">
      <table className={`w-full border-collapse text-left text-[13px] break-keep ${head.length > 2 ? 'sm:min-w-md' : ''}`}>
        <thead>
          <tr className="bg-neutral-500/8">
            {head.map((h) => (
              <th key={h} className="px-3 py-2 font-semibold whitespace-nowrap">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r[0]} className="border-t border-neutral-200 align-top dark:border-neutral-700">
              {r.map((c, i) => (
                <td key={i} className={`px-3 py-2 ${i === 0 ? 'w-1/4 font-medium sm:w-2/5 sm:min-w-28' : ''}`}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
