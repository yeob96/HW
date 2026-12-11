import { useEffect, useMemo, useState } from 'react'
import { type NoticeImage, lhImageUrl } from '../api/client'
import { DetailSection } from './DetailParts'

/**
 * LH 공고의 단지 이미지 — LH 청약플러스 공고 화면의 '단지 관련 이미지 정보'처럼 평면도·지역조감도·단지조감도·단지배치도·기타로 나눠 보여 준다.
 * 단지가 여럿이면 단지를 먼저 고른다. 그림을 누르면 크게 (← → 로 넘기고 Esc·바깥을 누르면 닫힘).
 * 데이터: LH 공고별 상세정보 API 의 단지 첨부(dsSbdAhfl) — 구분 이름이 공고마다 조금씩 달라(호실사진·지구조감도·배치도 …) 아래 표로 묶는다.
 * 오래된 공고는 LH 서버에서 그림 파일이 지워져 있기도 하다 (LH 화면도 '이미지 없음') — 못 불러온 그림은 빼고, 다 빠지면 칸째 숨긴다.
 */
const TABS = ['평면도', '지역조감도', '단지조감도', '단지배치도', '기타'] as const
type Tab = (typeof TABS)[number]

function tabOf(kind: string | null): Tab {
  const k = kind ?? ''
  if (k.includes('평면') || k.includes('호실')) return '평면도'
  if (k.includes('지역') || k.includes('지구')) return '지역조감도'
  if (k.includes('조감')) return '단지조감도'
  if (k.includes('배치')) return '단지배치도'
  return '기타'
}

/** 파일 이름에서 확장자·"-확대이미지" 를 뗀 그림 이름 (예: 44평면.jpg → 44평면) */
function caption(img: NoticeImage): string {
  const name = (img.name ?? '').replace(/\.[A-Za-z0-9]+$/, '').replace(/[-_ ]?확대이미지$/, '').trim()
  return name || img.kind || '이미지'
}

export function NoticeImages({ images: all }: { images: NoticeImage[] }) {
  /** 그림을 못 불러온 파일 (LH 서버에서 지워진 것) */
  const [broken, setBroken] = useState<ReadonlySet<string>>(new Set())
  const images = useMemo(() => all.filter((i) => !broken.has(i.fileId)), [all, broken])
  const markBroken = (fileId: string) => setBroken((b) => new Set(b).add(fileId))
  const complexes = useMemo(() => [...new Set(images.map((i) => i.complex ?? ''))], [images])
  const [picked, setPicked] = useState(complexes[0] ?? '')
  // 고른 단지의 그림이 다 빠지면 남은 단지로
  const complex = complexes.includes(picked) ? picked : (complexes[0] ?? '')
  const setComplex = setPicked
  const mine = useMemo(() => images.filter((i) => (i.complex ?? '') === complex), [images, complex])
  const tabs = useMemo(() => TABS.filter((t) => mine.some((i) => tabOf(i.kind) === t)), [mine])
  const [tab, setTab] = useState<Tab | null>(null)
  const current = tab && tabs.includes(tab) ? tab : (tabs[0] ?? null)
  const shown = mine.filter((i) => tabOf(i.kind) === current)
  const [open, setOpen] = useState<number | null>(null)

  if (images.length === 0) return null
  const lightboxAt = open != null && shown[open] ? open : null
  const chip = (on: boolean) =>
    `shrink-0 cursor-pointer rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors ${
      on
        ? 'border-orange-500 bg-orange-500 text-white'
        : 'border-neutral-200 text-neutral-700 hover:border-neutral-300 dark:border-neutral-700 dark:text-neutral-200 dark:hover:border-neutral-600'
    }`
  return (
    <DetailSection title="단지 이미지" aside={`${images.length}장`}>
      {complexes.length > 1 && (
        <div className="mb-3 flex gap-1.5 overflow-x-auto pb-1" role="tablist" aria-label="단지">
          {complexes.map((c) => (
            <button key={c} type="button" role="tab" aria-selected={c === complex} onClick={() => { setComplex(c); setTab(null) }} className={chip(c === complex)}>
              {c || '단지'}
            </button>
          ))}
        </div>
      )}
      <div className="flex gap-1.5 overflow-x-auto pb-1" role="tablist" aria-label="이미지 종류">
        {tabs.map((t) => (
          <button key={t} type="button" role="tab" aria-selected={t === current} onClick={() => setTab(t)} className={chip(t === current)}>
            {t}
            <span className={`ml-1 text-xs ${t === current ? 'text-white/80' : 'text-neutral-400'}`}>{mine.filter((i) => tabOf(i.kind) === t).length}</span>
          </button>
        ))}
      </div>
      <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
        {shown.map((img, i) => (
          <li key={img.fileId}>
            <button
              type="button"
              onClick={() => setOpen(i)}
              className="group block w-full cursor-zoom-in overflow-hidden rounded-lg border border-neutral-200 bg-neutral-50 text-left dark:border-neutral-700 dark:bg-neutral-900"
            >
              <span className="flex aspect-[4/3] items-center justify-center bg-white p-2 dark:bg-neutral-100">
                <img src={lhImageUrl(img.fileId)} alt={caption(img)} loading="lazy" onError={() => markBroken(img.fileId)} className="max-h-full max-w-full object-contain transition-transform group-hover:scale-[1.03]" />
              </span>
              <span className="block truncate px-2 py-1.5 text-xs text-neutral-600 dark:text-neutral-300">{caption(img)}</span>
            </button>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-neutral-400">이미지를 누르면 크게 볼 수 있어요 · 출처 LH 청약플러스</p>
      {lightboxAt != null && <Lightbox images={shown} index={lightboxAt} onIndex={setOpen} onClose={() => setOpen(null)} />}
    </DetailSection>
  )
}

function Lightbox({ images, index, onIndex, onClose }: { images: NoticeImage[]; index: number; onIndex: (i: number) => void; onClose: () => void }) {
  const img = images[index]
  const many = images.length > 1
  const go = (d: number) => onIndex((index + d + images.length) % images.length)
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      else if (e.key === 'ArrowLeft' && many) onIndex((index - 1 + images.length) % images.length)
      else if (e.key === 'ArrowRight' && many) onIndex((index + 1) % images.length)
    }
    document.addEventListener('keydown', key)
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', key)
      document.body.style.overflow = overflow
    }
  }, [index, images.length, many, onClose, onIndex])
  const arrow = 'absolute top-1/2 -translate-y-1/2 flex size-10 cursor-pointer items-center justify-center rounded-full bg-black/50 text-white hover:bg-black/70'
  return (
    <div role="dialog" aria-modal="true" aria-label={caption(img)} className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 p-4" onClick={onClose}>
      <figure className="relative flex max-h-full max-w-5xl flex-col items-center" onClick={(e) => e.stopPropagation()}>
        <img src={lhImageUrl(img.fileId)} alt={caption(img)} className="max-h-[80vh] max-w-full rounded-lg bg-white object-contain" />
        <figcaption className="mt-2 text-sm text-white">
          {caption(img)}
          {many && <span className="ml-2 text-white/60">{index + 1} / {images.length}</span>}
        </figcaption>
        {many && (
          <>
            <button type="button" aria-label="이전 이미지" onClick={() => go(-1)} className={`${arrow} left-2`}>
              ‹
            </button>
            <button type="button" aria-label="다음 이미지" onClick={() => go(1)} className={`${arrow} right-2`}>
              ›
            </button>
          </>
        )}
      </figure>
      <button type="button" aria-label="닫기" onClick={onClose} className="absolute top-4 right-4 flex size-10 cursor-pointer items-center justify-center rounded-full bg-black/50 text-2xl text-white hover:bg-black/70">
        ×
      </button>
    </div>
  )
}
