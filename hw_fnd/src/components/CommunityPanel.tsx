import { useCallback, useEffect, useRef, useState } from 'react'
import {
  COMMUNITY_MAX_CONTENT,
  COMMUNITY_MAX_IMAGES,
  type CommunityImage,
  type CommunityPost,
  type FavoriteType,
  type HiddenAuthor,
  REPORT_REASONS,
  deleteCommunityPost,
  editCommunityPost,
  fetchCommunity,
  fetchHiddenAuthors,
  hideCommunityAuthor,
  reportCommunityPost,
  unhideAuthor,
  writeCommunityPost,
} from '../api/client'
import { useAuthStore } from '../store/authStore'
import { AUTH_REQUIRED_MESSAGE, useUiStore } from '../store/uiStore'
import { shrinkImage } from '../utils/shrinkImage'

type Draft = { key: string; file: File; preview: string }

/** 글 하나에 대해 화면이 할 수 있는 일 */
interface PostActions {
  openImage: (images: CommunityImage[], index: number) => void
  remove: (post: CommunityPost) => void
  replace: (post: CommunityPost) => void
  report: (post: CommunityPost) => void
  hideAuthor: (post: CommunityPost) => void
  addReply: (rootId: string, reply: CommunityPost) => void
}

/**
 * 매물·공고 커뮤니티 — 이 단지·물건·공고를 두고 회원들이 이야기를 나눈다.
 * 글에 사진을 여러 장(10장까지) 붙일 수 있고, 답글은 한 단계(대댓글)까지.
 * 글 오른쪽 ⋯ — 내 글은 고치기·지우기, 남의 글은 신고하기·이 사용자의 글 안 보기.
 */
/**
 * step 을 주면 원글을 그 수만큼만 보이고 아래 '더보기'로 step 개씩 더 (아파트 시세 지도의 단지 창 — 3개씩).
 * 받아 둔 글을 다 보였는데 서버에 더 있으면 다음 쪽을 받아 이어 보인다. 없으면 '이전 이야기 더 보기'(쪽 단위)
 */
export function CommunityPanel({ type, targetId, step }: { type: FavoriteType; targetId: string; step?: number }) {
  const [posts, setPosts] = useState<CommunityPost[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(0)
  const [totalPages, setTotalPages] = useState(0)
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [viewer, setViewer] = useState<{ images: CommunityImage[]; index: number } | null>(null)
  const [reporting, setReporting] = useState<CommunityPost | null>(null)
  const [hiddenVersion, setHiddenVersion] = useState(0)
  const loggedIn = useAuthStore((s) => !!s.me)
  /** step 이 있을 때 보이는 원글 수 */
  const [visible, setVisible] = useState(step ?? 0)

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

  // 처음, 로그인 상태가 바뀌면 (내 글 표시·숨긴 사용자가 달라진다), 숨긴 사용자를 바꾸면 다시 받는다
  useEffect(() => {
    const controller = new AbortController()
    // 서버에서 받아 오는 것 — 상태는 응답이 온 뒤에 바뀐다
    // eslint-disable-next-line react/set-state-in-effect
    void load(0, controller.signal)
    return () => controller.abort()
  }, [load, loggedIn, hiddenVersion])

  const fail = (e: unknown, fallback: string) => window.alert(e instanceof Error ? e.message : fallback)

  const actions: PostActions = {
    openImage: (images, index) => setViewer({ images, index }),
    remove: async (post) => {
      const hasReplies = post.replies.length > 0
      if (!window.confirm(hasReplies ? '이 글을 지울까요? 답글은 남고 글 자리에는 "지워진 글"이 보여요.' : '이 글을 지울까요? 붙인 사진도 함께 지워져요.')) return
      try {
        await deleteCommunityPost(post.id)
        // 지운 결과(자리만 남기기·원글 정리)는 서버 규칙을 따르도록 다시 받는다
        await load(0)
      } catch (e) {
        fail(e, '글을 지우지 못했어요.')
      }
    },
    replace: (updated) =>
      setPosts((prev) =>
        prev.map((p) =>
          p.id === updated.id
            ? { ...updated, replies: p.replies }
            : { ...p, replies: p.replies.map((r) => (r.id === updated.id ? updated : r)) },
        ),
      ),
    report: (post) => setReporting(post),
    hideAuthor: async (post) => {
      if (!window.confirm(`${post.authorName ?? '이 사용자'} 님의 글과 답글을 앞으로 보지 않을까요?\n(이야기 오른쪽 위 '숨긴 사용자'에서 다시 볼 수 있어요)`)) return
      try {
        await hideCommunityAuthor(post.id)
        setHiddenVersion((v) => v + 1)
      } catch (e) {
        fail(e, '숨기지 못했어요.')
      }
    },
    addReply: (rootId, reply) => setPosts((prev) => prev.map((p) => (p.id === rootId ? { ...p, replies: [...p.replies, reply] } : p))),
  }

  return (
    <section aria-label="이야기" className="rounded-xl border border-neutral-200 bg-white p-4 sm:p-5 dark:border-neutral-800 dark:bg-neutral-800/40">
      <div className="mb-3 flex items-center gap-2">
        <h2 className="text-sm font-semibold text-neutral-900 dark:text-neutral-50">이야기</h2>
        <span className="text-xs text-neutral-500 dark:text-neutral-400">{total.toLocaleString()}개</span>
        <span className="ml-auto" />
        {loggedIn && <HiddenAuthorsButton version={hiddenVersion} onChanged={() => setHiddenVersion((v) => v + 1)} />}
      </div>

      <Composer type={type} targetId={targetId} onPosted={(post) => { setPosts((prev) => [post, ...prev]); setTotal((n) => n + 1) }} />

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
        {(step ? posts.slice(0, visible) : posts).map((p) => (
          <RootItem key={p.id} post={p} type={type} targetId={targetId} actions={actions} />
        ))}
      </ul>

      {step != null && (visible < posts.length || page + 1 < totalPages) && (
        <button
          type="button"
          onClick={() => {
            // 받아 둔 글을 다 보였으면 다음 쪽을 받아 온다
            if (visible + step > posts.length && page + 1 < totalPages) void load(page + 1)
            setVisible((v) => v + step)
          }}
          className="mt-3 h-9 w-full cursor-pointer rounded-lg border border-neutral-200 text-sm text-neutral-600 hover:border-neutral-400 dark:border-neutral-700 dark:text-neutral-300"
        >
          더보기
        </button>
      )}

      {step == null && page + 1 < totalPages && (
        <button
          type="button"
          onClick={() => void load(page + 1)}
          className="mt-3 h-9 w-full cursor-pointer rounded-lg border border-neutral-200 text-sm text-neutral-600 hover:border-neutral-400 dark:border-neutral-700 dark:text-neutral-300"
        >
          이전 이야기 더 보기
        </button>
      )}

      {viewer && <Lightbox images={viewer.images} start={viewer.index} onClose={() => setViewer(null)} />}
      {reporting && <ReportDialog post={reporting} onClose={() => setReporting(null)} />}
    </section>
  )
}

/** 원글 + 그 아래 답글들 + 답글 쓰기 */
function RootItem({ post, type, targetId, actions }: { post: CommunityPost; type: FavoriteType; targetId: string; actions: PostActions }) {
  const [replying, setReplying] = useState(false)
  const loggedIn = useAuthStore((s) => !!s.me)
  const openAuthModal = useUiStore((s) => s.openAuthModal)
  return (
    <li className="py-3">
      <PostBody post={post} actions={actions} />
      {!post.deleted && (
        <button
          type="button"
          onClick={() => (loggedIn ? setReplying((v) => !v) : openAuthModal(AUTH_REQUIRED_MESSAGE))}
          className="mt-1.5 cursor-pointer text-xs font-medium text-neutral-500 hover:text-orange-600 dark:text-neutral-400 dark:hover:text-orange-400"
        >
          {replying ? '답글 닫기' : `답글 달기${post.replies.length ? ` · ${post.replies.length}` : ''}`}
        </button>
      )}
      {(post.replies.length > 0 || replying) && (
        <div className="mt-2 ml-3 space-y-3 border-l-2 border-neutral-100 pl-3 sm:ml-4 dark:border-neutral-700/70">
          {post.replies.map((r) => (
            <div key={r.id}>
              <PostBody post={r} actions={actions} reply />
            </div>
          ))}
          {replying && (
            <Composer
              type={type}
              targetId={targetId}
              parentId={post.id}
              compact
              onCancel={() => setReplying(false)}
              onPosted={(reply) => {
                actions.addReply(post.id, reply)
                setReplying(false)
              }}
            />
          )}
        </div>
      )}
    </li>
  )
}

function Composer({
  type,
  targetId,
  onPosted,
  parentId,
  compact,
  onCancel,
}: {
  type: FavoriteType
  targetId: string
  onPosted: (p: CommunityPost) => void
  /** 답글이면 원글 id */
  parentId?: string
  /** 답글 쓰기처럼 작게 */
  compact?: boolean
  onCancel?: () => void
}) {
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
      const post = await writeCommunityPost(type, targetId, text, images, parentId)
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
        rows={compact ? 2 : 3}
        autoFocus={compact}
        placeholder={parentId ? '답글을 남겨 보세요' : `이 ${noun(type)}에 관해 이야기를 나눠 보세요`}
        aria-label={parentId ? '답글 쓰기' : '이야기 쓰기'}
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
          aria-label={`사진 붙이기 (${drafts.length}/${COMMUNITY_MAX_IMAGES})`}
          title={`사진 붙이기 (${drafts.length}/${COMMUNITY_MAX_IMAGES})`}
          className="relative flex h-8 w-8 cursor-pointer items-center justify-center rounded-md border border-neutral-200 text-neutral-600 hover:border-neutral-400 hover:text-neutral-900 disabled:cursor-not-allowed disabled:opacity-50 dark:border-neutral-700 dark:text-neutral-300 dark:hover:text-neutral-100"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <rect x="3" y="5" width="18" height="15" rx="2" />
            <circle cx="9" cy="11" r="2" />
            <path d="m21 17-5-5-8 8" />
          </svg>
          {/* 붙인 장수 — 붙였을 때만 */}
          {drafts.length > 0 && (
            <span className="absolute -top-1.5 -right-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-orange-500 px-1 text-[10px] leading-none font-semibold text-white">
              {drafts.length}
            </span>
          )}
        </button>
        <span className="text-xs text-neutral-400">
          {text.length}/{COMMUNITY_MAX_CONTENT}
        </span>
        {onCancel && (
          <button type="button" onClick={onCancel} className="ml-auto h-8 cursor-pointer rounded-md px-3 text-xs text-neutral-500 hover:text-neutral-800 dark:text-neutral-400 dark:hover:text-neutral-100">
            취소
          </button>
        )}
        <button
          type="button"
          onClick={() => void submit()}
          disabled={busy || (!text.trim() && drafts.length === 0)}
          aria-label={busy ? '올리는 중' : parentId ? '답글 올리기' : '올리기'}
          title={parentId ? '답글 올리기' : '올리기'}
          className={`btn-accent flex h-8 w-8 cursor-pointer items-center justify-center rounded-md disabled:cursor-not-allowed disabled:opacity-50 ${onCancel ? '' : 'ml-auto'}`}
        >
          {busy ? (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden className="animate-spin">
              <path d="M21 12a9 9 0 1 1-6.2-8.56" />
            </svg>
          ) : (
            // 종이비행기 — 보내기
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M22 2 11 13" />
              <path d="M22 2 15 22l-4-9-9-4 20-7Z" />
            </svg>
          )}
        </button>
      </div>
      {error && <p className="mt-2 text-xs text-red-600 dark:text-red-400">{error}</p>}
    </div>
  )
}

/** 글 한 칸 — 작성자·시간·⋯ 메뉴, 내용(고치는 중이면 입력칸), 사진 */
function PostBody({ post: p, actions, reply }: { post: CommunityPost; actions: PostActions; reply?: boolean }) {
  const [editing, setEditing] = useState(false)
  if (p.deleted) {
    return <p className="py-1 text-sm text-neutral-400 italic">지워진 글이에요.</p>
  }
  const shown = p.images.slice(0, 6)
  const more = p.images.length - shown.length
  const name = p.authorName ?? '알 수 없음'
  return (
    <div>
      <div className="flex items-center gap-2 text-xs">
        {reply && <span className="text-neutral-300 dark:text-neutral-600" aria-hidden>↳</span>}
        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-neutral-100 font-semibold text-neutral-600 dark:bg-neutral-700 dark:text-neutral-200" aria-hidden>
          {name.slice(0, 1)}
        </span>
        <span className="font-medium text-neutral-800 dark:text-neutral-100">{name}</span>
        {p.mine && <span className="rounded bg-orange-100 px-1 text-[10px] font-semibold text-orange-700 dark:bg-orange-500/20 dark:text-orange-300">내 글</span>}
        <time dateTime={p.createdAt} title={new Date(p.createdAt).toLocaleString('ko-KR')} className="text-neutral-400">
          {timeAgo(p.createdAt)}
          {p.editedAt && ' · 수정됨'}
        </time>
        <PostMenu
          post={p}
          onEdit={() => setEditing(true)}
          onDelete={() => actions.remove(p)}
          onReport={() => actions.report(p)}
          onHide={() => actions.hideAuthor(p)}
        />
      </div>
      {editing ? (
        <EditBox
          post={p}
          onCancel={() => setEditing(false)}
          onSaved={(updated) => {
            actions.replace({ ...updated, replies: p.replies })
            setEditing(false)
          }}
        />
      ) : (
        p.content && <p className="mt-1.5 text-sm break-words whitespace-pre-wrap text-neutral-800 dark:text-neutral-100">{p.content}</p>
      )}
      {shown.length > 0 && (
        <ul className={`mt-2 grid gap-1.5 ${shown.length === 1 ? 'max-w-sm grid-cols-1' : 'max-w-md grid-cols-3'}`}>
          {shown.map((img, i) => (
            <li key={img.id}>
              <button
                type="button"
                onClick={() => actions.openImage(p.images, i)}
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
    </div>
  )
}

/** 글 오른쪽 ⋯ — 내 글: 고치기·지우기 / 남의 글: 신고하기·이 사용자의 글 안 보기 */
function PostMenu({ post, onEdit, onDelete, onReport, onHide }: { post: CommunityPost; onEdit: () => void; onDelete: () => void; onReport: () => void; onHide: () => void }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const loggedIn = useAuthStore((s) => !!s.me)
  const openAuthModal = useUiStore((s) => s.openAuthModal)

  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', esc)
    }
  }, [open])

  const pick = (fn: () => void) => () => {
    setOpen(false)
    if (!loggedIn) {
      openAuthModal(AUTH_REQUIRED_MESSAGE)
      return
    }
    fn()
  }
  const items = post.mine
    ? [
        { label: '수정하기', run: onEdit },
        { label: '지우기', run: onDelete, danger: true },
      ]
    : [
        { label: '신고하기', run: onReport, danger: true },
        { label: '이 사용자의 글 안 보기', run: onHide },
      ]

  return (
    <div ref={ref} className="relative ml-auto">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="글 메뉴"
        aria-haspopup="menu"
        aria-expanded={open}
        className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700 dark:hover:bg-neutral-700 dark:hover:text-neutral-100"
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
          <circle cx="5" cy="12" r="1.8" />
          <circle cx="12" cy="12" r="1.8" />
          <circle cx="19" cy="12" r="1.8" />
        </svg>
      </button>
      {open && (
        <ul role="menu" className="absolute top-full right-0 z-20 mt-1 min-w-40 overflow-hidden rounded-lg border border-neutral-200 bg-white py-1 shadow-lg dark:border-neutral-700 dark:bg-neutral-900">
          {items.map((it) => (
            <li key={it.label} role="none">
              <button
                type="button"
                role="menuitem"
                onClick={pick(it.run)}
                className={`block w-full cursor-pointer px-3 py-2 text-left text-sm hover:bg-neutral-50 dark:hover:bg-neutral-800 ${it.danger ? 'text-red-600 dark:text-red-400' : 'text-neutral-700 dark:text-neutral-200'}`}
              >
                {it.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** 글 고치기 — 글만 (사진은 그대로) */
function EditBox({ post, onCancel, onSaved }: { post: CommunityPost; onCancel: () => void; onSaved: (p: CommunityPost) => void }) {
  const [text, setText] = useState(post.content ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const save = async () => {
    setBusy(true)
    setError(null)
    try {
      onSaved(await editCommunityPost(post.id, text))
    } catch (e) {
      setError(e instanceof Error ? e.message : '고치지 못했어요.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="mt-1.5 rounded-lg border border-orange-300 p-2 dark:border-orange-500/50">
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value.slice(0, COMMUNITY_MAX_CONTENT))}
        rows={3}
        autoFocus
        aria-label="글 고치기"
        className="w-full resize-y bg-transparent text-sm text-neutral-900 outline-none dark:text-neutral-100"
      />
      <div className="flex items-center gap-2">
        <span className="text-xs text-neutral-400">
          {text.length}/{COMMUNITY_MAX_CONTENT} · 사진은 그대로예요
        </span>
        <button type="button" onClick={onCancel} className="ml-auto h-7 cursor-pointer rounded-md px-3 text-xs text-neutral-500 hover:text-neutral-800 dark:text-neutral-400 dark:hover:text-neutral-100">
          취소
        </button>
        <button type="button" onClick={() => void save()} disabled={busy} className="btn-accent h-7 cursor-pointer rounded-md px-3 text-xs font-semibold disabled:opacity-50">
          {busy ? '저장 중…' : '저장'}
        </button>
      </div>
      {error && <p className="mt-1 text-xs text-red-600 dark:text-red-400">{error}</p>}
    </div>
  )
}

/** 신고하기 — 사유를 고르고 (기타면 설명) 보낸다 */
function ReportDialog({ post, onClose }: { post: CommunityPost; onClose: () => void }) {
  const [reason, setReason] = useState('')
  const [detail, setDetail] = useState('')
  const [state, setState] = useState<'idle' | 'sending' | 'done'>('idle')
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [onClose])
  const send = async () => {
    setState('sending')
    setError(null)
    try {
      await reportCommunityPost(post.id, reason, detail)
      setState('done')
    } catch (e) {
      setError(e instanceof Error ? e.message : '신고하지 못했어요.')
      setState('idle')
    }
  }
  return (
    <div role="dialog" aria-modal="true" aria-label="글 신고" className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <div className="w-full max-w-sm rounded-xl bg-white p-5 shadow-xl dark:bg-neutral-900" onClick={(e) => e.stopPropagation()}>
        {state === 'done' ? (
          <>
            <h3 className="text-base font-semibold">신고했어요</h3>
            <p className="mt-2 text-sm text-neutral-600 dark:text-neutral-300">살펴보고 운영 원칙에 맞지 않으면 정리할게요. 이 사람의 글을 그만 보고 싶다면 ⋯ 에서 '이 사용자의 글 안 보기'를 눌러 주세요.</p>
            <button type="button" onClick={onClose} className="btn-accent mt-4 h-9 w-full cursor-pointer rounded-lg text-sm font-semibold">
              확인
            </button>
          </>
        ) : (
          <>
            <h3 className="text-base font-semibold">신고하기</h3>
            <p className="mt-1 line-clamp-2 text-xs text-neutral-500 dark:text-neutral-400">
              {post.authorName} · {post.content ?? '사진 글'}
            </p>
            <fieldset className="mt-3 space-y-1">
              <legend className="sr-only">신고 사유</legend>
              {REPORT_REASONS.map((r) => (
                <label key={r.code} className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-neutral-50 dark:hover:bg-neutral-800">
                  <input type="radio" name="report-reason" value={r.code} checked={reason === r.code} onChange={() => setReason(r.code)} className="accent-orange-600" />
                  {r.label}
                </label>
              ))}
            </fieldset>
            <textarea
              value={detail}
              onChange={(e) => setDetail(e.target.value.slice(0, 300))}
              rows={2}
              placeholder="자세한 내용 (선택)"
              aria-label="자세한 신고 내용"
              className="mt-2 w-full resize-none rounded-md border border-neutral-200 bg-transparent p-2 text-sm outline-none focus:border-orange-400 dark:border-neutral-700"
            />
            {error && <p className="mt-1 text-xs text-red-600 dark:text-red-400">{error}</p>}
            <div className="mt-3 flex gap-2">
              <button type="button" onClick={onClose} className="h-9 flex-1 cursor-pointer rounded-lg border border-neutral-200 text-sm dark:border-neutral-700">
                취소
              </button>
              <button type="button" onClick={() => void send()} disabled={!reason || state === 'sending'} className="h-9 flex-1 cursor-pointer rounded-lg bg-red-600 text-sm font-semibold text-white hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50">
                {state === 'sending' ? '보내는 중…' : '신고'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}

/** 내가 숨긴 사용자 — 눌러서 목록을 보고 '다시 보기' */
function HiddenAuthorsButton({ version, onChanged }: { version: number; onChanged: () => void }) {
  const [list, setList] = useState<HiddenAuthor[]>([])
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let alive = true
    fetchHiddenAuthors()
      .then((l) => alive && setList(l))
      .catch(() => alive && setList([]))
    return () => {
      alive = false
    }
  }, [version])
  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [open])
  if (list.length === 0) return null
  return (
    <div ref={ref} className="relative ml-2">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="cursor-pointer text-xs text-neutral-500 underline-offset-2 hover:underline dark:text-neutral-400">
        숨긴 사용자 {list.length}
      </button>
      {open && (
        <ul className="absolute top-full right-0 z-20 mt-1 max-h-64 w-56 overflow-y-auto rounded-lg border border-neutral-200 bg-white py-1 shadow-lg dark:border-neutral-700 dark:bg-neutral-900">
          {list.map((h) => (
            <li key={h.id} className="flex items-center gap-2 px-3 py-1.5 text-sm">
              <span className="truncate">{h.name}</span>
              <button
                type="button"
                onClick={async () => {
                  await unhideAuthor(h.id).catch(() => null)
                  onChanged()
                }}
                className="ml-auto shrink-0 cursor-pointer text-xs text-orange-600 hover:underline dark:text-orange-400"
              >
                다시 보기
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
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
