/**
 * 지도 로딩 — 회색 막을 살짝 씌우고 가운데에 주황 링이 돈다.
 * 공매 지도·아파트 시세 지도가 같이 쓴다. 지도 조작(마우스 올리기 등)은 막지 않는다.
 * 늘 그려 두고 투명도만 바꿔 부드럽게 나타나고 사라진다. 다 사라지면 감춘다(invisible) — 투명한 막이 남아 있으면 도는 링과 흐림이 뒤에서 계속 돈다. 빨리 끝나는 요청에 깜박이지 않게 나타날 때만 조금 늦게 시작한다.
 */
export function MapLoading({ show, label = '불러오는 중' }: { show: boolean; label?: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-hidden={!show}
      className={[
        'pointer-events-none absolute inset-0 z-30 flex items-center justify-center bg-neutral-500/15 backdrop-blur-[1px] transition-[opacity,visibility] dark:bg-neutral-950/35',
        show ? 'visible opacity-100 delay-150 duration-200' : 'invisible opacity-0 duration-300',
      ].join(' ')}
    >
      <span className="flex items-center gap-2.5 rounded-full bg-white/90 py-2 pr-4 pl-2.5 shadow-sm ring-1 ring-neutral-200/80 dark:bg-neutral-900/85 dark:ring-neutral-700/80">
        <span aria-hidden className="relative size-5">
          <span className="absolute inset-0 rounded-full border-2 border-orange-500/20" />
          <span className="absolute inset-0 animate-spin rounded-full border-2 border-transparent border-t-orange-500 border-r-orange-500/60" />
        </span>
        <span className="text-xs font-medium text-neutral-600 dark:text-neutral-300">{label}</span>
      </span>
    </div>
  )
}
