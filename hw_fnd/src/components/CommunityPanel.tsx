import { useCallback, useEffect, useRef, useState } from 'react'
import {
  COMMUNITY_MAX_CONTENT,
  COMMUNITY_MAX_IMAGES,
  type CommunityImage,
  type CommunityPost,
  type FavoriteType,
  deleteCommunityPost,
  fetchCommunity,
  writeCommunityPost,
} from '../api/client'
import { useAuthStore } from '../store/authStore'
import { AUTH_REQUIRED_MESSAGE, useUiStore } from '../store/uiStore'
import { shrinkImage } from '../utils/shrinkImage'

type Draft = { key: string; file: File; preview: string }

/**
 * 매물·공고 커뮤니티 — 이 단지·물건·공고를 두고 회원들이 이야기를 나눈다.
 * 글에 사진을 여러 장(10장까지) 붙일 수 있고, 사진을 누르면 크게 넘겨 본다.
 */
export function CommunityPanel({ type, targetId }: { type: FavoriteType; targetId: string }) {
  const [posts, setPosts] = useState<CommunityPost[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(0)
  const [totalPages, setTotalPages] = useState(0)
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [viewer, setViewer] = useState<{ images: CommunityImage[]; index: number } | null>(null)
  const loggedIn = useAuthStore((s) => !!s.me)

  const load = useCallback(
    async (nextPage: number, signal?: AbortSignal) => {
      try {
        const res = await fetchCommunity(type, targetId, nextPage, signal)
        if (signal?.aborted) return
        setPosts((prev) => (nextPage === 0 ? res.items : [...prev, ...res.items.filter((p) => !prev.some((q) => q.id === p.id))]))
        setTotal(res.total)
        setPage(res.page)
        setTotalPages(res.totalPages)
        setStatus('ready')
      } catch {
        if (!signal?.aborted) setStatus('error')
      }
    },
    [type, targetId],
  )

  // 처음, 그리고 로그인 상태가 바뀌면 (내 글 표시가 달라진다) 다시 받는다
  useEffect(() => {
    const controller = new AbortController()
    void load(0, controller.signal)
    return () => controller.abort()
  }, [load, loggedIn])

  const onPosted = (post: CommunityPost) => {
    setPosts((prev) => [post, ...prev])
    setTotal((n) => n + 1)
  }

  const remove = async (post: CommunityPost) => {
    if (!window.confirm('이 글을 지울까요? 붙인 사진도 함께 지워져요.')) return
    try {
      await deleteCommunityPost(post.id)
      setPosts((prev) => prev.filter((p) => p.id !== post.id))
      setTotal((n) => Math.max(0, n - 1))
    } catch (e) {
      window.alert(e instanceof Error ? e.message : '글을 지우지 못했어요.')
    }
  }

  return (
    <section aria-label="이야기" className="rounded-xl border border-neutral-200 bg-white p-4 sm:p-5 dark:border-neutral-800 dark:bg-neutral-800/40">
      <div className="mb-3 flex items-center gap-2">
        <h2 className="text-sm font-semibold text-neutral-900 dark:text-neutral-50">이야기</h2>
        <span className="text-xs text-neutral-500 dark:text-neutral-400">{total.toLocaleString()}개</span>
        <span className="ml-auto text-xs text-neutral-400">{noun(type)}에 관해 다른 분들과 이야기를 나눠 보세요</span>
      </div>

      <Composer type={type} targetId={targetId} onPosted={onPosted} />

      {status === 'loading' && posts.length === 0 && <p className="py-6 text-center text-sm text-neutral-400">불러오는 중…</p>}
      {status === 'error' && posts.length === 0 && (
        <p className="py-6 text-center text-sm text-neutral-500">
          이야기를 불러오지 못했어요.{' '}
          <button type="button" onClick={() => void load(0)} className="cursor-pointer text-orange-600 underline dark:text-orange-400">
            다시 시도
          </button>
        </p>
      )}
      {status === 'ready' && posts.length === 0 && (
        <p className="py-6 text-center text-sm text-neutral-400">아직 이야기가 없어요. 첫 글을 남겨 보세요.</p>
      )}

      <ul className="mt-2 divide-y divide-neutral-100 dark:divide-neutral-800">
        {posts.map((p) => (
          <PostItem key={p.id} post={p} onOpenImage={(index) => setViewer({ images: p.images, index })} onDelete={() => void remove(p)} />
        ))}
      </ul>

      {page + 1 < totalPages && (
        <button
          type="button"
          onClick={() => void load(page + 1)}
          className="mt-3 h-9 w-full cursor-pointer rounded-lg border border-neutral-200 text-sm text-neutral-600 hover:border-neutral-400 dark:border-neutral-700 dark:text-neutral-300"
        >
          이전 이야기 더 보기
        </button>
      )}

      {viewer && <Lightbox images={viewer.images} start={viewer.index} onClose={() => setViewer(null)} />}
    </section>
  )
}

function Composer({ type, targetId, onPosted }: { type: FavoriteType; targetId: string; onPosted: (p: CommunityPost) => void }) {
  const loggedIn = useAuthStore((s) => !!s.me)
  const openAuthModal = useUiStore((s) => s.openAuthModal)
  const [text, setText] = useState('')
  const [drafts, setDrafts] = useState<Draft[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  // 미리보기 주소는 다 쓰면 돌려준다
  const draftsRef = useRef(drafts)
  useEffect(() => {
    draftsRef.current = drafts
  }, [drafts])
  useEffect(() => () => draftsRef.current.forEach((d) => URL.revokeObjectURL(d.preview)), [])

  if (!loggedIn) {
    return (
      <button
        type="button"
        onClick={() => openAuthModal(AUTH_REQUIRED_MESSAGE)}
        className="flex h-11 w-full cursor-pointer items-center justify-center rounded-lg border border-dashed border-neutral-300 text-sm text-neutral-500 hover:border-orange-400 hover:text-orange-600 dark:border-neutral-700 dark:text-neutral-400 dark:hover:border-orange-500/60 dark:hover:text-orange-400"
      >
        로그인하고 이야기 남기기
      </button>
    )
  }

  const addFiles = (list: FileList | null) => {
    if (!list) return
    setError(null)
    const room = COMMUNITY_MAX_IMAGES - drafts.length
    const picked = [...list].filter((f) => f.type.startsWith('image/'))
    if (picked.length > room) setError(`사진은 ${COMMUNITY_MAX_IMAGES}장까지 붙일 수 있어요.`)
    const next = picked.slice(0, Math.max(0, room)).map((file) => ({
      key: `${file.name}-${file.size}-${Math.random().toString(36).slice(2)}`,
      file,
      preview: URL.createObjectURL(file),
    }))
    setDrafts((prev) => [...prev, ...next])
  }

  const removeDraft = (key: string) =>
    setDrafts((prev) => {
      const gone = prev.find((d) => d.key === key)
      if (gone) URL.revokeObjectURL(gone.preview)
      return prev.filter((d) => d.key !== key)
    })

  const submit = async () => {
    if (busy || (!text.trim() && drafts.length === 0)) return
    setBusy(true)
    setError(null)
    try {
      const images = await Promise.all(drafts.map((d) => shrinkImage(d.file)))
      const post = await writeCommunityPost(type, targetId, text, images)
      drafts.forEach((d) => URL.revokeObjectURL(d.preview))
      setDrafts([])
      setText('')
      onPosted(post)
    } catch (e) {
      setError(e instanceof Error ? e.message : '글을 올리지 못했어요.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="rounded-lg border border-neutral-200 p-3 focus-within:border-orange-400 dark:border-neutral-700 dark:focus-within:border-orange-500/60">
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value.slice(0, COMMUNITY_MAX_CONTENT))}
        rows={3}
        placeholder={`이 ${noun(type)}에 관해 이야기를 나눠 보세요`}
        aria-label="이야기 쓰기"
        className="w-full resize-y bg-transparent text-sm text-neutral-900 outline-none placeholder:text-neutral-400 dark:text-neutral-100"
      />
      {drafts.length > 0 && (
        <ul className="mt-2 grid grid-cols-5 gap-2 sm:grid-cols-6">
          {drafts.map((d) => (
            <li key={d.key} className="relative aspect-square overflow-hidden rounded-md border border-neutral-200 dark:border-neutral-700">
              <img src={d.preview} alt="" className="h-full w-full object-cover" />
              <button
                type="button"
                onClick={() => removeDraft(d.key)}
                aria-label="이 사진 빼기"
                className="absolute top-0.5 right-0.5 flex h-5 w-5 cursor-pointer items-center justify-center rounded-full bg-black/60 text-xs text-white hover:bg-black/80"
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-2 flex items-center gap-2">
        <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/gif,image/webp" multiple hidden onChange={(e) => { addFiles(e.target.files); e.target.value = '' }} />
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          disabled={drafts.length >= COMMUNITY_MAX_IMAGES}
          className="flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-neutral-200 px-2.5 text-xs text-neutral-600 hover:border-neutral-400 disabled:cursor-not-allowed disabled:opacity-50 dark:border-neutral-700 dark:text-neutral-300"
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <rect x="3" y="5" width="18" height="15" rx="2" />
            <circle cx="9" cy="11" r="2" />
            <path d="m21 17-5-5-8 8" />
          </svg>
          사진 {drafts.length}/{COMMUNITY_MAX_IMAGES}
        </button>
        <span className="text-xs text-neutral-400">
          {text.length}/{COMMUNITY_MAX_CONTENT}
        </span>
        <button
          type="button"
          onClick={() => void submit()}
          disabled={busy || (!text.trim() && drafts.length === 0)}
          className="btn-accent ml-auto h-8 cursor-pointer rounded-md px-4 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busy ? '올리는 중…' : '올리기'}
        </button>
      </div>
      {error && <p className="mt-2 text-xs text-red-600 dark:text-red-400">{error}</p>}
    </div>
  )
}

function PostItem({ post: p, onOpenImage, onDelete }: { post: CommunityPost; onOpenImage: (index: number) => void; onDelete: () => void }) {
  const shown = p.images.slice(0, 6)
  const more = p.images.length - shown.length
  return (
    <li className="py-3">
      <div className="flex items-center gap-2 text-xs">
        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-neutral-100 font-semibold text-neutral-600 dark:bg-neutral-700 dark:text-neutral-200" aria-hidden>
          {p.authorName.slice(0, 1)}
        </span>
        <span className="font-medium text-neutral-800 dark:text-neutral-100">{p.authorName}</span>
        {p.mine && <span className="rounded bg-orange-100 px-1 text-[10px] font-semibold text-orange-700 dark:bg-orange-500/20 dark:text-orange-300">내 글</span>}
        <time dateTime={p.createdAt} title={new Date(p.createdAt).toLocaleString('ko-KR')} className="text-neutral-400">
          {timeAgo(p.createdAt)}
        </time>
        {p.mine && (
          <button type="button" onClick={onDelete} className="ml-auto cursor-pointer text-neutral-400 hover:text-red-600 dark:hover:text-red-400">
            지우기
          </button>
        )}
      </div>
      {p.content && <p className="mt-1.5 text-sm break-words whitespace-pre-wrap text-neutral-800 dark:text-neutral-100">{p.content}</p>}
      {shown.length > 0 && (
        <ul className={`mt-2 grid gap-1.5 ${shown.length === 1 ? 'max-w-sm grid-cols-1' : 'max-w-md grid-cols-3'}`}>
          {shown.map((img, i) => (
            <li key={img.id}>
              <button
                type="button"
                onClick={() => onOpenImage(i)}
                aria-label={`사진 ${i + 1} 크게 보기`}
                className={`relative block w-full cursor-zoom-in overflow-hidden rounded-md bg-neutral-100 dark:bg-neutral-800 ${shown.length === 1 ? 'aspect-[4/3]' : 'aspect-square'}`}
              >
                <img src={img.url} alt="" loading="lazy" className="h-full w-full object-cover" />
                {i === shown.length - 1 && more > 0 && (
                  <span className="absolute inset-0 flex items-center justify-center bg-black/50 text-sm font-semibold text-white">+{more}</span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </li>
  )
}

/** 사진 크게 보기 — ← → 로 넘기고 Esc·바깥 클릭으로 닫는다 */
function Lightbox({ images, start, onClose }: { images: CommunityImage[]; start: number; onClose: () => void }) {
  const [index, setIndex] = useState(start)
  const go = useCallback((d: number) => setIndex((i) => (i + d + images.length) % images.length), [images.length])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      else if (e.key === 'ArrowLeft') go(-1)
      else if (e.key === 'ArrowRight') go(1)
    }
    window.addEventListener('keydown', onKey)
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = overflow
    }
  }, [go, onClose])

  const arrow = 'absolute top-1/2 flex h-11 w-11 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-white/15 text-2xl text-white hover:bg-white/30'
  return (
    <div role="dialog" aria-modal="true" aria-label="사진 크게 보기" className="fixed inset-0 z-[100] flex items-center justify-center bg-black/85" onClick={onClose}>
      <img src={images[index].url} alt="" className="max-h-[88vh] max-w-[92vw] rounded object-contain" onClick={(e) => e.stopPropagation()} />
      {images.length > 1 && (
        <>
          <button type="button" aria-label="이전 사진" className={`${arrow} left-3`} onClick={(e) => { e.stopPropagation(); go(-1) }}>
            ‹
          </button>
          <button type="button" aria-label="다음 사진" className={`${arrow} right-3`} onClick={(e) => { e.stopPropagation(); go(1) }}>
            ›
          </button>
        </>
      )}
      <span className="absolute bottom-4 left-1/2 -translate-x-1/2 rounded-full bg-black/60 px-3 py-1 text-xs text-white">
        {index + 1} / {images.length}
      </span>
      <button type="button" aria-label="닫기" onClick={onClose} className="absolute top-3 right-3 flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-white/15 text-xl text-white hover:bg-white/30">
        ×
      </button>
    </div>
  )
}

/** 화면에 부를 이름 — 단지·물건은 매물, 임대·분양은 공고 */
function noun(type: FavoriteType) {
  return type === 'RENTAL' || type === 'PRESALE' ? '공고' : '매물'
}

function timeAgo(iso: string) {
  const sec = Math.max(0, (Date.now() - Date.parse(iso)) / 1000)
  if (sec < 60) return '방금'
  if (sec < 3600) return `${Math.floor(sec / 60)}분 전`
  if (sec < 86400) return `${Math.floor(sec / 3600)}시간 전`
  if (sec < 86400 * 7) return `${Math.floor(sec / 86400)}일 전`
  return new Date(iso).toLocaleDateString('ko-KR')
}
