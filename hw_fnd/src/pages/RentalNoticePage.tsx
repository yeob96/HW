import { useEffect, useState } from 'react'
import { type RentalNotice, fetchRentalNotices } from '../api/client'
import { ApiProblem } from '../components/ApiProblem'

const AREAS = ['전국', '서울', '경기', '인천', '부산', '대구', '광주', '대전', '울산', '세종', '강원', '충북', '충남', '전북', '전남', '경북', '경남', '제주']
const STATUSES = ['전체', '공고중', '접수중', '접수마감']

/**
 * LH 임대주택 모집공고 (최근 석 달) — 지역·상태·공고명으로 거르고, 공고를 누르면 LH 청약플러스 공고 상세가 새 탭으로 열린다.
 * 데이터: 한국토지주택공사_분양임대공고문 조회 서비스 (공공데이터포털 활용신청 필요)
 *
 * TODO(임대주택 확장, 당장은 아님 — 2026-12-02 요청):
 *  - 공급기관 확대: LH 만이 아니라 SH(서울주택도시공사)·GH(경기주택도시공사)·지방 도시공사 등 모든 임대주택 공고
 *    (마이홈포털 공공주택 모집공고 등 통합 소스 검토)
 *  - 유형 전부: 국민임대·행복주택·영구임대·장기전세·매입임대·전세임대·공공지원민간임대 … 유형별로 거를 수 있게
 *  - 공매(OnbidMap)처럼 지도로 보기 — 같은 아이소메트릭 지도(isoMap) 위에 공고 단지 위치·히트맵, 목록과 연동
 */
export function RentalNoticePage() {
  const [area, setArea] = useState('전국')
  const [status, setStatus] = useState('전체')
  const [query, setQuery] = useState('')
  const [q, setQ] = useState('')
  const [items, setItems] = useState<RentalNotice[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<unknown>(null)

  // 검색어는 치는 동안 잠깐 기다렸다 찾는다
  useEffect(() => {
    const timer = setTimeout(() => setQ(query.trim()), 300)
    return () => clearTimeout(timer)
  }, [query])

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError(null)
    fetchRentalNotices(
      { area: area === '전국' ? undefined : area, status: status === '전체' ? undefined : status, q: q || undefined },
      controller.signal,
    )
      .then((page) => setItems(page.items))
      .catch((err) => {
        if (!controller.signal.aborted) {
          setItems([])
          setError(err)
        }
      })
      .finally(() => !controller.signal.aborted && setLoading(false))
    return () => controller.abort()
  }, [area, status, q])

  return (
    <div className="min-h-[calc(100vh-57px)] bg-white text-neutral-900 dark:bg-neutral-900 dark:text-neutral-100">
      <div className="mx-auto max-w-4xl px-4 py-6 sm:px-6">
        <h1 className="text-xl font-bold">임대주택 공고</h1>
        <p className="mt-1 text-sm text-neutral-500 dark:text-neutral-400">
          LH 임대주택 모집공고 · 최근 3개월 게시 · 공고를 누르면 LH 청약플러스에서 열려요
        </p>

        <section
          aria-label="공고 검색"
          className="mt-4 space-y-3 rounded-xl border border-neutral-200 bg-neutral-50 p-3 dark:border-neutral-800 dark:bg-neutral-800/40"
        >
          <div className="relative">
            <svg
              aria-hidden
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              className="absolute top-1/2 left-3 -translate-y-1/2 text-neutral-400"
            >
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="공고명 (예: 행복주택, 청년)"
              aria-label="공고명 검색"
              className="h-10 w-full rounded-lg border border-neutral-200 bg-white pr-3 pl-9 text-sm outline-none focus:border-orange-500 dark:border-neutral-700 dark:bg-neutral-900"
            />
          </div>
          <Chips label="지역" options={AREAS} value={area} onChange={setArea} />
          <Chips label="상태" options={STATUSES} value={status} onChange={setStatus} />
        </section>

        <div className="mt-4 flex items-center justify-between text-xs text-neutral-500 dark:text-neutral-400" aria-live="polite">
          <span>
            {loading ? (
              '불러오는 중…'
            ) : error != null ? null : (
              <>
                공고 <span className="font-semibold text-neutral-900 dark:text-neutral-100">{items.length.toLocaleString()}</span>건
              </>
            )}
          </span>
          <span>새로 게시된 공고가 위로</span>
        </div>

        <div className="mt-2">
          {error != null && <ApiProblem error={error} />}
          {!loading && error == null && items.length === 0 && (
            <p className="py-16 text-center text-sm text-neutral-400">조건에 맞는 공고가 없어요</p>
          )}
          <ul className="space-y-2">
            {items.map((n, i) => (
              <li key={`${n.url ?? n.name}-${i}`}>
                <NoticeRow notice={n} />
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  )
}

function Chips({
  label,
  options,
  value,
  onChange,
}: {
  label: string
  options: string[]
  value: string
  onChange: (v: string) => void
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap items-center gap-1.5">
      <span className="mr-1 w-8 shrink-0 text-xs font-medium text-neutral-500 dark:text-neutral-400">{label}</span>
      {options.map((o) => (
        <button
          key={o}
          type="button"
          role="radio"
          aria-checked={value === o}
          onClick={() => onChange(o)}
          className={[
            'cursor-pointer rounded-full border px-3 py-1 text-xs transition-colors',
            value === o
              ? 'border-orange-500 bg-orange-50 font-semibold text-orange-700 dark:border-orange-500/70 dark:bg-orange-500/10 dark:text-orange-400'
              : 'border-neutral-200 bg-white text-neutral-600 hover:border-neutral-300 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-300 dark:hover:border-neutral-600',
          ].join(' ')}
        >
          {o}
        </button>
      ))}
    </div>
  )
}

/** 공고 한 줄 — 유형·상태 배지, 공고명, 지역, 게시일~마감일 (마감까지 며칠) */
function NoticeRow({ notice: n }: { notice: RentalNotice }) {
  const left = daysLeft(n.closeDate)
  const body = (
    <>
      <div className="flex flex-wrap items-center gap-1.5">
        {n.type && (
          <span className="rounded-md bg-neutral-100 px-1.5 py-0.5 text-xs font-medium text-neutral-700 dark:bg-neutral-800 dark:text-neutral-200">
            {n.type}
          </span>
        )}
        {n.status && <StatusBadge status={n.status} />}
        {left != null && left >= 0 && n.status !== '접수마감' && (
          <span className={`text-xs font-semibold ${left <= 3 ? 'text-orange-600 dark:text-orange-400' : 'text-neutral-500 dark:text-neutral-400'}`}>
            {left === 0 ? '오늘 마감' : `D-${left}`}
          </span>
        )}
        <span className="ml-auto text-xs text-neutral-500 dark:text-neutral-400">{n.region ?? '-'}</span>
      </div>
      <p className="mt-1.5 text-sm font-semibold text-neutral-900 group-hover:underline dark:text-neutral-50">{n.name}</p>
      <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
        게시 {n.postedDate ?? '-'} · 마감 {n.closeDate ?? '-'}
      </p>
    </>
  )
  const box =
    'group block rounded-xl border border-neutral-200 p-4 transition-colors dark:border-neutral-800'
  return n.url ? (
    <a href={n.url} target="_blank" rel="noopener noreferrer" className={`${box} hover:border-orange-300 hover:bg-orange-50/40 dark:hover:border-orange-500/40 dark:hover:bg-orange-500/5`}>
      {body}
    </a>
  ) : (
    <div className={box}>{body}</div>
  )
}

function StatusBadge({ status }: { status: string }) {
  const tone =
    status === '접수중'
      ? 'bg-orange-600 text-white dark:bg-orange-500'
      : status === '공고중' || status === '정정공고중'
        ? 'border border-orange-300 text-orange-700 dark:border-orange-500/50 dark:text-orange-400'
        : 'bg-neutral-100 text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400'
  return <span className={`rounded-md px-1.5 py-0.5 text-xs font-medium ${tone}`}>{status}</span>
}

/** 마감까지 남은 날 (오늘 0) */
function daysLeft(date: string | null): number | null {
  if (!date) return null
  const end = new Date(`${date}T00:00:00`)
  if (Number.isNaN(end.getTime())) return null
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  return Math.round((end.getTime() - today.getTime()) / 86_400_000)
}
