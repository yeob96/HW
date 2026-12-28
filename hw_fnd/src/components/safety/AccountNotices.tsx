import { AnimatePresence } from 'framer-motion'
import { useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import type { MeView } from '../../api/client'
import { useAuthStore } from '../../store/authStore'
import { momentText } from '../../utils/safetyText'
import { useAction } from '../../utils/useAction'
import { useConsent } from '../../utils/useConsent'
import { ErrorLine } from '../platform/PageParts'
import { plainButton, primaryButton } from '../platform/styles'
import { Sheet } from './Sheet'
import { TermsConsent } from './TermsConsent'

/** 로그인한 사람에게 먼저 알릴 것 — 약관 동의(아직이면), 이용 정지(한 번) */
export function AccountNotices() {
  const me = useAuthStore((s) => s.me)
  const { pathname } = useLocation()
  // 약관을 읽는 동안에는 가리지 않는다
  const reading = pathname.startsWith('/legal')
  return (
    <AnimatePresence>
      {me?.stop && !reading ? <StopNotice key={`stop${me.id}${me.stop.until}`} me={me} stop={me.stop} /> : me?.termsAgreed === false && !reading && <ConsentSheet key="consent" />}
    </AnimatePresence>
  )
}

function ConsentSheet() {
  const agreeTerms = useAuthStore((s) => s.agreeTerms)
  const logout = useAuthStore((s) => s.logout)
  const consent = useConsent()
  const { busy, error, run } = useAction()
  return (
    <Sheet label="약관 동의">
      <div className="overflow-y-auto p-6 pb-8 sm:pb-6">
        <h2 className="text-lg font-bold break-keep">약관을 확인해 주세요</h2>
        <p className="mt-1 mb-4 text-sm break-keep text-neutral-600 dark:text-neutral-300">신고와 제재 기준을 담은 새 약관이에요. 한 번만 동의하면 돼요.</p>
        <TermsConsent consent={consent} />
        <ErrorLine error={error} />
        <button
          type="button"
          className={`${primaryButton} mt-5 h-12 w-full`}
          disabled={busy || !consent.all}
          onClick={() =>
            run(async () => {
              const saved = await agreeTerms()
              if (!saved.ok) throw new Error(saved.error)
            })
          }
        >
          동의하고 계속하기
        </button>
        <button type="button" className={`${plainButton} mt-2 h-11 w-full border-0`} onClick={logout}>
          로그아웃
        </button>
      </div>
    </Sheet>
  )
}

const SEEN = 'hw-stop-seen'

/** 이용 정지 — 브라우저를 열 때마다 한 번. 둘러보기는 할 수 있으므로 닫을 수 있다 */
function StopNotice({ me, stop }: { me: MeView; stop: NonNullable<MeView['stop']> }) {
  const navigate = useNavigate()
  const mark = `${me.id}|${stop.until}`
  const [seen, setSeen] = useState(() => sessionStorage.getItem(SEEN) === mark)
  if (seen) return null
  const close = () => {
    sessionStorage.setItem(SEEN, mark)
    setSeen(true)
  }
  return (
    <Sheet label="이용 정지 안내" onClose={close}>
      <div className="p-6 pb-8 text-center sm:pb-6">
        <h2 className="text-lg font-bold break-keep">{stop.until ? `${momentText(stop.until)}까지 이용이 정지됐어요` : '이용이 영구 정지됐어요'}</h2>
        <p className="mt-3 rounded-xl bg-neutral-500/8 px-4 py-3 text-left text-sm break-keep">{stop.reason}</p>
        <p className="mt-3 text-sm break-keep text-neutral-600 dark:text-neutral-300">매물 등록·채팅·글쓰기를 할 수 없고, 올린 매물과 글이 다른 사람에게 보이지 않아요. 둘러보기는 할 수 있어요.</p>
        <button
          type="button"
          className={`${primaryButton} mt-5 h-12 w-full`}
          onClick={() => {
            close()
            navigate('/profile?tab=safety')
          }}
        >
          자세히 보기·이의신청
        </button>
        <button type="button" className={`${plainButton} mt-2 h-11 w-full border-0`} onClick={close}>
          닫기
        </button>
      </div>
    </Sheet>
  )
}
