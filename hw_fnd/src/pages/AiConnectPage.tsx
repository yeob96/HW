import { type ReactNode, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { type AiRequest, type AiService, allowAi, checkAiRequest, refuseAi } from '../api/ai'
import { ApiError } from '../api/client'
import type { ProfileNotice } from '../components/PendingSocialLinker'
import { ErrorLine, Loading } from '../components/platform/PageParts'
import { cardBox, mutedText, plainButton, primaryButton } from '../components/platform/styles'
import { useAuthStore, useCurrentUser } from '../store/authStore'
import { useUiStore } from '../store/uiStore'
import { aiRequestFrom } from '../utils/aiConnect'
import { useAction } from '../utils/useAction'
import { useLoad } from '../utils/useLoad'

/** 그 AI 를 만든 곳 — 연결하면 정보가 거기로 간다 */
const COMPANY: Record<AiService, { name: string; privacy: string }> = {
  CLAUDE: { name: 'Anthropic', privacy: 'https://www.anthropic.com/legal/privacy' },
  CHATGPT: { name: 'OpenAI', privacy: 'https://openai.com/policies/privacy-policy' },
}

// 도구 세 가지(백엔드 ai/AiHomeTools)로 되는 일과 안 되는 일
const CAN: ReactNode[] = [
  <>
    <b className="font-semibold">집 구하기 인터뷰 답을 보고 고쳐요</b> — 지역·예산·크기·이사할 때 등. 사이트의 인터뷰와 같은 답이에요. 다니는 곳은 어디인지 알려 주지 않고, 새로 말하면 바꿔 저장해요.
  </>,
  <>
    <b className="font-semibold">맞는 집 몇 곳의 요약을 받아요</b> — 동네·단지 이름, 가격, 크기, 걸리는 시간과 사이트 링크
  </>,
]
const CANNOT: ReactNode[] = ['비밀번호·이메일·전화번호·주소 보기', '채팅·관심 목록 보기, 관심 누르기, 매물 올리기', '판매자가 쓴 글, 매물의 자세한 주소와 연락처 받기']

/** 다른 사이트의 틀 안에서 열렸는지 — 가려 놓고 허락 단추를 누르게 하는 것을 막는다. 서버(Caddy·nginx)도 막는다 */
const framed = window.self !== window.top

/**
 * AI 서비스(Claude·ChatGPT)가 회원의 브라우저를 보내는 허락 화면 (docs/ai-access.md).
 * 주소의 값이 맞는지 서버에 먼저 확인하고, 로그인한 회원이 허락하면 서버가 준 주소로 돌려보낸다.
 */
export function AiConnectPage() {
  const { search } = useLocation()
  if (framed) {
    return (
      <Frame>
        <p className="text-sm break-keep">이 화면은 다른 사이트 안에서는 열 수 없어요.</p>
        <a className={`${primaryButton} mt-4`} href={window.location.href} target="_blank" rel="noopener noreferrer">
          새 창에서 열기
        </a>
      </Frame>
    )
  }
  return <Consent key={search} request={aiRequestFrom(search)} />
}

function Frame({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-[calc(100dvh-57px)] bg-white px-4 py-6 text-neutral-900 sm:py-10 dark:bg-neutral-900 dark:text-neutral-100">
      <div className="mx-auto max-w-md text-center">{children}</div>
    </div>
  )
}

function Consent({ request }: { request: AiRequest }) {
  const [attempt, setAttempt] = useState(0)
  const { data: asked, error, loading } = useLoad(`check#${attempt}`, () => checkAiRequest(request))
  const notice = (useLocation().state as { notice?: ProfileNotice } | null)?.notice
  const user = useCurrentUser()
  const logout = useAuthStore((s) => s.logout)
  const openAuthModal = useUiStore((s) => s.openAuthModal)
  const { busy, error: failed, run } = useAction()
  /** 돌아가는 중 — 주소를 받으면 단추를 치운다 */
  const [leaving, setLeaving] = useState<{ to: string; allowed: boolean } | null>(null)

  if (loading) {
    return (
      <Frame>
        <Loading />
      </Frame>
    )
  }
  if (error != null || !asked) {
    const status = error instanceof ApiError ? error.status : 0
    // 꺼져 있으면 서버에 주소 자체가 없다(404)
    const off = status === 404
    return (
      <Frame>
        <h1 className="text-lg font-bold break-keep">{off ? '지금은 AI 연결을 받지 않아요' : status === 400 ? '연결할 수 없는 요청이에요' : '연결 요청을 확인하지 못했어요'}</h1>
        <p className="mt-2 text-sm break-keep text-neutral-600 dark:text-neutral-300">
          {off
            ? '아직 준비 중인 기능이에요. 집 구하기는 사이트에서 바로 할 수 있어요.'
            : status === 400
              ? (error as ApiError).message
              : '인터넷 연결을 확인하고 다시 해 주세요.'}
        </p>
        <div className="mt-5 flex justify-center gap-2">
          {!off && status !== 400 && (
            <button type="button" className={primaryButton} onClick={() => setAttempt((n) => n + 1)}>
              다시 확인
            </button>
          )}
          <Link to="/find" className={off ? primaryButton : plainButton}>
            집 구하기로 가기
          </Link>
        </div>
      </Frame>
    )
  }

  const name = asked.name
  const company = COMPANY[asked.service]
  const send = (allowed: boolean) =>
    run(async () => {
      const { redirectTo } = await (allowed ? allowAi : refuseAi)(request)
      setLeaving({ to: redirectTo, allowed })
      window.location.assign(redirectTo)
    })

  if (leaving) {
    return (
      <Frame>
        <h1 className="text-lg font-bold break-keep">{leaving.allowed ? '연결을 허락했어요' : '연결하지 않았어요'}</h1>
        <p className="mt-2 text-sm break-keep text-neutral-600 dark:text-neutral-300">{name} 로 돌아가는 중이에요…</p>
        <a className={`${plainButton} mt-5`} href={leaving.to}>
          넘어가지 않으면 누르기
        </a>
      </Frame>
    )
  }

  const stopped = user?.stop != null
  return (
    <Frame>
      <p aria-hidden className="flex items-center justify-center gap-2 text-sm font-bold">
        <span className="rounded-full border border-neutral-200 px-3 py-1.5 dark:border-neutral-700">{name}</span>
        <span className="text-neutral-400">↔</span>
        <span className="rounded-full bg-[#ea580c] px-3 py-1.5 text-white">HW</span>
      </p>
      <h1 className="mt-4 text-xl font-bold break-keep">{name} 를 내 HW 계정에 연결할까요?</h1>
      <p className="mt-2 text-sm break-keep text-neutral-600 dark:text-neutral-300">연결하면 {name} 와 대화하면서 집 구하기 인터뷰를 하고, 맞는 집을 골라 볼 수 있어요.</p>

      {notice?.kind === 'error' && (
        <p role="alert" className="mt-3 rounded-lg bg-red-500/10 px-3 py-2 text-left text-xs break-keep text-red-700">
          {notice.text}
        </p>
      )}

      <div className={`${cardBox} mt-5 text-left`}>
        <h2 className="text-sm font-semibold">{name} 가 할 수 있는 것</h2>
        <List mark="✓" tone="text-emerald-700 dark:text-emerald-400" items={CAN} />
        <h2 className="mt-4 text-sm font-semibold">할 수 없는 것</h2>
        <List mark="✕" tone="text-neutral-400 dark:text-neutral-500" items={CANNOT} />
      </div>

      <p className={`mt-3 text-left break-keep ${mutedText}`}>
        위의 답과 추천 요약은 {name} 를 만든 {company.name}(미국 등)의 서버로 가고, 거기서는{' '}
        <a href={company.privacy} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
          {company.name} 의 개인정보 처리방침
        </a>
        을 따라요. 연결은 회원정보의 ‘연결한 AI’에서 언제든 끊을 수 있어요.
      </p>

      <div className="mt-5">
        {user ? (
          <>
            <p className="mb-2 text-sm break-keep">
              <b className="font-semibold">{user.id}</b>님 계정으로 연결해요 ·{' '}
              <button type="button" className="cursor-pointer text-neutral-500 underline underline-offset-2 dark:text-neutral-400" onClick={logout}>
                다른 계정으로
              </button>
            </p>
            {stopped && <p className="mb-2 rounded-lg bg-red-500/10 px-3 py-2 text-left text-xs break-keep text-red-700">이용이 정지된 동안에는 AI 를 연결할 수 없어요. 까닭은 회원정보의 ‘차단·신고’에서 볼 수 있어요.</p>}
            <div className="flex gap-2">
              <button type="button" className={`${plainButton} h-12 flex-1`} disabled={busy} onClick={() => send(false)}>
                거절
              </button>
              <button type="button" className={`${primaryButton} h-12 flex-[2]`} disabled={busy || stopped} onClick={() => send(true)}>
                {busy ? '보내는 중…' : '허락하고 연결'}
              </button>
            </div>
          </>
        ) : (
          <>
            <button type="button" className={`${primaryButton} h-12 w-full`} onClick={() => openAuthModal(`${name} 를 연결하려면 로그인해 주세요. 계정이 없으면 아래에서 가입하면 돼요.`)}>
              로그인·가입하고 계속
            </button>
            <button type="button" className={`${plainButton} mt-2 h-11 w-full border-0`} disabled={busy} onClick={() => send(false)}>
              연결하지 않고 돌아가기
            </button>
          </>
        )}
        <ErrorLine error={failed} />
      </div>
    </Frame>
  )
}

function List({ mark, tone, items }: { mark: string; tone: string; items: ReactNode[] }) {
  return (
    <ul className="mt-2 space-y-1.5 text-[13px] leading-relaxed break-keep">
      {items.map((item, i) => (
        <li key={i} className="flex gap-2">
          <span aria-hidden className={`shrink-0 font-bold ${tone}`}>
            {mark}
          </span>
          <span className="min-w-0">{item}</span>
        </li>
      ))}
    </ul>
  )
}
