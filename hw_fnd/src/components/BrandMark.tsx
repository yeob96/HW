/** 바깥 서비스 표시 — 로고 그림 대신 이름 첫 글자를 그 서비스의 색 칸에 */
const BRANDS = {
  naver: { bg: '#03C75A', fg: '#fff', text: 'N' },
  kakao: { bg: '#FEE500', fg: '#3C1E1E', text: 'K' },
  hogang: { bg: '#7B3FF2', fg: '#fff', text: '호' },
  daangn: { bg: '#FF6F0F', fg: '#fff', text: '당' },
  zigbang: { bg: '#FA880B', fg: '#fff', text: '직' },
  dabang: { bg: '#326CF9', fg: '#fff', text: '다' },
}

export function BrandMark({ brand }: { brand: keyof typeof BRANDS }) {
  const { bg, fg, text } = BRANDS[brand]
  return (
    <span className="flex size-5 shrink-0 items-center justify-center rounded-md text-[11px] font-extrabold shadow-sm" style={{ background: bg, color: fg }} aria-hidden translate="no">
      {text}
    </span>
  )
}
