import { useMemo } from 'react'
import { fetchPickedComplexes } from '../api/client'
import { fetchAssets } from '../api/platform'
import { useAuthStore } from '../store/authStore'
import { type MyItem, favoriteItems, homeItems } from './myPlaces'
import { useHomeCompare } from './useHomeCompare'
import { useLoad } from './useLoad'

/** 한 번에 묻는 단지 수 — 서버 상한과 같다 */
const MAX_COMPLEXES = 200

export interface MyPlaces {
  /** 로그인한 회원 — 손님이면 null */
  member: string | null
  /** 관심 다섯 종류 (최근에 담은 것부터) — 아직 받는 중이면 null */
  favorites: MyItem[] | null
  /** 내 집·자산에 등록한 집 (지금 사는 집부터) — 아직 받는 중이면 null */
  homes: MyItem[] | null
}

/**
 * 로그인한 사람의 관심·내 집 — 시세 지도의 내 목록. 단지 시세까지 받은 뒤에 준다 (이름만 떴다가 창이 바뀌지 않게).
 * keep: 하트를 껐어도 목록에 남겨 둘 것 (지금 보고 있는 것)
 */
export function useMyPlaces(keep: string | null): MyPlaces {
  const member = useAuthStore((s) => s.me?.id ?? null)
  const views = useAuthStore((s) => s.favoriteViews)
  const liked = useAuthStore((s) => s.favorites)
  const assets = useLoad(member ? `assets|${member}` : null, (signal) => fetchAssets(signal))
  // 못 받으면 등록한 집이 없는 것으로 — 지도는 그대로 쓸 수 있게
  const owned = useMemo(() => (member == null || assets.loading ? null : assets.error != null ? [] : (assets.data?.items ?? [])), [member, assets.loading, assets.error, assets.data])

  const ids = useMemo(() => {
    const all = [...(views ?? []).filter((v) => v.targetType === 'COMPLEX').map((v) => v.targetId), ...(owned ?? []).flatMap((a) => a.property.complexId ?? [])]
    return [...new Set(all)].slice(0, MAX_COMPLEXES)
  }, [views, owned])
  const picked = useLoad(ids.length ? ids.join(',') : null, (signal) => fetchPickedComplexes(ids, signal))
  const complexes = useMemo(() => new Map((picked.data ?? []).map((c) => [c.id, c])), [picked.data])
  /** 목록에 든 단지를 한 번이라도 물어봤는지 — 하나 더 담은 것 때문에 다시 묻는 동안 목록이 사라지지 않게, 처음에만 기다린다 */
  const waiting = picked.loading && picked.data == null

  const all = useMemo(() => (member == null || views == null || waiting ? null : favoriteItems(views, complexes)), [member, views, waiting, complexes])
  const favorites = useMemo(() => {
    const live = all?.filter((i) => i.kind !== 'HOME' && (liked[i.kind].includes(i.id) || i.key === keep))
    // 뺀 것이 없으면 같은 목록 그대로 — 고를 때마다 지도의 핀·대지를 다시 그리지 않게
    return live && live.length === all?.length ? all : (live ?? null)
  }, [all, liked, keep])
  const compared = useHomeCompare(owned?.find((a) => a.property.residence)?.property ?? null)
  const homes = useMemo(() => (owned == null || waiting ? null : homeItems(owned, complexes, compared)), [owned, waiting, complexes, compared])
  return { member, favorites, homes }
}
