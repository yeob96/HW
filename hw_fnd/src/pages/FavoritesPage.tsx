import { useMemo, useState } from 'react'
import { FAVORITE_TYPES, type FavoriteType, type FavoriteView, favoriteHref, fetchFavorites } from '../api/client'
import { ApiProblem } from '../components/ApiProblem'
import { FavoriteButton } from '../components/FavoriteButton'
import { type FavoritePin, FavoritesMap } from '../components/FavoritesMap'
import { FAVORITE_COLOR, FAVORITE_LABEL } from '../utils/favoriteStyle'
import { useAuthStore } from '../store/authStore'
import { AUTH_REQUIRED_MESSAGE, useUiStore } from '../store/uiStore'
import { useLoad } from '../utils/useLoad'

type Sort = 'recent' | 'due'

const keyOf = (f: { targetType: FavoriteType; targetId: string }) => `${f.targetType}:${f.targetId}`

/**
 * 관심 탭 — 아파트·경공매·임대·분양에서 하트를 누른 것을 한 지도와 한 목록에 모은다.
 * 목록에서 고르면 지도가 그쪽으로, 핀을 누르면 목록에서 그 항목을 보여 준다.
 */
export function FavoritesPage() {
  const me = useAuthStore((s) => s.me)
  const favorites = useAuthStore((s) => s.favorites)
  const openAuthModal = useUiStore((s) => s.openAuthModal)
  const total = FAVORITE_TYPES.reduce((n, t) => n + favorites[t].length, 0)

  // 다른 화면에서 담거나 뺀 수가 바뀌면 다시 받는다 (이름·좌표는 서버가 채워 준다)
  const { data, error, loading } = useLoad(me ? `${me.id}:${total}` : null, () => fetchFavorites())

  const [types, setTypes] = useState<Set<FavoriteType>>(() => new Set(FAVORITE_TYPES))
  const [sort, setSort] = useState<Sort>('recent')
  const [selected, setSelected] = useState<string | null>(null)

  // 이 화면에서 하트를 끄면 다시 받기 전에도 바로 빠지게 — 가게의 id 목록으로 거른다
  const live = useMemo(
    () => (data ?? []).filter((f) => favorites[f.targetType].includes(f.targetId)),
    [data, favorites],
  )
  const counts = useMemo(() => {
    const c = Object.fromEntries(FAVORITE_TYPES.map((t) => [t, 0])) as Record<FavoriteType, number>
    for (const f of live) c[f.targetType]++
    return c
  }, [live])
  const shown = useMemo(() => {
    const list = live.filter((f) => types.has(f.targetType))
    if (sort === 'due') {
      return [...list].sort((a, b) => (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999'))
    }
    return list
  }, [live, types, sort])
  const pins: FavoritePin[] = useMemo(
    () =>
      shown
        .filter((f) => f.lat != null && f.lng != null)
        .map((f) => ({ key: keyOf(f), type: f.targetType, lat: f.lat!, lng: f.lng!, title: f.title ?? f.targetId })),
    [shown],
  )
  const noLocation = shown.length - pins.length

  if (!me) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-16 text-center">
        <h1 className="text-xl font-bold">관심</h1>
        <p className="mt-3 text-sm text-neutral-500 dark:text-neutral-400">
          아파트·매물·경공매·임대·분양에서 하트를 누른 것을 여기 한 지도에 모아 보여 드려요.
        </p>
        <button type="button" onClick={() => openAuthModal(AUTH_REQUIRED_MESSAGE)} className="btn-accent mt-6 h-10 rounded-lg px-5 text-sm font-semibold">
          로그인
        </button>
      </main>
    )
  }

  const toggleType = (t: FavoriteType) =>
    setTypes((prev) => {
      const next = new Set(prev)
      if (next.has(t)) next.delete(t)
      else next.add(t)
      return next.size === 0 ? new Set(FAVORITE_TYPES) : next
    })

  const select = (key: string) => {
    setSelected(key)
    document.getElementById(`fav-${key}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }

  return (
    <main className="mx-auto max-w-7xl px-3 py-4 sm:px-6">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="mr-2 text-lg font-bold">관심</h1>
        <button
          type="button"
          onClick={() => setTypes(new Set(FAVORITE_TYPES))}
          className={chip(types.size === FAVORITE_TYPES.length)}
        >
          전체 {live.length}
        </button>
        {FAVORITE_TYPES.map((t) => (
          <button key={t} type="button" onClick={() => toggleType(t)} aria-pressed={types.has(t) && types.size < FAVORITE_TYPES.length} className={chip(types.has(t) && types.size < FAVORITE_TYPES.length)}>
            <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: FAVORITE_COLOR[t] }} aria-hidden />
            {FAVORITE_LABEL[t]} {counts[t]}
          </button>
        ))}
        <label className="ml-auto flex items-center gap-1.5 text-xs text-neutral-500 dark:text-neutral-400">
          정렬
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as Sort)}
            className="h-8 rounded-md border border-neutral-200 bg-white px-2 text-xs text-neutral-800 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100"
          >
            <option value="recent">최근 담은 순</option>
            <option value="due">마감 임박 순</option>
          </select>
        </label>
      </div>

      {error != null && (
        <div className="mt-4">
          <ApiProblem error={error} />
        </div>
      )}

      <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="relative h-[50vh] min-h-80 overflow-hidden rounded-xl border border-neutral-200 lg:h-[calc(100vh-10rem)] dark:border-neutral-800">
          <FavoritesMap pins={pins} selected={selected} onSelect={select} onUserMove={() => setSelected(null)} />
          {noLocation > 0 && (
            <p className="absolute top-2 left-2 z-10 rounded-md bg-white/90 px-2 py-1 text-xs text-neutral-600 shadow dark:bg-neutral-900/90 dark:text-neutral-300">
              위치를 모르는 {noLocation}개는 목록에만 있어요
            </p>
          )}
        </div>

        <ul className="space-y-2 lg:h-[calc(100vh-10rem)] lg:overflow-y-auto lg:pr-1">
          {loading && !data && <li className="py-10 text-center text-sm text-neutral-400">불러오는 중…</li>}
          {data && shown.length === 0 && (
            <li className="rounded-xl border border-dashed border-neutral-300 py-10 text-center text-sm text-neutral-500 dark:border-neutral-700 dark:text-neutral-400">
              {live.length === 0 ? '아직 담은 관심이 없어요. 목록이나 상세 화면의 하트를 눌러 보세요.' : '고른 종류에 담은 관심이 없어요.'}
            </li>
          )}
          {shown.map((f) => (
            <FavoriteRow key={keyOf(f)} f={f} active={selected === keyOf(f)} onSelect={() => setSelected(keyOf(f))} />
          ))}
        </ul>
      </div>
    </main>
  )
}

function FavoriteRow({ f, active, onSelect }: { f: FavoriteView; active: boolean; onSelect: () => void }) {
  const key = keyOf(f)
  const located = f.lat != null && f.lng != null
  return (
    <li
      id={`fav-${key}`}
      className={[
        'flex items-start gap-3 rounded-xl border p-3 transition-colors',
        active
          ? 'border-orange-400 bg-orange-50/60 dark:border-orange-500/60 dark:bg-orange-500/10'
          : 'border-neutral-200 hover:border-neutral-400 dark:border-neutral-800 dark:hover:border-neutral-600',
      ].join(' ')}
    >
      <button type="button" onClick={onSelect} disabled={!located} className="min-w-0 flex-1 cursor-pointer text-left disabled:cursor-default" title={located ? '지도에서 보기' : '위치 정보 없음'}>
        <p className="flex items-center gap-1.5 text-xs text-neutral-500 dark:text-neutral-400">
          <span className="inline-block h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: FAVORITE_COLOR[f.targetType] }} aria-hidden />
          <span className="truncate">{f.subtitle ?? FAVORITE_LABEL[f.targetType]}</span>
          {f.dueDate && <span className="ml-auto shrink-0">{dueText(f.dueDate)}</span>}
        </p>
        <p className="mt-1 line-clamp-2 text-sm font-semibold text-neutral-900 dark:text-neutral-50">{f.title ?? f.targetId}</p>
        <p className="mt-0.5 truncate text-xs text-neutral-500 dark:text-neutral-400">
          {f.address ?? '주소 정보 없음'}
          {!located && ' · 지도 위치 없음'}
        </p>
      </button>
      <div className="flex shrink-0 flex-col items-end gap-1.5">
        <FavoriteButton type={f.targetType} id={f.targetId} small />
        <a href={favoriteHref(f.targetType, f.targetId)} target="_blank" rel="noopener" className="text-xs font-medium text-orange-600 hover:underline dark:text-orange-400">
          상세 ↗
        </a>
      </div>
    </li>
  )
}

function chip(active: boolean) {
  return [
    'flex h-8 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors',
    active
      ? 'border-orange-500 bg-orange-50 text-orange-700 dark:border-orange-400 dark:bg-orange-500/10 dark:text-orange-300'
      : 'border-neutral-200 text-neutral-600 hover:border-neutral-400 dark:border-neutral-700 dark:text-neutral-300 dark:hover:border-neutral-500',
  ].join(' ')
}

/** 마감 D-n (지났으면 "마감") */
function dueText(due: string) {
  const today = new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10)
  const left = Math.round((Date.parse(due) - Date.parse(today)) / 86_400_000)
  if (Number.isNaN(left)) return due
  if (left < 0) return '마감'
  return left === 0 ? '오늘 마감' : `D-${left}`
}
