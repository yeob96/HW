/**
 * 외부 API 문제 안내. 백엔드가 NOT_REGISTERED / NOT_CONFIGURED 를 주면 무엇을 하면 되는지 보여준다.
 * 목업으로 대신 채우지 않는다.
 */
export function ApiProblem({ error, onRetry }: { error: unknown; /** 주면 '다시 시도' 단추 */ onRetry?: () => void }) {
  const code = (error as { code?: string | null } | null)?.code ?? null
  const message =
    error instanceof Error ? error.message : '요청을 처리하지 못했습니다. 백엔드가 떠 있는지 확인해 주세요.'
  const tone =
    code === 'NOT_REGISTERED' || code === 'NOT_CONFIGURED' || code === 'TOO_MANY_REQUESTS'
      ? // 다크에서는 색상표(dark-palette.css)가 amber-800 을 밝게 바꾼다 — dark:text-amber-400 을 덧붙이면 거꾸로 어두워진다
        'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10'
      : 'border-red-200 bg-red-50 text-red-700 dark:border-red-500/30 dark:bg-red-500/10'
  const title =
    code === 'NOT_REGISTERED'
      ? 'API 활용신청이 필요합니다'
      : code === 'NOT_CONFIGURED'
        ? 'API 키가 설정되지 않았습니다'
        : code === 'QUOTA_EXCEEDED'
          ? '오늘 호출 한도를 넘었습니다'
          : code === 'TOO_MANY_REQUESTS'
            ? '잠시 쉬었다 볼 수 있어요'
            : '불러오지 못했습니다'
  return (
    <div className={`rounded-lg border px-4 py-3 text-sm ${tone}`}>
      <p className="font-semibold">{title}</p>
      <p className="mt-1 whitespace-pre-line">{message}</p>
      {onRetry && (
        <button type="button" onClick={onRetry} className="mt-2.5 h-9 cursor-pointer rounded-lg border border-current/30 px-3 text-sm font-medium hover:bg-current/5">
          다시 시도
        </button>
      )}
    </div>
  )
}
