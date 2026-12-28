import { type ReactNode, useState } from 'react'
import { Link } from 'react-router-dom'
import { CONSENTS, type ConsentKey, type useConsent } from '../../utils/useConsent'

/** 가입할 때와, 소셜로 가입했거나 약관이 바뀐 뒤 처음 들어왔을 때 */
export function TermsConsent({ consent: { on, setOn, all } }: { consent: ReturnType<typeof useConsent> }) {
  const [open, setOpen] = useState(false)
  const toggle = (key: ConsentKey) => setOn(on.includes(key) ? on.filter((k) => k !== key) : [...on, key])
  const row = (key: ConsentKey, label: ReactNode, more?: ReactNode) => (
    <div className="flex items-start gap-2 text-[13px]">
      <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-2">
        <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 accent-orange-600" checked={on.includes(key)} onChange={() => toggle(key)} />
        <span className="break-keep">
          <span className="text-orange-600 dark:text-orange-400">[필수]</span> {label}
        </span>
      </label>
      {more}
    </div>
  )
  const link = 'shrink-0 cursor-pointer text-xs text-neutral-500 underline underline-offset-2 dark:text-neutral-400'
  return (
    <div className="space-y-2.5 text-left text-neutral-800 dark:text-neutral-100">
      <label className="flex cursor-pointer items-center gap-2 border-b border-neutral-200 pb-2.5 text-sm font-semibold dark:border-neutral-700">
        <input type="checkbox" className="h-4 w-4 accent-orange-600" checked={all} onChange={() => setOn(all ? [] : CONSENTS)} />
        모두 동의해요
      </label>
      {row(
        'terms',
        <>
          이용약관과{' '}
          <Link to="/legal/policy" target="_blank" className="underline underline-offset-2">
            운영정책
          </Link>
        </>,
        <Link to="/legal/terms" target="_blank" className={link}>
          보기
        </Link>,
      )}
      {row(
        'privacy',
        '개인정보 수집·이용',
        <button type="button" aria-expanded={open} className={link} onClick={() => setOpen(!open)}>
          {open ? '접기' : '보기'}
        </button>,
      )}
      {open && (
        <div className="space-y-1 rounded-lg bg-neutral-500/8 px-3 py-2.5 text-xs leading-relaxed break-keep">
          <p>· 받는 것: 아이디·비밀번호(꼭 필요), 이메일·전화번호·주소(선택). 간편 로그인은 소셜 고유번호·닉네임·이메일</p>
          <p>· 쓰는 곳: 로그인, 알림, 채팅, 신고 처리와 부정 이용 막기</p>
          <p>· 두는 기간: 탈퇴할 때까지. 신고 기록은 처리한 뒤 3년</p>
          <p>· 비매너로 신고된 글은 이름·연락처를 가리고 Google(미국 등)의 AI 로 살펴봐요. 회원정보에서 끌 수 있어요.</p>
          <p>· 동의하지 않을 수 있지만, 그러면 가입할 수 없어요.</p>
          <Link to="/legal/privacy" target="_blank" className="underline underline-offset-2">
            개인정보 처리방침 모두 보기
          </Link>
        </div>
      )}
      {row('age', '만 14세 이상이에요')}
      <p className="rounded-lg bg-red-500/10 px-3 py-2.5 text-xs leading-relaxed break-keep text-red-700">
        <b className="font-semibold">허위 매물·사기·집값 담합 등 불법행위</b>가 확인되면 이용이 영구 정지되고, 수사기관이나 관할 관청에 신고하는 등 <b className="font-semibold">법적으로 대응</b>해요. 욕설 같은 비매너와 허위 신고도 이용이 제한돼요.
      </p>
    </div>
  )
}

/** 문서 세 개로 가는 작은 줄 */
export function LegalLinks({ className = '' }: { className?: string }) {
  return (
    <p className={`flex flex-wrap gap-x-3 gap-y-1 text-xs text-neutral-500 dark:text-neutral-400 ${className}`}>
      <Link to="/legal/terms" target="_blank" className="hover:underline">
        이용약관
      </Link>
      <Link to="/legal/privacy" target="_blank" className="font-semibold hover:underline">
        개인정보 처리방침
      </Link>
      <Link to="/legal/policy" target="_blank" className="hover:underline">
        운영정책
      </Link>
    </p>
  )
}
