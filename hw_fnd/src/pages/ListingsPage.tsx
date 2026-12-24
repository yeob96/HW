import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { type ListingQuery, type ListingSort, type PropertyType, type TradeType, fetchListings } from '../api/platform'
import { ApiProblem } from '../components/ApiProblem'
import { FavoritesMap } from '../components/FavoritesMap'
import { CheckOption, Chip, ChipGroup } from '../components/ListTemplate'
import { MoneyField, NumberField, SelectField, SigunguField, TextField } from '../components/platform/Fields'
import { ListingCardItem } from '../components/platform/ListingCardItem'
import { Empty, Loading, Page } from '../components/platform/PageParts'
import { cardBox, plainButton, primaryButton, smallButton } from '../components/platform/styles'
import { usePurpose } from '../store/purposeStore'
import { PROPERTY_LABEL, TRADE_LABEL } from '../utils/platformText'
import { useLoad } from '../utils/useLoad'

const SORT_LABEL: Record<ListingSort, string> = { RECENT: '최근 확인순', PRICE_ASC: '낮은 가격순', PRICE_DESC: '높은 가격순', AREA_DESC: '넓은 순' }
const PAGE_SIZE = 20

/** 주소(쿼리)에 담긴 조건 — 새로 고치거나 주소를 보내도 같은 목록이 열린다 */
function queryFrom(p: URLSearchParams): ListingQuery {
  const num = (k: string) => (p.get(k) ? Number(p.get(k)) : null)
  return {
    tradeType: p.get('tradeType') as TradeType | null,
    propertyType: p.get('propertyType') as PropertyType | null,
    lawdCds: p.get('lawdCds')?.split(',').filter(Boolean) ?? [],
    complexId: p.get('complexId'),
    brokerId: p.get('brokerId'),
    postedAs: p.get('postedAs') as 'OWNER' | 'BROKER' | null,
    priceMin: num('priceMin'),
    priceMax: num('priceMax'),
    rentMax: num('rentMax'),
    areaMin: num('areaMin'),
    areaMax: num('areaMax'),
    roomsMin: num('roomsMin'),
    q: p.get('q') ?? '',
    sort: (p.get('sort') as ListingSort | null) ?? 'RECENT',
  }
}

/** 중개 매물 — 집주인과 확인된 중개사무소가 올린 매매·전세·월세 */
export function ListingsPage() {
  const [params, setParams] = useSearchParams()
  const purpose = usePurpose()
  const query = useMemo(() => queryFrom(params), [params])
  const page = Number(params.get('page') ?? 0)
  const [map, setMap] = useState(false)
  const [selected, setSelected] = useState<string | null>(null)
  const { data, error, loading } = useLoad(params.toString() || 'all', (signal) => fetchListings({ ...query, page, size: PAGE_SIZE }, signal), 200)

  /** 조건을 바꾸면 첫 쪽부터 */
  const update = (patch: Partial<Record<keyof ListingQuery, string | number | string[] | null>>) => {
    const next = new URLSearchParams(params)
    next.delete('page')
    for (const [k, v] of Object.entries(patch)) {
      if (v == null || v === '' || (Array.isArray(v) && v.length === 0)) next.delete(k)
      else next.set(k, Array.isArray(v) ? v.join(',') : String(v))
    }
    setParams(next, { replace: true })
  }
  const goPage = (n: number) => {
    const next = new URLSearchParams(params)
    if (n > 0) next.set('page', String(n))
    else next.delete('page')
    setParams(next)
    window.scrollTo(0, 0)
  }

  const items = data?.items ?? []
  const pins = items.flatMap((l) => (l.lat != null && l.lng != null ? [{ key: l.id, type: 'LISTING' as const, lat: l.lat, lng: l.lng, title: l.title }] : []))
  const narrowed = [...params.keys()].some((k) => k !== 'sort' && k !== 'page')

  return (
    <Page
      title="중개 매물"
      summary="집주인과 확인된 중개사무소가 올린 매물이에요. 30일 동안 확인하지 않은 매물은 저절로 내려가요."
      actions={
        <>
          <button type="button" className={plainButton} aria-pressed={map} onClick={() => setMap((v) => !v)}>
            {map ? '지도 접기' : '지도로 보기'}
          </button>
          <Link to="/listings/new" className={purpose === 'SELL' || purpose === 'BROKER' ? primaryButton : plainButton}>
            매물 올리기
          </Link>
        </>
      }
    >
      <section className={`${cardBox} space-y-3`} aria-label="매물 조건">
        <ChipGroup label="거래 방식">
          <Chip active={!query.tradeType} onClick={() => update({ tradeType: null, priceMin: null, priceMax: null, rentMax: null })}>
            전체
          </Chip>
          {(Object.keys(TRADE_LABEL) as TradeType[]).map((t) => (
            <Chip key={t} active={query.tradeType === t} onClick={() => update({ tradeType: t, rentMax: t === 'MONTHLY' ? (query.rentMax ?? null) : null })}>
              {TRADE_LABEL[t]}
            </Chip>
          ))}
        </ChipGroup>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <SigunguField label="지역" value={query.lawdCds ?? []} onChange={(v) => update({ lawdCds: v })} max={25} />
          <TextField label="이름·주소" value={query.q ?? ''} onChange={(v) => update({ q: v })} placeholder="단지 이름, 동네" maxLength={50} />
          <SelectField label="종류" value={query.propertyType ?? null} onChange={(v) => update({ propertyType: v })} options={PROPERTY_LABEL} empty="상관없음" />
          <MoneyField label={query.tradeType === 'SALE' ? '최소 가격' : query.tradeType ? '최소 보증금' : '최소 가격·보증금'} value={query.priceMin ?? null} onChange={(v) => update({ priceMin: v })} />
          <MoneyField label={query.tradeType === 'SALE' ? '최대 가격' : query.tradeType ? '최대 보증금' : '최대 가격·보증금'} value={query.priceMax ?? null} onChange={(v) => update({ priceMax: v })} />
          {query.tradeType === 'MONTHLY' && <MoneyField label="최대 월세" value={query.rentMax ?? null} onChange={(v) => update({ rentMax: v })} />}
          <NumberField label="최소 면적" unit="㎡" value={query.areaMin ?? null} onChange={(v) => update({ areaMin: v })} />
          <NumberField label="방 수" unit="개↑" integer value={query.roomsMin ?? null} onChange={(v) => update({ roomsMin: v })} />
          <SelectField label="정렬" value={query.sort ?? 'RECENT'} onChange={(v) => update({ sort: v === 'RECENT' ? null : v })} options={SORT_LABEL} />
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <CheckOption checked={query.postedAs === 'OWNER'} onChange={(v) => update({ postedAs: v ? 'OWNER' : null })}>
            집주인이 직접 올린 매물만
          </CheckOption>
          {narrowed && (
            <button type="button" className={`${smallButton} ml-auto`} onClick={() => setParams({}, { replace: true })}>
              조건 모두 지우기
            </button>
          )}
        </div>
        {(query.complexId || query.brokerId) && (
          <p className="text-xs text-orange-700">{query.complexId ? '고른 단지의 매물만 보고 있어요.' : '한 중개사무소의 매물만 보고 있어요.'}</p>
        )}
      </section>

      {error != null && <ApiProblem error={error} />}
      {!data && error == null && <Loading />}
      {data && error == null && (
        <>
          <p className="text-sm" aria-live="polite">
            매물 <b>{data.total.toLocaleString()}</b>건{loading && <span className="ml-2 text-neutral-400">찾는 중…</span>}
          </p>
          {map &&
            (pins.length > 0 ? (
              <FavoritesMap pins={pins} selected={selected} onSelect={setSelected} className="h-80 overflow-hidden rounded-xl border border-neutral-200 dark:border-neutral-800" />
            ) : (
              <Empty>이 쪽에는 위치를 아는 매물이 없어요.</Empty>
            ))}
          {items.length === 0 ? (
            <Empty
              action={
                <Link to="/buy" className={primaryButton}>
                  찾는 조건 저장하기
                </Link>
              }
            >
              {narrowed ? '조건에 맞는 매물이 아직 없어요. 찾는 조건을 저장해 두면 올라올 때 알려 드려요.' : '아직 올라온 매물이 없어요. 찾는 조건을 저장해 두면 올라올 때 알려 드려요.'}
            </Empty>
          ) : (
            <ul className="grid gap-3 lg:grid-cols-2">
              {/* 지도에서 고른 매물을 맨 앞으로 */}
              {[...items].sort((a, b) => Number(b.id === selected) - Number(a.id === selected)).map((l) => (
                <ListingCardItem key={l.id} listing={l} />
              ))}
            </ul>
          )}
          {data.totalPages > 1 && (
            <nav className="flex items-center justify-center gap-3 pt-2 text-sm" aria-label="쪽 넘기기">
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
        </>
      )}
    </Page>
  )
}
