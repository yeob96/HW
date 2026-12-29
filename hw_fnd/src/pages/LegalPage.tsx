import { Link, useParams } from 'react-router-dom'
import { useEffect, useState } from 'react'
import type { Block, LegalDoc } from '../legal/doc'
import { POLICY } from '../legal/policy'
import { PRIVACY } from '../legal/privacy'
import { TERMS } from '../legal/terms'
import { TERMS_VERSION } from '../legal/version'
import { useLang } from '../store/langStore'
import { canTranslateHere, translateHere } from '../utils/translateText'
import { NotFoundPage } from './NotFoundPage'

const DOCS = { terms: TERMS, privacy: PRIVACY, policy: POLICY }

/** 이용약관 · 개인정보 처리방침 · 운영정책 */
export function LegalPage() {
  const { doc: key = '' } = useParams()
  if (!(key in DOCS)) return <NotFoundPage />
  return <Doc key={key} doc={DOCS[key as keyof typeof DOCS]} at={key} />
}

function Doc({ doc: original, at }: { doc: LegalDoc; at: string }) {
  const { lang } = useLang()
  const [translated, setTranslated] = useState<LegalDoc | null>(null)
  const doc = translated ?? original
  return (
    <div className="min-h-[calc(100dvh-var(--header-h,57px))] bg-white text-neutral-900 dark:bg-neutral-900 dark:text-neutral-100">
      <div className="mx-auto max-w-3xl px-4 py-6 sm:px-6 sm:py-10">
        <nav aria-label="문서" className="flex flex-wrap gap-1.5">
          {Object.entries(DOCS).map(([k, d]) => (
            <Link
              key={k}
              to={`/legal/${k}`}
              aria-current={k === at ? 'page' : undefined}
              className={`rounded-full border px-3.5 py-1.5 text-sm ${k === at ? 'border-orange-500 bg-orange-500/10 font-semibold text-orange-700' : 'border-neutral-200 text-neutral-600 hover:border-neutral-400 dark:border-neutral-700 dark:text-neutral-300'}`}
            >
              {d.title}
            </Link>
          ))}
        </nav>
        <h1 className="mt-6 text-2xl font-bold">{original.title}</h1>
        {lang !== 'ko' && <Translate doc={original} shown={translated != null} onShow={setTranslated} />}
        <p className="mt-1.5 text-sm break-keep text-neutral-500 dark:text-neutral-400">
          <span data-raw>{doc.summary}</span> 시행일 {TERMS_VERSION.replaceAll('-', '. ')}.
        </p>
        <div data-raw lang={translated ? lang : 'ko'} className="mt-8 space-y-8">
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

/** 한국어가 아닌 화면 — 본문은 한국어 원문이 기준이라 그대로 두고, 원하면 이 기기에서 옮겨 보여 준다 */
function Translate({ doc, shown, onShow }: { doc: LegalDoc; shown: boolean; onShow: (doc: LegalDoc | null) => void }) {
  const { lang } = useLang()
  const [can, setCan] = useState<boolean | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    let alive = true
    void canTranslateHere('ko', lang).then((ok) => alive && setCan(ok))
    return () => {
      alive = false
    }
  }, [lang])

  const press = async () => {
    if (shown) return onShow(null)
    setBusy(true)
    try {
      onShow(await translateDoc(doc, (text) => (/[가-힣]/.test(text) ? translateHere(text, 'ko', lang) : Promise.resolve(text))))
    } catch {
      setCan(false)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="mt-3 rounded-xl border border-neutral-200 px-4 py-3 text-sm break-keep dark:border-neutral-700">
      <p>{shown ? '기계가 옮긴 글이에요. 뜻이 다르면 한국어 원문이 기준이에요.' : '이 문서는 한국어로 쓰였고, 한국어 원문이 기준이에요.'}</p>
      {can ? (
        <button type="button" disabled={busy} onClick={() => void press()} className="mt-2 cursor-pointer font-semibold text-orange-700 underline underline-offset-2 disabled:cursor-default disabled:opacity-60">
          {busy ? '옮기는 중…' : shown ? '원문 보기' : '번역 보기'}
        </button>
      ) : (
        can === false && <p className="mt-1 text-neutral-500 dark:text-neutral-400">이 브라우저에서는 바로 옮길 수 없어요. 화면을 오른쪽 클릭해 브라우저의 번역을 쓰거나, PC 의 크롬에서 열어 주세요.</p>
      )}
    </div>
  )
}

async function translateDoc(doc: LegalDoc, say: (text: string) => Promise<string>): Promise<LegalDoc> {
  const all = async (texts: string[]) => {
    const out: string[] = []
    for (const t of texts) out.push(await say(t))
    return out
  }
  const block = async (b: Block): Promise<Block> => {
    if (typeof b === 'string') return say(b)
    if ('strong' in b) return { strong: await say(b.strong) }
    if ('list' in b) return { list: await all(b.list) }
    const table: string[][] = []
    for (const row of b.table) table.push(await all(row))
    return { table }
  }
  const sections: LegalDoc['sections'] = []
  for (const s of doc.sections) {
    const body: Block[] = []
    for (const b of s.body) body.push(await block(b))
    sections.push({ title: await say(s.title), body })
  }
  return { title: doc.title, summary: await say(doc.summary), sections }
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
