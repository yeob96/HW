import { useMemo } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { type ListingQuery, type TradeType, fetchListings } from '../api/platform'
import { ApiProblem } from '../components/ApiProblem'
import { ListingSearch } from '../components/ListingFilters'
import { ListingMapScreen } from '../components/ListingMapScreen'
import { KindTabs, ListPage, ResultHeader } from '../components/ListTemplate'
import { MapLoading } from '../components/MapLoading'
import { RegionMultiPicker } from '../components/RegionMultiPicker'
import { ListingCardItem } from '../components/platform/ListingCardItem'
import { Empty, Loading } from '../components/platform/PageParts'
import { primaryButton, smallButton } from '../components/platform/styles'
import { useCurrentUser } from '../store/authStore'
import { useMode } from '../store/mode'
import { useSafetyStore } from '../store/safetyStore'
import { LISTING_SORTS, type ListingPatch, listingNarrowed, listingQueryFrom, patchListingParams, tradePatch } from '../utils/listingQuery'
import { TRADE_LABEL } from '../utils/platformText'
import { useLoad } from '../utils/useLoad'
import { useSigungu } from '../utils/useSigungu'
import { type View, useStoredView } from '../utils/useStoredView'

const PAGE_SIZE = 20
const VIEWS: readonly View[] = ['map', 'list']
const TRADES: readonly (readonly [TradeType | 'all', string])[] = [['all', '전체'], ...(Object.entries(TRADE_LABEL) as [TradeType, string][])]

/**
 * 중개 매물 — 집주인과 확인된 중개사무소가 올린 매매·전세·월세.
 * 처음에는 아파트 시세와 같은 지도 화면(ListingMapScreen)으로 열고, 지도 설정(톱니)에서 목록으로 바꾼다 — 고른 보기는 브라우저에 기억한다
 */
export function ListingsPage() {
  const [params, setParams] = useSearchParams()
  const [view, setView] = useStoredView('hw-listings-screen', VIEWS)
  const query = useMemo(() => listingQueryFrom(params), [params])
  const sigungu = useSigungu()
  const update = (patch: ListingPatch) => setParams((p) => patchListingParams(p, patch), { replace: true })

  if (view === 'map') {
    // 주소에 지역이 있으면 그 첫 곳에서 시작한다 — 이름을 알 때까지 잠깐 기다린다
    const code = query.lawdCds?.[0]
    if (code && sigungu.regions.length === 0 && sigungu.error == null) return <MapLoading show />
    return (
      <ListingMapScreen
        query={query}
        update={update}
        onReset={() => setParams({}, { replace: true })}
        startAt={code ? sigungu.pathOf(code) : null}
        onList={(areas) => {
          update({ lawdCds: [...new Set(areas.flatMap(sigungu.codesOf))] })
          setView('list')
          window.scrollTo(0, 0)
        }}
      />
    )
  }
  return (
    <ListPage>
      <ListingList params={params} setParams={setParams} query={query} update={update} sigungu={sigungu} onMap={() => setView('map')} />
    </ListPage>
  )
}

function ListingList({
  params,
  setParams,
  query,
  update,
  sigungu: { tree, pathOf, codesOf },
  onMap,
}: {
  params: URLSearchParams
  setParams: ReturnType<typeof useSearchParams>[1]
  query: ListingQuery
  update: (patch: ListingPatch) => void
  sigungu: ReturnType<typeof useSigungu>
  onMap: () => void
}) {
  const selling = useMode() === 'SELLER'
  const page = Number(params.get('page') ?? 0)
  const { data, error, loading } = useLoad(`${params}#${useCurrentUser()?.memberId ?? ''}#${useSafetyStore((s) => s.version)}`, (signal) => fetchListings({ ...query, page, size: PAGE_SIZE }, signal), 200)
  const goPage = (n: number) => {
    const next = new URLSearchParams(params)
    if (n > 0) next.set('page', String(n))
    else next.delete('page')
    setParams(next)
    window.scrollTo(0, 0)
  }
  const items = data?.items ?? []
  const narrowed = listingNarrowed(query) || (query.lawdCds?.length ?? 0) > 0

  return (
    <>
      <KindTabs
        label="거래 방식"
        tabs={TRADES}
        value={query.tradeType ?? 'all'}
        onChange={(k) => update(tradePatch(k === 'all' ? null : k))}
        aside={
          selling && (
            <Link to="/listings/new" className={primaryButton}>
              매물 올리기
            </Link>
          )
        }
      />
      <p className="mt-3 text-sm break-keep text-neutral-500 dark:text-neutral-400">집주인과 확인된 중개사무소가 올린 매물이에요. 30일 동안 확인하지 않은 매물은 저절로 내려가요.</p>

      <ListingSearch
        region={<RegionMultiPicker regions={tree} depth={2} value={(query.lawdCds ?? []).map(pathOf).filter((p) => p != null)} onChange={(paths) => update({ lawdCds: [...new Set(paths.flatMap(codesOf))] })} />}
        query={query}
        update={update}
        onReset={() => setParams({}, { replace: true })}
      />

      {(query.complexId || query.brokerId) && (
        <p className="mt-3 flex flex-wrap items-center gap-2 text-sm text-orange-700 dark:text-orange-400">
          {query.complexId ? '고른 단지의 매물만 보고 있어요.' : '한 중개사무소의 매물만 보고 있어요.'}
          <button type="button" className={smallButton} onClick={() => update({ complexId: null, brokerId: null })}>
            모두 보기
          </button>
        </p>
      )}

      <ResultHeader
        count={
          <>
            총 <span className="font-semibold text-neutral-900 dark:text-neutral-100">{(data?.total ?? 0).toLocaleString()}</span>건{loading && data && <span className="ml-2 text-neutral-400">찾는 중…</span>}
          </>
        }
        sorts={LISTING_SORTS}
        sort={query.sort ?? 'RECENT'}
        onSort={(v) => update({ sort: v === 'RECENT' ? null : v })}
        view="list"
        onView={(v) => v === 'map' && onMap()}
        views={VIEWS}
      />

      <div className="mt-3">
        {error != null && <ApiProblem error={error} />}
        {!data && error == null && <Loading />}
        {data && error == null && items.length === 0 && (
          <Empty
            action={
              <Link to="/find/home?ask" className={primaryButton}>
                찾는 조건 저장하기
              </Link>
            }
          >
            {narrowed ? '조건에 맞는 매물이 아직 없어요. 찾는 조건을 저장해 두면 올라올 때 알려 드려요.' : '아직 올라온 매물이 없어요. 찾는 조건을 저장해 두면 올라올 때 알려 드려요.'}
          </Empty>
        )}
        {data && error == null && items.length > 0 && (
          <ul className="grid gap-3 lg:grid-cols-2">
            {items.map((l) => (
              <ListingCardItem key={l.id} listing={l} />
            ))}
          </ul>
        )}
        {data && data.totalPages > 1 && (
          <nav className="flex items-center justify-center gap-3 pt-5 text-sm" aria-label="쪽 넘기기">
            <button type="button" className={smallButton} disabled={page <= 0} onClick={() => goPage(page - 1)}>
              이전
            </button>
            <span className="tabular-nums">
              {page + 1} / {data.totalPages}
            </span>
            <button type="button" className={smallButton} disabled={page + 1 >= data.totalPages} onClick={() => goPage(page + 1)}>
              다음
            </button>
          </nav>
        )}
      </div>
    </>
  )
}
