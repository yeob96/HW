import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { FAVORITE_TYPES, type FavoriteType, type FavoriteView, favoriteHref, fetchFavorites } from '../api/client'
import { ApiProblem } from '../components/ApiProblem'
import { FavoriteButton } from '../components/FavoriteButton'
import { type FavoritePin, FavoritesMap } from '../components/FavoritesMap'
import { Empty, LoginGate } from '../components/platform/PageParts'
import { primaryButton } from '../components/platform/styles'
import { useAuthStore } from '../store/authStore'
import { useFind } from '../store/findStore'
import { useWorkplace } from '../store/workplaceStore'
import { type CompareTag, TAG_LABEL, compareTags } from '../utils/compare'
import { FAVORITE_COLOR, FAVORITE_LABEL } from '../utils/favoriteStyle'
import { JOURNEYS, JOURNEY_FAVORITES, isFindKind, journeyOfFavorite } from '../utils/journey'
import { MENUS } from '../utils/menus'
import { dueText } from '../utils/myPlaces'
import { todayKst } from '../utils/noticePlaces'
import { type Compared, useCompareMinutes, useCompared } from '../utils/useCompare'
import { useLoad } from '../utils/useLoad'

type Sort = 'recent' | 'due' | 'price' | 'near'
const SORTS: Record<Sort, string> = { recent: '최근 담은 순', price: '가격 낮은 순', near: '가까운 순', due: '마감 임박 순' }

const keyOf = (f: { targetType: FavoriteType; targetId: string }) => `${f.targetType}:${f.targetId}`

/**
 * 관심 비교 — 하트를 누른 것을 왼쪽 목록에 나란히 놓고 오른쪽 지도에서 자리를 본다.
 * ?for=home|presale|rental|auction 이면 그 목적의 것만 (여정의 세 번째 단계), 없으면 다섯 종류 모두.
 * 목록에서 고르면 지도가 그쪽으로, 핀을 누르면 목록에서 그 항목을 보여 준다. 항목마다 다음 할 일이 하나씩 있다.
 */
export function FavoritesPage() {
  const [params] = useSearchParams()
  const asked = params.get('for')
  const kind = isFindKind(asked) ? asked : null
  const me = useAuthStore((s) => s.me)
  const { guestLikes } = useFind()
  if (!me) {
    return (
      <main className="mx-auto max-w-xl px-4 py-10">
        <h1 className="mb-4 text-center text-xl font-bold">{kind ? '관심 비교' : '관심'}</h1>
        <LoginGate
          text={guestLikes.length > 0 ? `지금까지 좋아요한 ${guestLikes.length}곳을 로그인하면 그대로 옮겨 드려요.` : '마음에 든 것을 담아 두면 여기서 나란히 견줄 수 있어요.'}
          points={['가격과 다니는 곳까지 걸리는 시간을 나란히 봐요', '공고와 물건은 마감이 가까운 순서로 봐요', '새 매물이 올라오면 알림을 보내 드려요']}
          browse={{ label: kind ? `${JOURNEYS[kind][1].label}` : '집 둘러보기', to: kind ? JOURNEYS[kind][1].to : '/find' }}
        >
          {null}
        </LoginGate>
      </main>
    )
  }
  return <Board key={kind ?? 'all'} types={kind ? JOURNEY_FAVORITES[kind] : FAVORITE_TYPES} kind={kind} member={me.id} />
}

function Board({ types: offered, kind, member }: { types: readonly FavoriteType[]; kind: ReturnType<typeof journeyOfFavorite> | null; member: string }) {
  const favorites = useAuthStore((s) => s.favorites)
  const workplace = useWorkplace()
  const { wish } = useFind()
  const total = FAVORITE_TYPES.reduce((n, t) => n + favorites[t].length, 0)
  // 다른 화면에서 담거나 뺀 수가 바뀌면 다시 받는다 (이름·좌표는 서버가 채워 준다)
  const { data, error, loading } = useLoad(`${member}:${total}`, () => fetchFavorites())

  const [type, setType] = useState<FavoriteType | null>(null)
  const [sort, setSort] = useState<Sort>(kind === 'home' || kind == null ? 'recent' : 'due')
  const [selected, setSelected] = useState<string | null>(null)
  const [today] = useState(todayKst)

  // 이 화면에서 하트를 끄면 다시 받기 전에도 바로 빠지게 — 가게의 id 목록으로 거른다
  const live = useMemo(() => (data ?? []).filter((f) => offered.includes(f.targetType) && favorites[f.targetType].includes(f.targetId)), [data, favorites, offered])
  // 가격·이동 시간은 받은 목록으로 한 번만 묻는다 (하트를 하나 끌 때마다 다시 묻지 않게)
  const asking = useMemo(() => (data ?? []).filter((f) => offered.includes(f.targetType)), [data, offered])
  const compared = useCompared(asking).data
  const minutes = useCompareMinutes(asking, workplace ? `${workplace.lat},${workplace.lng}` : null, wish?.commuteMode ?? 'TRANSIT').data

  const facts = useMemo(
    () =>
      live.map((f) => {
        const key = keyOf(f)
        const c = compared?.get(key)
        return { key, group: c?.group ?? '', price: c?.price ?? null, area: c?.area ?? null, minutes: minutes?.get(key) ?? null, due: f.dueDate }
      }),
    [live, compared, minutes],
  )
  const tags = useMemo(() => compareTags(facts, today), [facts, today])
  const shown = useMemo(() => {
    const of = new Map(facts.map((x) => [x.key, x]))
    const list = live.filter((f) => type == null || f.targetType === type)
    if (sort === 'recent') return list
    const value = (f: FavoriteView) => {
      const x = of.get(keyOf(f))
      // 이미 끝난 것은 맨 뒤로
      if (sort === 'due') return f.dueDate ? Date.parse(f.dueDate) + (f.dueDate < today ? 1e13 : 0) : 1e14
      return (sort === 'price' ? x?.price : x?.minutes) ?? Number.MAX_SAFE_INTEGER
    }
    return [...list].sort((a, b) => value(a) - value(b))
  }, [live, facts, type, sort, today])
  const pins: FavoritePin[] = useMemo(
    () => shown.filter((f) => f.lat != null && f.lng != null).map((f) => ({ key: keyOf(f), type: f.targetType, lat: f.lat!, lng: f.lng!, title: f.title ?? f.targetId })),
    [shown],
  )
  const noLocation = shown.length - pins.length
  const sorts = (Object.keys(SORTS) as Sort[]).filter((s) => (s === 'near' ? workplace != null : s === 'due' ? live.some((f) => f.dueDate) : true))

  const select = (key: string) => {
    setSelected(key)
    document.getElementById(`fav-${key}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }

  return (
    <main className="flex flex-col-reverse bg-white text-neutral-900 lg:h-[calc(100dvh-var(--header-h,57px))] lg:flex-row dark:bg-neutral-900 dark:text-neutral-100">
      <section aria-label="관심 목록" className="flex min-h-0 flex-col lg:w-[440px] lg:shrink-0 lg:border-r lg:border-neutral-200 dark:lg:border-neutral-800">
        <header className="space-y-2.5 px-4 pt-4 pb-3">
          <div className="flex items-center gap-2">
            <h1 className="text-lg font-bold">
              {kind ? '관심 비교' : '관심'} <span className="text-orange-600 tabular-nums dark:text-orange-400">{live.length}</span>
            </h1>
            <label className="ml-auto">
              <span className="sr-only">정렬</span>
              <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} className="h-8 rounded-lg border border-neutral-200 bg-white px-2 text-xs dark:border-neutral-700 dark:bg-neutral-900">
                {sorts.map((s) => (
                  <option key={s} value={s}>
                    {SORTS[s]}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {offered.length > 1 && (
            <div className="flex flex-wrap gap-1.5">
              <button type="button" aria-pressed={type == null} onClick={() => setType(null)} className={chip(type == null)}>
                전체 {live.length}
              </button>
              {offered.map((t) => (
                <button key={t} type="button" aria-pressed={type === t} onClick={() => setType(type === t ? null : t)} className={chip(type === t)}>
                  <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: FAVORITE_COLOR[t] }} aria-hidden />
                  {FAVORITE_LABEL[t]} {live.filter((f) => f.targetType === t).length}
                </button>
              ))}
            </div>
          )}
        </header>

        {error != null && (
          <div className="px-4 pb-4">
            <ApiProblem error={error} />
          </div>
        )}
        <ul className="min-h-0 flex-1 space-y-2 px-4 pb-6 lg:overflow-y-auto">
          {loading && !data && <li className="py-10 text-center text-sm text-neutral-400">불러오는 중…</li>}
          {data && shown.length === 0 && (
            <li>
              <Empty
                action={
                  <Link to={kind ? `/find/${kind}` : '/find'} className={primaryButton}>
                    {kind ? `${MENUS[kind].label} 추천 넘겨 보기` : '집 둘러보기'}
                  </Link>
                }
              >
                {live.length === 0 ? '아직 담은 것이 없어요. 마음에 드는 것에 하트를 누르면 여기에 모여요.' : '고른 종류에 담은 것이 없어요.'}
              </Empty>
            </li>
          )}
          {shown.map((f) => {
            const key = keyOf(f)
            return <Row key={key} f={f} active={selected === key} facts={compared?.get(key)} minutes={minutes?.get(key) ?? null} tags={tags.get(key) ?? []} onSelect={() => setSelected(key)} />
          })}
        </ul>
      </section>

      <div className="relative h-[38dvh] min-h-60 lg:h-auto lg:flex-1">
        <FavoritesMap pins={pins} selected={selected} onSelect={select} onUserMove={() => setSelected(null)} />
        {noLocation > 0 && <p className="absolute top-2 left-2 z-10 rounded-md bg-white/90 px-2 py-1 text-xs text-neutral-600 shadow dark:bg-neutral-900/90 dark:text-neutral-300">위치를 모르는 {noLocation}개는 목록에만 있어요</p>}
      </div>
    </main>
  )
}

/** 항목의 다음 할 일 — 여정에서 관심 다음 단계 */
function nextOf(f: FavoriteView, facts: Compared | undefined): { label: string; to: string } {
  const id = encodeURIComponent(f.targetId)
  switch (f.targetType) {
    case 'LISTING':
      return { label: '물어보기', to: favoriteHref('LISTING', f.targetId) }
    case 'COMPLEX':
      return { label: '매물 보기', to: `/listings?complexId=${id}` }
    case 'AUCTION':
      return { label: '권리 확인', to: `/analysis?target=${encodeURIComponent(facts?.target ?? f.targetId)}` }
    default:
      return { label: '신청 준비', to: `/ready/${journeyOfFavorite(f.targetType)}?id=${id}` }
  }
}

function Row({ f, active, facts, minutes, tags, onSelect }: { f: FavoriteView; active: boolean; facts: Compared | undefined; minutes: number | null; tags: readonly CompareTag[]; onSelect: () => void }) {
  const key = keyOf(f)
  const located = f.lat != null && f.lng != null
  const next = nextOf(f, facts)
  return (
    <li
      id={`fav-${key}`}
      className={`rounded-xl border p-3 transition-colors ${active ? 'border-orange-400 bg-orange-50/60 dark:border-orange-500/60 dark:bg-orange-500/10' : 'border-neutral-200 hover:border-neutral-400 dark:border-neutral-800 dark:hover:border-neutral-600'}`}
    >
      <div className="flex items-start gap-2">
        <button type="button" onClick={onSelect} disabled={!located} title={located ? '지도에서 보기' : '위치 정보 없음'} className="min-w-0 flex-1 cursor-pointer text-left disabled:cursor-default">
          <p className="flex items-center gap-1.5 text-xs text-neutral-500 dark:text-neutral-400">
            <span className="inline-block h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: FAVORITE_COLOR[f.targetType] }} aria-hidden />
            <span className="truncate">{f.subtitle ?? FAVORITE_LABEL[f.targetType]}</span>
          </p>
          <p className="mt-1 line-clamp-2 text-sm font-semibold">{f.title ?? f.targetId}</p>
          <p className="mt-0.5 truncate text-xs text-neutral-500 dark:text-neutral-400">{f.address ?? '주소 정보 없음'}</p>
        </button>
        <FavoriteButton type={f.targetType} id={f.targetId} small />
      </div>
      <p className="mt-2 flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-xs text-neutral-600 tabular-nums dark:text-neutral-300">
        {facts?.priceText && <b className="text-sm text-orange-700 dark:text-orange-400">{facts.priceText}</b>}
        {facts?.note && <span>{facts.note}</span>}
        {minutes != null && <span>다니는 곳까지 {minutes}분</span>}
        {f.dueDate && <span className="font-semibold">{dueText(f.dueDate)}</span>}
      </p>
      <div className="mt-2 flex items-center gap-1.5">
        <div className="flex min-w-0 flex-1 flex-wrap gap-1">
          {tags.map((t) => (
            <span key={t} className="rounded-md bg-orange-500/12 px-1.5 py-0.5 text-[11px] font-semibold text-orange-800 dark:text-orange-400">
              {TAG_LABEL[t]}
            </span>
          ))}
        </div>
        <Link to={favoriteHref(f.targetType, f.targetId)} className="flex h-8 shrink-0 items-center rounded-lg px-2.5 text-xs font-medium text-neutral-600 hover:bg-neutral-500/10 dark:text-neutral-300">
          자세히
        </Link>
        <Link to={next.to} className="flex h-8 shrink-0 items-center rounded-lg border border-orange-500 px-3 text-xs font-bold text-orange-700 hover:bg-orange-500/10 dark:border-orange-400 dark:text-orange-400">
          {next.label}
        </Link>
      </div>
    </li>
  )
}

function chip(active: boolean) {
  return [
    'flex h-8 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors',
    active
      ? 'border-orange-500 bg-orange-50 text-orange-700 dark:border-orange-400 dark:bg-orange-500/10'
      : 'border-neutral-200 text-neutral-600 hover:border-neutral-400 dark:border-neutral-700 dark:text-neutral-300 dark:hover:border-neutral-500',
  ].join(' ')
}
