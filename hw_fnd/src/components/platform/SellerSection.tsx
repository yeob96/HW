import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import type { SellerKind, SellerStatus } from '../../api/client'
import { fetchMyBroker } from '../../api/platform'
import { useAuthStore, useCurrentUser } from '../../store/authStore'
import { switchMode } from '../../store/mode'
import { useAction } from '../../utils/useAction'
import { useLoad } from '../../utils/useLoad'
import { ApiProblem } from '../ApiProblem'
import { NavIcon, type NavIconName } from '../NavIcon'
import { OfficeSection } from './OfficeSection'
import { ErrorLine, Loading } from './PageParts'
import { cardBox, mutedText, plainButton, primaryButton } from './styles'

const KINDS: Record<SellerKind, { icon: NavIconName; label: string; title: string; points: string[] }> = {
  OWNER: { icon: 'post', label: '일반 판매자', title: '내 집을 직접 내놓아요', points: ['바로 매물을 올릴 수 있어요', '중개사무소에 맡길 수도 있어요'] },
  BROKER: { icon: 'listings', label: '중개사', title: '중개사무소를 운영해요', points: ['집주인의 중개 의뢰를 받아요', '사업자등록번호까지 확인되면 광고가 사라져요'] },
}

/** 회원정보 수정의 판매자 탭 — 일반·중개사 고르기 → (중개사면 사무소) → 첫 매물. 매물을 올리면 위에 구매자·판매자 단추가 생긴다 */
export function SellerSection() {
  const user = useCurrentUser()
  const seller = user?.seller ?? null
  const [choosing, setChoosing] = useState(false)
  if (!user) return null
  if (!seller || choosing) return <Choose current={seller?.kind ?? null} onDone={() => setChoosing(false)} />
  return <Registered memberId={user.memberId} seller={seller} onChange={() => setChoosing(true)} />
}

function Choose({ current, onDone }: { current: SellerKind | null; onDone: () => void }) {
  const setSeller = useAuthStore((s) => s.setSeller)
  const { busy, error, run } = useAction()
  const pick = async (kind: SellerKind) => {
    const ok = await run(async () => {
      const saved = await setSeller(kind)
      if (!saved.ok) throw new Error(saved.error)
    })
    if (ok) onDone()
  }
  return (
    <section className="mt-6 space-y-4">
      <div>
        <h2 className="text-lg font-bold">어떤 판매자인가요?</h2>
        <p className={`mt-1 break-keep ${mutedText}`}>매물을 하나 올리면 화면 위에 ‘구매자 · 판매자’ 단추가 생겨요. 나중에 바꿀 수 있어요.</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {(Object.keys(KINDS) as SellerKind[]).map((kind) => (
          <button
            key={kind}
            type="button"
            disabled={busy}
            onClick={() => pick(kind)}
            aria-current={kind === current ? 'true' : undefined}
            className={`flex cursor-pointer flex-col gap-3 rounded-2xl border p-5 text-left transition-all hover:-translate-y-0.5 hover:shadow-md disabled:opacity-60 ${
              kind === current ? 'border-orange-400 bg-orange-500/5' : 'border-neutral-200 hover:border-orange-400 dark:border-neutral-700 dark:hover:border-orange-500/60'
            }`}
          >
            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-orange-500/10 text-orange-600 dark:text-orange-400">
              <NavIcon name={KINDS[kind].icon} size={22} />
            </span>
            <span>
              <span className="block font-bold">{KINDS[kind].title}</span>
              <span className={mutedText}>{KINDS[kind].label}</span>
            </span>
            <ul className="space-y-1 text-sm">
              {KINDS[kind].points.map((p) => (
                <li key={p} className="flex gap-1.5 break-keep">
                  <span aria-hidden className="text-orange-600 dark:text-orange-400">
                    ✓
                  </span>
                  {p}
                </li>
              ))}
            </ul>
          </button>
        ))}
      </div>
      <ErrorLine error={error} />
      {current && (
        <button type="button" className={plainButton} onClick={onDone}>
          그대로 두기
        </button>
      )}
    </section>
  )
}

function Registered({ memberId, seller, onChange }: { memberId: string; seller: SellerStatus; onChange: () => void }) {
  const refreshMe = useAuthStore((s) => s.refreshMe)
  const [version, setVersion] = useState(0)
  const broker = seller.kind === 'BROKER'
  const { data, error } = useLoad(broker ? `${memberId}#${version}` : null, async () => ({ broker: await fetchMyBroker() }))
  const verified = data?.broker?.status === 'VERIFIED'
  return (
    <section className="mt-6 space-y-4">
      <div className={`${cardBox} flex flex-wrap items-center gap-3`}>
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-orange-500/10 text-orange-600 dark:text-orange-400">
          <NavIcon name={KINDS[seller.kind].icon} size={22} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-bold">{KINDS[seller.kind].label}</p>
          <p className={`break-keep ${mutedText}`}>{seller.listings > 0 ? `올린 매물 ${seller.listings}건` : '등록했어요. 아직 올린 매물이 없어요'}</p>
        </div>
        <button type="button" className={plainButton} onClick={onChange}>
          유형 바꾸기
        </button>
      </div>
      {broker && error != null && <ApiProblem error={error} />}
      {broker && error == null && !data && <Loading />}
      {broker && data && (
        <OfficeSection
          key={version}
          broker={data.broker}
          onSaved={() => {
            setVersion((v) => v + 1)
            void refreshMe()
          }}
        />
      )}
      {(!broker || data?.broker) && <Next seller={seller} waiting={broker && !verified} />}
    </section>
  )
}

/** 다음에 할 일 */
function Next({ seller, waiting }: { seller: SellerStatus; waiting: boolean }) {
  const navigate = useNavigate()
  if (seller.canSwitch) {
    return (
      <div className={`${cardBox} flex flex-wrap items-center gap-3`}>
        <p className="min-w-0 flex-1 text-sm break-keep">화면 위의 ‘구매자 · 판매자’ 단추로 언제든 화면을 바꿀 수 있어요.</p>
        <button
          type="button"
          className={primaryButton}
          onClick={() => {
            void switchMode('SELLER')
            navigate('/sell')
          }}
        >
          판매자 화면으로
        </button>
      </div>
    )
  }
  return (
    <div className={`${cardBox} text-center`}>
      <p className="font-bold">{waiting ? '사무소가 확인되면 중개 매물을 올릴 수 있어요' : '이제 첫 매물을 올려 보세요'}</p>
      <p className={`mt-1 break-keep ${mutedText}`}>{waiting ? '기다리는 동안 내가 가진 집은 집주인으로 올릴 수 있어요.' : '올리는 순간 조건이 맞는 회원에게 알림이 가고, 위에 판매자 단추가 생겨요.'}</p>
      <Link to="/listings/new" className={`${waiting ? plainButton : primaryButton} mt-4`}>
        {waiting ? '집주인으로 올리기' : '첫 매물 올리기'}
      </Link>
    </div>
  )
}
