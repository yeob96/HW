import type { NoticeFile } from '../api/client'

/** 머리의 '공고문' 단추 — 하트 옆, 같은 높이. LH 파일 주소로 바로 받는다 (임대·분양 상세) */
export function NoticeFileButton({ file }: { file: NoticeFile }) {
  const ext = fileExt(file)
  return (
    <a
      href={file.url}
      target="_blank"
      rel="noopener noreferrer"
      title={file.name ?? '공고문 받기'}
      className="flex h-10 items-center gap-1.5 rounded-lg border border-neutral-200 px-3 text-sm font-medium text-neutral-700 transition-colors hover:border-neutral-400 hover:text-neutral-900 dark:border-neutral-700 dark:text-neutral-200 dark:hover:border-neutral-500 dark:hover:text-neutral-50"
    >
      <DownloadIcon />
      공고문 {ext}
    </a>
  )
}

/** '공고 원문' 칸 아래 첨부 목록 — 파일이 없으면 아무것도 안 그린다 */
export function NoticeFileList({ files }: { files: NoticeFile[] }) {
  if (files.length === 0) return null
  return (
    <ul className="mt-3 space-y-1 border-t border-neutral-100 pt-3 dark:border-neutral-800">
      {files.map((f) => (
        <li key={f.url}>
          <a
            href={f.url}
            target="_blank"
            rel="noopener noreferrer"
            title={f.name ?? undefined}
            className="flex items-center gap-2 rounded-md px-1 py-1 text-xs text-neutral-700 hover:bg-neutral-100 dark:text-neutral-200 dark:hover:bg-neutral-800"
          >
            <span className="shrink-0 rounded bg-neutral-100 px-1.5 py-0.5 text-[10px] font-semibold text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400">{fileExt(f)}</span>
            <span className="min-w-0 truncate" translate="no">
              {fileLabel(f)}
            </span>
            <DownloadIcon className="ml-auto shrink-0 text-neutral-400" />
          </a>
        </li>
      ))}
    </ul>
  )
}

/** 첨부 목록 이름 — LH 구분(공고문(PDF) · 카탈로그)을 쓰되, '기타 첨부파일'은 무엇인지 모르니 파일 이름으로 */
function fileLabel(f: NoticeFile): string {
  if (!f.kind || f.kind.includes('기타')) return f.name?.replace(/\.[a-z0-9]+$/i, '') ?? f.kind ?? '첨부파일'
  return f.kind
}

/** PDF · HWP · JPG … — 이름 끝에서, 없으면 구분에서 */
function fileExt(f: NoticeFile): string {
  const m = f.name?.match(/\.([a-z0-9]+)$/i)
  if (m) return m[1].toUpperCase().replace('HWPX', 'HWP')
  if (f.kind?.toUpperCase().includes('PDF')) return 'PDF'
  return '파일'
}

function DownloadIcon({ className = '' }: { className?: string }) {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden className={className}>
      <path d="M12 3v12" />
      <path d="m7 10 5 5 5-5" />
      <path d="M5 21h14" />
    </svg>
  )
}
