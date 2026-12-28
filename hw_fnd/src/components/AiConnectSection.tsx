import { useState } from 'react'
import { type AiConnection, disconnectAi, fetchAiConnections } from '../api/ai'
import { dayText } from '../utils/safetyText'
import { useAction } from '../utils/useAction'
import { useLoad } from '../utils/useLoad'
import { ErrorLine, Loading } from './platform/PageParts'
import { cardBox, mutedText, primaryButton, smallButton } from './platform/styles'

/** 회원정보의 '연결한 AI' — 연결 주소를 복사해 AI 에 넣고, 연결해 둔 것을 끊는다 (docs/ai-access.md) */
export function AiConnectSection() {
  const [version, setVersion] = useState(0)
  const { data, error, loading } = useLoad(`ai#${version}`, fetchAiConnections)

  return (
    <div className="mt-6 space-y-4 text-neutral-900 dark:text-neutral-100">
      {error != null ? (
        <p className="text-sm break-keep text-neutral-500 dark:text-neutral-400">불러오지 못했어요. 잠시 뒤 다시 열어 주세요.</p>
      ) : !data ? (
        <Loading />
      ) : (
        <>
          <section className={cardBox}>
            <h2 className="text-sm font-semibold">내 AI 로 집 구하기</h2>
            <p className={`mt-0.5 break-keep ${mutedText}`}>Claude 나 ChatGPT 와 대화하면서 집 구하기 인터뷰를 하고, 맞는 집을 링크로 받아요.</p>
            <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm break-keep">
              <li>아래 연결 주소를 복사해요.</li>
              <li>AI 앱의 설정에서 커넥터(연결)를 새로 추가하고 주소를 붙여 넣어요.</li>
              <li>열리는 화면에서 허락하면 끝나요. 그다음부터 “집 구해 줘”라고 말하면 돼요.</li>
            </ol>
            <CopyUrl url={data.url} />
          </section>
          <Connections list={data.connections} stale={loading} onChanged={() => setVersion((v) => v + 1)} />
        </>
      )}
    </div>
  )
}

function CopyUrl({ url }: { url: string }) {
  const [copied, setCopied] = useState<boolean | null>(null)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
    } catch {
      // http 주소나 권한이 없는 곳 — 직접 복사하게
      setCopied(false)
    }
  }
  return (
    <div className="mt-3">
      <div className="flex items-center gap-2">
        <input
          readOnly
          value={url}
          aria-label="연결 주소"
          onFocus={(e) => e.target.select()}
          className="h-10 min-w-0 flex-1 rounded-lg border border-neutral-200 bg-transparent px-3 text-sm outline-none focus:border-orange-400 dark:border-neutral-700"
        />
        <button type="button" className={primaryButton} onClick={copy}>
          {copied ? '복사했어요' : '복사'}
        </button>
      </div>
      {copied === false && (
        <p role="alert" className={`mt-1 ${mutedText}`}>
          자동으로 복사하지 못했어요. 주소를 눌러 직접 복사해 주세요.
        </p>
      )}
    </div>
  )
}

function Connections({ list, stale, onChanged }: { list: AiConnection[]; stale: boolean; onChanged: () => void }) {
  return (
    <section className={cardBox}>
      <h2 className="text-sm font-semibold">
        연결한 AI {list.length > 0 && <span className="text-orange-600 dark:text-orange-400">{list.length}</span>}
      </h2>
      <p className={`mt-0.5 break-keep ${mutedText}`}>끊으면 그 AI 는 바로 내 정보를 볼 수 없어요. 저장해 둔 인터뷰 답은 그대로 남아요.</p>
      {list.length === 0 ? (
        <p className="mt-3 text-sm text-neutral-500 dark:text-neutral-400">아직 연결한 AI 가 없어요.</p>
      ) : (
        <ul className="mt-3 divide-y divide-neutral-100 dark:divide-neutral-800">
          {list.map((c) => (
            <Row key={c.service} c={c} disabled={stale} onDone={onChanged} />
          ))}
        </ul>
      )}
    </section>
  )
}

function Row({ c, disabled, onDone }: { c: AiConnection; disabled: boolean; onDone: () => void }) {
  const [asking, setAsking] = useState(false)
  const { busy, error, run } = useAction()
  return (
    <li className="py-2.5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium">{c.name}</span>
          <span className={mutedText}>
            {dayText(c.approvedAt)} 연결 · {c.lastUsedAt ? `${dayText(c.lastUsedAt)} 마지막으로 씀` : '아직 쓰지 않음'}
          </span>
        </span>
        {asking ? (
          <span className="flex items-center gap-2">
            <span className="text-xs">끊을까요?</span>
            <button type="button" className={smallButton} onClick={() => setAsking(false)}>
              취소
            </button>
            <button type="button" className={`${primaryButton} h-8 px-3 text-xs`} disabled={busy || disabled} onClick={async () => (await run(() => disconnectAi(c.service))) && onDone()}>
              끊기
            </button>
          </span>
        ) : (
          <button type="button" className={smallButton} disabled={disabled} onClick={() => setAsking(true)}>
            연결 끊기
          </button>
        )}
      </div>
      <ErrorLine error={error} />
    </li>
  )
}
