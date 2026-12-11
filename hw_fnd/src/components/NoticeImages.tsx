import { useEffect, useMemo, useState } from 'react'
import { type FloorPlan, type NoticeImage, lhImageUrl } from '../api/client'
import { DetailSection } from './DetailParts'

/**
 * LH 공고의 단지 이미지 — LH 청약플러스 공고 화면의 '단지 관련 이미지 정보'처럼 평면도·지역조감도·단지조감도·단지배치도·기타로 나눠 보여 준다.
 * 평면도 탭이 맨 앞이고 처음 열린다: 주택형(16형(대학생) …)을 고르면 그 형의 평면도와 투시도가 나란히.
 * 단지가 여럿이면 단지를 먼저 고른다. 그림을 누르면 크게 (← → 로 넘기고 Esc·바깥을 누르면 닫힘).
 * 데이터: 주택형별 평면도는 LH 공고 화면에서(공개 API 에 없음), 나머지는 LH 공고별 상세정보 API 의 단지 첨부(dsSbdAhfl)
 * — 구분 이름이 공고마다 조금씩 달라(호실사진·지구조감도·배치도 …) 아래 표로 묶는다.
 * 오래된 공고는 LH 서버에서 그림 파일이 지워져 있기도 하다 (LH 화면도 '이미지 없음') — 못 불러온 그림은 빼고, 다 빠지면 칸째 숨긴다.
 */
const TABS = ['평면도', '지역조감도', '단지조감도', '단지배치도', '기타'] as const
type Tab = (typeof TABS)[number]

/** 크게 보기에 넘기는 그림 한 장 */
interface Pic {
  fileId: string
  caption: string
}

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

/** 주택형 하나의 그림들 — 평면도, (있으면) 투시도 */
function planPics(p: FloorPlan, broken: ReadonlySet<string>): Pic[] {
  const pics: Pic[] = [{ fileId: p.planFileId, caption: `${p.type} 평면도` }]
  if (p.perspectiveFileId && !broken.has(p.perspectiveFileId)) pics.push({ fileId: p.perspectiveFileId, caption: `${p.type} 투시도` })
  return pics
}

/**
 * 밑줄 탭 — 공매·경매 목록의 종류 탭(KindTabs)과 같은 모양. 줄은 칸 폭 끝까지, 탭은 칸 폭을 똑같이 나눠 가진다
 * (글자가 길어 다 안 들어가면 가로로 밀어 본다). big 은 단지 줄 (한 단계 위)
 */
/** 넘칠 때만 보이는 얇은 가로 스크롤 줄 (굵은 기본 줄은 탭 밑줄과 겹쳐 보여서) */
const thinBar = '[scrollbar-width:thin] [scrollbar-color:var(--color-neutral-400)_transparent]'
const tabRow = `flex overflow-x-auto overflow-y-hidden border-b border-neutral-200 dark:border-neutral-800 ${thinBar}`
const underTab = (on: boolean, big = false) =>
  [
    '-mb-px flex-1 shrink-0 cursor-pointer border-b-2 px-3 text-center whitespace-nowrap transition-colors',
    big ? 'pb-2 text-base font-bold' : 'py-2 text-sm font-semibold',
    on
      ? 'border-orange-600 text-neutral-900 dark:border-orange-400 dark:text-neutral-50'
      : 'border-transparent text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200',
  ].join(' ')

/** 주택형 고르기 — 탭 두 줄 아래의 작은 알약 (탭과 헷갈리지 않게) */
const typePill = (on: boolean) =>
  `shrink-0 cursor-pointer rounded-full border px-3 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
    on
      ? 'border-orange-500 bg-orange-500 text-white'
      : 'border-neutral-200 text-neutral-600 hover:border-neutral-300 dark:border-neutral-700 dark:text-neutral-300 dark:hover:border-neutral-600'
  }`

export function NoticeImages({ images: allImages, floorPlans: allPlans }: { images: NoticeImage[]; floorPlans: FloorPlan[] }) {
  /** 그림을 못 불러온 파일 (LH 서버에서 지워진 것) */
  const [broken, setBroken] = useState<ReadonlySet<string>>(new Set())
  const markBroken = (fileId: string) => setBroken((b) => new Set(b).add(fileId))
  const images = useMemo(() => allImages.filter((i) => !broken.has(i.fileId)), [allImages, broken])
  // 평면도를 못 불러오면 그 형은 뺀다 (투시도만 있는 형은 보여 주지 않는다)
  const plans = useMemo(() => allPlans.filter((p) => !broken.has(p.planFileId)), [allPlans, broken])
  const complexes = useMemo(() => [...new Set([...plans.map((p) => p.complex ?? ''), ...images.map((i) => i.complex ?? '')])], [plans, images])
  const [picked, setPicked] = useState(complexes[0] ?? '')
  // 고른 단지의 그림이 다 빠지면 남은 단지로
  const complex = complexes.includes(picked) ? picked : (complexes[0] ?? '')
  const mine = useMemo(() => images.filter((i) => (i.complex ?? '') === complex), [images, complex])
  const myPlans = useMemo(() => plans.filter((p) => (p.complex ?? '') === complex), [plans, complex])
  const countOf = (t: Tab) => mine.filter((i) => tabOf(i.kind) === t).length + (t === '평면도' ? myPlans.length : 0)
  const tabs = TABS.filter((t) => countOf(t) > 0)
  const [tab, setTab] = useState<Tab | null>(null)
  const current = tab && tabs.includes(tab) ? tab : (tabs[0] ?? null)
  const [typeAt, setTypeAt] = useState(0)
  const plan = current === '평면도' ? (myPlans[typeAt] ?? myPlans[0] ?? null) : null
  const grid = mine.filter((i) => tabOf(i.kind) === current)
  // 크게 보기는 지금 탭에 보이는 그림 차례대로 (형의 평면도·투시도 → 나머지)
  const shown: Pic[] = [...(plan ? planPics(plan, broken) : []), ...grid.map((i) => ({ fileId: i.fileId, caption: caption(i) }))]
  const [open, setOpen] = useState<number | null>(null)

  if (images.length === 0 && plans.length === 0) return null
  const lightboxAt = open != null && shown[open] ? open : null
  const total = images.length + plans.reduce((n, p) => n + planPics(p, broken).length, 0)
  return (
    <DetailSection title="단지 이미지" aside={`${total}장`}>
      {complexes.length > 1 && (
        <div className={`${tabRow} mb-1`} role="tablist" aria-label="단지">
          {complexes.map((c) => (
            <button
              key={c}
              type="button"
              role="tab"
              aria-selected={c === complex}
              onClick={() => {
                setPicked(c)
                setTab(null)
                setTypeAt(0)
              }}
              className={underTab(c === complex, true)}
            >
              {c || '단지'}
            </button>
          ))}
        </div>
      )}
      <div className={tabRow} role="tablist" aria-label="이미지 종류">
        {tabs.map((t) => (
          <button key={t} type="button" role="tab" aria-selected={t === current} onClick={() => setTab(t)} className={underTab(t === current)}>
            {t}
            <span className={`ml-1 text-xs font-normal ${t === current ? 'text-orange-600 dark:text-orange-400' : 'text-neutral-400'}`}>{countOf(t)}</span>
          </button>
        ))}
      </div>

      {plan && (
        <div className="mt-3">
          {myPlans.length > 1 && (
            <div className={`flex gap-1.5 overflow-x-auto pb-1.5 ${thinBar}`} role="tablist" aria-label="주택형">
              {myPlans.map((p, i) => {
                const on = p === plan
                return (
                  <button
                    key={`${p.type}-${i}`}
                    type="button"
                    role="tab"
                    aria-selected={on}
                    onClick={() => setTypeAt(i)}
                    className={typePill(on)}
                  >
                    {p.type}
                  </button>
                )
              })}
            </div>
          )}
          <p className="mt-3 text-sm font-semibold">{plan.type}</p>
          <PicList pics={planPics(plan, broken)} tall onOpen={setOpen} onBroken={markBroken} />
        </div>
      )}

      {grid.length > 0 && (
        <PicList
          pics={grid.map((i) => ({ fileId: i.fileId, caption: caption(i) }))}
          onOpen={(i) => setOpen((plan ? planPics(plan, broken).length : 0) + i)}
          onBroken={markBroken}
        />
      )}
      <p className="mt-2 text-xs text-neutral-400">이미지를 누르면 크게 볼 수 있어요 · 출처 LH 청약플러스</p>
      {lightboxAt != null && <Lightbox images={shown} index={lightboxAt} onIndex={setOpen} onClose={() => setOpen(null)} />}
    </DetailSection>
  )
}

/**
 * 그림 줄 — 한 장이면 가운데, 두 장이면 반씩, 세 장부터는 가로로 밀어 보기.
 * tall(형의 평면도·투시도)은 크게: 한 장이면 칸의 2/3, 두 장이면 모바일에선 위아래로
 */
function PicList({ pics, tall, onOpen, onBroken }: { pics: Pic[]; tall?: boolean; onOpen: (i: number) => void; onBroken: (fileId: string) => void }) {
  const item = (pic: Pic, i: number, className = '') => (
    <li key={pic.fileId} className={className}>
      <PicButton pic={pic} tall={tall} onOpen={() => onOpen(i)} onBroken={onBroken} />
    </li>
  )
  if (pics.length === 1) {
    return <ul className="mt-3 flex justify-center">{item(pics[0], 0, tall ? 'w-full sm:w-2/3' : 'w-1/2 sm:w-1/3')}</ul>
  }
  if (pics.length === 2) {
    return <ul className={`mt-3 grid gap-3 ${tall ? 'sm:grid-cols-2' : 'grid-cols-2'}`}>{pics.map((p, i) => item(p, i))}</ul>
  }
  return (
    <ul className={`mt-3 flex snap-x gap-3 overflow-x-auto pb-2 ${thinBar}`} aria-label="옆으로 밀어 더 보기">
      {pics.map((p, i) => item(p, i, 'w-[45%] shrink-0 snap-start sm:w-[31%]'))}
    </ul>
  )
}

/** 그림 한 장 — 누르면 크게. tall 이면 평면도처럼 크게 (세로가 긴 그림도 잘리지 않게) */
function PicButton({ pic, tall, onOpen, onBroken }: { pic: Pic; tall?: boolean; onOpen: () => void; onBroken: (fileId: string) => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="group block w-full cursor-zoom-in overflow-hidden rounded-lg border border-neutral-200 bg-neutral-50 text-left dark:border-neutral-700 dark:bg-neutral-900"
    >
      <span className={`flex items-center justify-center bg-white p-2 dark:bg-neutral-100 ${tall ? 'h-72 sm:h-80' : 'aspect-[4/3]'}`}>
        <img src={lhImageUrl(pic.fileId)} alt={pic.caption} loading="lazy" onError={() => onBroken(pic.fileId)} className="max-h-full max-w-full object-contain transition-transform group-hover:scale-[1.03]" />
      </span>
      <span className="block truncate px-2 py-1.5 text-xs text-neutral-600 dark:text-neutral-300">{pic.caption}</span>
    </button>
  )
}

/** 작은 원본을 키우는 최대 배율 — 이보다 키우면 깨진 티가 난다 */
const MAX_UPSCALE = 2

/**
 * 크게 보기 크기 — 원본 비율 그대로 화면(가로 92% · 세로 80%) 안에서 키운다. LH 원본은 230px 짜리도 있어 원본 크기로는 안 보이고,
 * 너무 키우면 깨져 보여 원본의 {@link MAX_UPSCALE}배까지만
 */
function fitSize(w: number, h: number): { width: number; height: number } {
  const scale = Math.min((window.innerWidth * 0.92) / w, (window.innerHeight * 0.8) / h, MAX_UPSCALE)
  return { width: Math.round(w * scale), height: Math.round(h * scale) }
}

function Lightbox({ images, index, onIndex, onClose }: { images: Pic[]; index: number; onIndex: (i: number) => void; onClose: () => void }) {
  const img = images[index]
  /** 불러온 그림의 원본 크기 (그림이 바뀌면 다시) */
  const [natural, setNatural] = useState<{ fileId: string; w: number; h: number } | null>(null)
  const [, setViewport] = useState(0)
  useEffect(() => {
    const resize = () => setViewport((v) => v + 1)
    window.addEventListener('resize', resize)
    return () => window.removeEventListener('resize', resize)
  }, [])
  const size = natural && natural.fileId === img.fileId ? fitSize(natural.w, natural.h) : undefined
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
    <div role="dialog" aria-modal="true" aria-label={img.caption} className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 p-4" onClick={onClose}>
      <figure className="relative flex max-h-full flex-col items-center" onClick={(e) => e.stopPropagation()}>
        <img
          key={img.fileId}
          src={lhImageUrl(img.fileId)}
          alt={img.caption}
          style={size}
          onLoad={(e) => setNatural({ fileId: img.fileId, w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
          className="max-h-[80vh] max-w-[92vw] rounded-lg bg-white object-contain"
        />
        <figcaption className="mt-2 text-sm text-white">
          {img.caption}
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
