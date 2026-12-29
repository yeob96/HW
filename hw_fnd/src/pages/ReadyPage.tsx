import { useState } from 'react'
import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom'
import { fetchPresale, fetchRentalNotice } from '../api/client'
import type { TradeType } from '../api/platform'
import { ExternalIcon } from '../components/AuctionSections'
import { StepMark } from '../components/journey/JourneyBar'
import { Page } from '../components/platform/PageParts'
import { cardBox, mutedText, smallButton } from '../components/platform/styles'
import { useFind } from '../store/findStore'
import { useReadyStore } from '../store/readyStore'
import { noticeTitle, periodText } from '../utils/noticePlaces'
import { TRADE_LABEL } from '../utils/platformText'
import { READY_TITLE, type ReadyItem, type ReadyKind, type ReadyLink, isReadyKind, readyKey, readyPhases, readyProgress } from '../utils/readySteps'
import { useLoad } from '../utils/useLoad'

const TRADES: readonly TradeType[] = ['SALE', 'JEONSE', 'MONTHLY']

/** 여정의 마지막 단계 — 계약·신청 전후에 확인할 것을 차례대로. 하나를 확인하면 다음 것이 펼쳐진다 */
export function ReadyPage() {
  const { kind } = useParams()
  if (!isReadyKind(kind)) return <Navigate to="/ready/home" replace />
  return <Ready key={kind} kind={kind} />
}

function Ready({ kind }: { kind: ReadyKind }) {
  const [params, setParams] = useSearchParams()
  const { wish } = useFind()
  const asked = params.get('trade') as TradeType | null
  // 매매·전세·월세 — 고르지 않았으면 조건에서 정한 것으로. 못 정했으면 확인할 것이 가장 많은 전세
  const trade = asked && TRADES.includes(asked) ? asked : (wish?.trades[0] ?? 'JEONSE')
  const phases = readyPhases(kind, trade)
  const list = readyKey(kind, trade)
  const done = useReadyStore((s) => s.done[list]) ?? []
  const toggle = useReadyStore((s) => s.toggle)
  const reset = useReadyStore((s) => s.reset)
  const progress = readyProgress(phases, done)
  /** 눌러서 펼친 것 — 안 골랐으면 다음에 볼 것 */
  const [picked, setPicked] = useState<{ list: string; id: string | null } | null>(null)
  const open = picked?.list === list ? picked.id : progress.next
  const id = params.get('id')
  const text = READY_TITLE[kind]

  return (
    <Page title={text.title} summary={text.about}>
      {kind === 'home' && (
        <div role="radiogroup" aria-label="계약 종류" className="flex rounded-xl bg-neutral-500/12 p-1 sm:max-w-sm">
          {TRADES.map((t) => (
            <button
              key={t}
              type="button"
              role="radio"
              aria-checked={t === trade}
              onClick={() => setParams({ trade: t }, { replace: true })}
              className={`h-9 flex-1 cursor-pointer rounded-lg text-sm transition-colors ${t === trade ? 'bg-white font-bold text-orange-700 shadow-sm dark:bg-neutral-700 dark:text-orange-400' : 'font-medium text-neutral-600 hover:text-neutral-900 dark:text-neutral-300 dark:hover:text-white'}`}
            >
              {TRADE_LABEL[t]}
            </button>
          ))}
        </div>
      )}
      {id && kind !== 'home' && <Notice kind={kind} id={id} />}

      <div className="flex items-center gap-3">
        <div role="progressbar" aria-label="확인한 정도" aria-valuenow={progress.done} aria-valuemin={0} aria-valuemax={progress.total} className="h-2 flex-1 overflow-hidden rounded-full bg-neutral-200 dark:bg-neutral-700">
          <div className="h-full rounded-full bg-[#ea580c] transition-[width] duration-500" style={{ width: `${(progress.done / progress.total) * 100}%` }} />
        </div>
        <p className="text-sm font-semibold tabular-nums">
          {progress.done}/{progress.total}
        </p>
        {progress.done > 0 && (
          <button
            type="button"
            className={smallButton}
            onClick={() => {
              setPicked(null)
              reset(list)
            }}
          >
            처음부터
          </button>
        )}
      </div>

      <ol className="space-y-6">
        {phases.map((p, i) => {
          const ids = p.items.map((x) => `${p.id}.${x.id}`)
          const finished = ids.every((x) => done.includes(x))
          const now = progress.next != null && ids.includes(progress.next)
          return (
            <li key={p.id}>
              <h2 className="mb-2 flex items-center gap-2 text-base font-bold">
                <StepMark big n={i + 1} state={finished ? 'done' : now ? 'now' : 'ahead'} />
                {p.title}
                <span className={`font-normal ${mutedText}`}>
                  {ids.filter((x) => done.includes(x)).length}/{ids.length}
                </span>
              </h2>
              <ul className="divide-y divide-neutral-100 rounded-xl border border-neutral-200 bg-white sm:ml-9 dark:divide-neutral-800 dark:border-neutral-800 dark:bg-neutral-800/40">
                {p.items.map((x) => {
                  const key = `${p.id}.${x.id}`
                  return (
                    <Item
                      key={key}
                      item={x}
                      done={done.includes(key)}
                      next={key === progress.next}
                      open={key === open}
                      onOpen={() => setPicked({ list, id: key === open ? null : key })}
                      onToggle={() => {
                        // 확인하면 다음 것이 저절로 펼쳐진다
                        setPicked(null)
                        toggle(list, key)
                      }}
                    />
                  )
                })}
              </ul>
            </li>
          )
        })}
      </ol>

      {progress.next == null && (
        <div className={`${cardBox} text-center`}>
          <p className="text-base font-bold">모두 확인했어요</p>
          <p className={`mt-1 ${mutedText}`}>계약한 집을 등록해 두면 중요한 날짜를 미리 알려 드려요.</p>
          <Link to="/asset" className="btn-accent mt-3 inline-flex h-11 items-center justify-center rounded-xl px-6 text-sm font-bold">
            부동산 관리로 가기
          </Link>
        </div>
      )}
      <p className={`break-keep ${mutedText}`}>일반적인 순서를 정리한 안내예요. 기한과 조건은 바뀔 수 있으니, 돈을 보내기 전에 해당 기관이나 전문가에게 확인하세요.</p>
    </Page>
  )
}

function Item({ item, done, next, open, onOpen, onToggle }: { item: ReadyItem; done: boolean; next: boolean; open: boolean; onOpen: () => void; onToggle: () => void }) {
  return (
    <li className={open ? 'bg-orange-50/60 first:rounded-t-xl last:rounded-b-xl dark:bg-orange-500/5' : ''}>
      <div className="flex items-start gap-1 px-2">
        <button type="button" role="checkbox" aria-checked={done} aria-label={`${item.title} 확인`} onClick={onToggle} className="flex h-12 w-10 shrink-0 cursor-pointer items-center justify-center">
          <span className={`flex h-6 w-6 items-center justify-center rounded-md border-2 transition-colors ${done ? 'border-[#ea580c] bg-[#ea580c] text-white' : next ? 'border-orange-500' : 'border-neutral-300 dark:border-neutral-600'}`}>
            {done && (
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="m5 12.5 4.5 4.5L19 7.5" />
              </svg>
            )}
          </span>
        </button>
        <button type="button" aria-expanded={open} onClick={onOpen} className="flex min-h-12 min-w-0 flex-1 cursor-pointer items-center gap-2 py-2 pr-2 text-left">
          <span className={`min-w-0 flex-1 text-sm break-keep sm:text-[15px] ${done ? 'text-neutral-400 line-through decoration-1' : open ? 'font-bold' : 'font-medium'}`}>{item.title}</span>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden className={`shrink-0 text-neutral-400 transition-transform ${open ? 'rotate-180' : ''}`}>
            <path d="m6 9 6 6 6-6" />
          </svg>
        </button>
      </div>
      {open && (
        <div className="pr-4 pb-4 pl-13">
          <p className="text-sm leading-relaxed break-keep text-neutral-600 dark:text-neutral-300">{item.body}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {item.links?.map((l) => <Out key={l.to} link={l} />)}
            {!done && (
              <button type="button" onClick={onToggle} className="btn-accent inline-flex h-8 cursor-pointer items-center rounded-lg px-3.5 text-xs font-semibold">
                확인했어요
              </button>
            )}
          </div>
        </div>
      )}
    </li>
  )
}

const Out = ({ link }: { link: ReadyLink }) =>
  link.to.startsWith('/') ? (
    <Link to={link.to} className={`${smallButton} bg-white dark:bg-neutral-900`}>
      {link.label}
    </Link>
  ) : (
    <a href={link.to} target="_blank" rel="noopener noreferrer" className={`${smallButton} gap-1 bg-white dark:bg-neutral-900`}>
      {link.label}
      <ExternalIcon />
    </a>
  )

/** 어느 공고를 준비하는지 — 이름·접수 날짜와 공고 원문 */
function Notice({ kind, id }: { kind: 'presale' | 'rental'; id: string }) {
  const { data } = useLoad(`${kind}:${id}`, async (signal) => {
    if (kind === 'rental') {
      const n = await fetchRentalNotice(id, signal)
      return { name: noticeTitle(n.name), when: n.receiptStart ? `접수 ${periodText(n.receiptStart, n.receiptEnd)}` : n.closeDate ? `접수 마감 ${periodText(n.closeDate, null)}` : null, url: n.url ?? n.myhomeUrl }
    }
    const [house, pblanc = null] = id.split(':')
    const p = await fetchPresale(house, pblanc, signal)
    return { name: noticeTitle(p.houseName ?? '분양 공고'), when: p.receiptStart ? `청약 접수 ${periodText(p.receiptStart, p.receiptEnd)}` : null, url: p.pblancUrl }
  })
  if (!data) return null
  return (
    <div className={`${cardBox} flex flex-wrap items-center gap-3`}>
      <div className="min-w-0 flex-1 basis-56">
        <p className={mutedText}>준비하는 공고</p>
        <p className="mt-0.5 font-bold break-keep">{data.name}</p>
        {data.when && <p className="mt-0.5 text-sm text-orange-700 dark:text-orange-400">{data.when}</p>}
      </div>
      {data.url && <Out link={{ label: '공고 원문 보기', to: data.url }} />}
    </div>
  )
}
