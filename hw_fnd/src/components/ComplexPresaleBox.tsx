import { useState } from 'react'
import { type PresaleType, fetchComplexPresale, fetchPresaleNotice } from '../api/client'
import { formatManwon } from '../utils/format'
import { useLoad } from '../utils/useLoad'
import { typeName } from '../utils/presaleRight'

/** 처음에 보이는 주택형 수 — 나머지는 '더 보기' */
const FIRST_ROWS = 6

/**
 * 아파트 시세 단지 창의 '분양 당시 정보 · 경쟁률' 칸 — 청약홈의 그때 공고(주택형별 분양가·공급세대·1순위 경쟁률·당첨가점).
 * 청약홈에는 2020년 2월 공고부터 있어 그 전에 분양한 단지나 공고를 확실히 잇지 못한 단지는 칸을 두지 않는다.
 * 짓고 있는 곳(가진 분양권)은 단지 대신 공고 번호로 부른다.
 * area(지금 보는 전용면적)와 같은 크기의 줄은 굵게 — 모든 줄이 같은 크기면 굵게 하지 않는다
 */
export function ComplexPresaleBox({ area, className = '', ...of }: ({ complexId: string } | { noticeNo: string }) & { area: number | null; className?: string }) {
  const key = 'noticeNo' in of ? `notice:${of.noticeNo}` : `presale:${of.complexId}`
  const loaded = useLoad(key, (signal) => ('noticeNo' in of ? fetchPresaleNotice(of.noticeNo, signal) : fetchComplexPresale(of.complexId, signal)))
  /** 다 펼친 단지 — 단지를 바꾸면 다시 접힌다 */
  const [opened, setOpened] = useState<string | null>(null)
  const p = loaded.loading || loaded.error ? null : loaded.data
  if (!p?.available) return null

  const all = opened === key
  const types = [...p.types].sort((a, b) => typeName(a).localeCompare(typeName(b), 'ko', { numeric: true }))
  const rows = all ? types : types.slice(0, FIRST_ROWS)
  // 공고에서 고른 면적이면 그 주택형만 짙게 — 단지의 면적은 반올림이 섞여 비슷한 것까지
  const near = 'noticeNo' in of && p.types.some((t) => area != null && Math.abs(t.area - area) < 0.005) ? 0.005 : 1
  const same = (t: PresaleType) => area != null && Math.abs(t.area - area) < near
  const marking = !types.every(same)
  const facts = [
    p.announced && `${month(p.announced)} 모집공고`,
    p.moveIn && `${month(p.moveIn)} 입주 예정`,
    p.households != null && `${p.households.toLocaleString()}세대 분양`,
    p.kind,
  ].filter(Boolean)

  return (
    <section aria-label="분양 당시 정보" className={`rounded-xl border border-neutral-300/70 p-3 dark:border-neutral-700/70 ${className}`}>
      <p className="text-sm font-semibold">분양 당시 정보 · 경쟁률</p>
      <p className="mt-1 text-xs break-keep text-neutral-500 dark:text-neutral-400">
        {p.name} · {facts.join(' · ')}
      </p>
      <table className="mt-2 w-full text-right text-[12px] tabular-nums">
        <thead className="text-[11px] text-neutral-400">
          <tr className="border-b border-neutral-500/15">
            <th className="py-1 text-left font-normal">타입</th>
            <th className="font-normal">최고 분양가</th>
            <th className="font-normal">공급</th>
            <th className="font-normal">1순위 경쟁률</th>
            <th className="font-normal">당첨가점</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((t) => (
            <tr key={t.type} className={`border-b border-neutral-500/10 ${marking && same(t) ? 'bg-orange-500/10 font-semibold' : ''}`}>
              <td className="py-1 text-left">{typeName(t)}</td>
              <td className="whitespace-nowrap">{price(t.price)}</td>
              <td title={`일반 ${t.general ?? 0} · 특별 ${t.special ?? 0}`}>{((t.general ?? 0) + (t.special ?? 0)).toLocaleString()}</td>
              <td className="whitespace-nowrap">{rate(t.rate)}</td>
              <td className="whitespace-nowrap">{t.scoreMin != null && t.scoreMax != null ? `${t.scoreMin}~${t.scoreMax}` : '-'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {p.types.length > FIRST_ROWS && (
        <button type="button" onClick={() => setOpened(all ? null : key)} className="mt-1.5 w-full text-center text-xs text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200">
          {all ? '접기' : `주택형 ${p.types.length - FIRST_ROWS}개 더 보기`}
        </button>
      )}
      <p className="mt-1.5 text-[10px] break-keep text-neutral-400">
        청약홈 기준 · 경쟁률은 1순위 접수 ÷ 일반공급, 가점은 최저~최고
        {p.url && (
          <>
            {' · '}
            <a href={p.url} target="_blank" rel="noreferrer" className="underline underline-offset-2">
              공고 보기
            </a>
          </>
        )}
      </p>
    </section>
  )
}

/** '2020-05-21' · '2022-09' → '2020.05' */
function month(date: string): string {
  return date.slice(0, 7).replace('-', '.')
}

/** 만원 → '5억 7,130' (1억이 안 되면 '9,800만원') */
function price(manwon: number | null): string {
  if (manwon == null) return '-'
  return manwon >= 10000 ? formatManwon(manwon).replace('만원', '') : formatManwon(manwon)
}

function rate(value: number | null): string {
  if (value == null) return '-'
  return value < 1 ? '미달' : `${value.toLocaleString()}:1`
}
