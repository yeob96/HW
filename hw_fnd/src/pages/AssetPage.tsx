import { type ReactNode, useCallback, useState } from 'react'
import { type AssetProperty, type PresaleRight, consentAssets, fetchAssets, withdrawAssets } from '../api/platform'
import { ApiProblem } from '../components/ApiProblem'
import { InfoList } from '../components/DetailParts'
import { AssetForm } from '../components/platform/AssetForm'
import { BetterHomesPanel } from '../components/platform/BetterHomesPanel'
import { HomeCard } from '../components/platform/HomeCard'
import { ErrorLine, Loading, LoginGate, Page } from '../components/platform/PageParts'
import { AssetList, ContractSchedule, PortfolioSummary } from '../components/platform/PortfolioPanel'
import { PresaleCard } from '../components/platform/PresaleCard'
import { PresaleForm } from '../components/platform/PresaleForm'
import { cardBox, mutedText, plainButton, primaryButton } from '../components/platform/styles'
import { useCurrentUser } from '../store/authStore'
import { useAction } from '../utils/useAction'
import { useLoad } from '../utils/useLoad'

/** 부동산 관리 — 지금 사는 집이 먼저, 가진 분양권과 부동산이 더 있으면 한곳에 모아 본다 */
export function AssetPage() {
  return (
    <Page title="부동산 관리" summary="지금 사는 집과 가진 부동산·분양권의 시세, 계약 만기, 매달 드는 돈을 한곳에서 봐요.">
      <LoginGate
        text="내 집과 계약을 한곳에서 관리하세요"
        points={['내 집이 산 값보다 얼마나 올랐는지 봐요', '전월세 계약이 끝나기 전에 미리 알려 드려요', '대출 이자와 분양권 낼 날짜를 달마다 정리해요']}
        browse={{ label: '아파트 시세 보기', to: '/apt' }}
      >
        <Assets />
      </LoginGate>
    </Page>
  )
}

/** 고치는 집 — property 가 없으면 새로 적기 */
type Editing = { property: AssetProperty | null; residence: boolean } | null
/** 고치는 분양권 — right 가 없으면 새로 적기 */
type EditingRight = { right: PresaleRight | null } | null

function Assets() {
  const user = useCurrentUser()
  const [version, setVersion] = useState(0)
  const [editing, setEditing] = useState<Editing>(null)
  const [editingRight, setEditingRight] = useState<EditingRight>(null)
  const [open, setOpen] = useState<string | null>(null)
  const { data, error, loading } = useLoad(user ? `${user.memberId}#${version}` : null, fetchAssets)
  const reload = () => {
    setEditing(null)
    setEditingRight(null)
    setVersion((v) => v + 1)
  }

  if (error != null) return <ApiProblem error={error} />
  if (!data) return <Loading />
  if (!data.consented) return loading ? <Loading /> : <Consent onDone={reload} />

  const home = data.items.find((i) => i.property.residence)
  const others = data.items.filter((i) => !i.property.residence)
  const presales = data.presales ?? []
  const form = editing && (
    <InView>
      <AssetForm key={editing.property?.id ?? 'new'} property={editing.property} residence={editing.residence} onSaved={reload} onCancel={() => setEditing(null)} />
    </InView>
  )
  const editingHome = editing != null && (editing.property ? editing.property.id === home?.property.id : editing.residence)
  const addButton = (
    <button type="button" className={plainButton} onClick={() => setEditing({ property: null, residence: false })}>
      + 부동산 더하기
    </button>
  )
  const rightForm = editingRight && (
    <InView>
      <PresaleForm key={editingRight.right?.id ?? 'new'} right={editingRight.right} onSaved={reload} onCancel={() => setEditingRight(null)} />
    </InView>
  )
  const addRight = (
    <button type="button" className={plainButton} onClick={() => setEditingRight({ right: null })}>
      + 분양권 더하기
    </button>
  )
  const showOf = (id: string) => {
    if (id !== home?.property.id) setOpen(id)
    // 펼친 뒤의 자리로
    requestAnimationFrame(() => document.getElementById(id === home?.property.id ? 'asset-home' : `asset-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
  }

  return (
    <>
      <div id="asset-home" className="scroll-mt-24">
        {editingHome ? (
          form
        ) : home ? (
          <HomeCard item={home} onEdit={() => setEditing({ property: home.property, residence: true })} onDeleted={reload} />
        ) : (
          <section className={`${cardBox} py-10 text-center`}>
            <p className="text-lg font-bold">지금 어디에 살고 있나요?</p>
            <p className="mx-auto mt-1 max-w-md text-sm break-keep text-neutral-500 dark:text-neutral-400">자가면 얼마나 올랐는지, 전세·월세면 만기까지 며칠 남았는지와 매달 나가는 돈을 보여 드려요.</p>
            <button type="button" className={`${primaryButton} mt-4`} onClick={() => setEditing({ property: null, residence: true })}>
              지금 사는 집 적기
            </button>
          </section>
        )}
      </div>

      {/* 한 곳뿐이면 그 카드로 충분하다 */}
      {(others.length > 0 || (home && presales.length > 0) || presales.length > 1) && <PortfolioSummary data={data} />}
      {others.length > 0 && <ContractSchedule items={data.items} onPick={showOf} />}

      {editingRight && !editingRight.right && rightForm}
      {presales.length > 0 && (
        <section aria-label="가진 분양권">
          <div className="mb-2 flex items-center gap-2">
            <h2 className="text-sm font-semibold">
              가진 분양권 <span className="text-orange-700">{presales.length}</span>
            </h2>
            <div className="ml-auto">{addRight}</div>
          </div>
          <div className="space-y-4">
            {presales.map((i) => (editingRight?.right?.id === i.right.id ? <div key={i.right.id}>{rightForm}</div> : <PresaleCard key={i.right.id} item={i} open={presales.length === 1} onEdit={() => setEditingRight({ right: i.right })} onDeleted={reload} />))}
          </div>
        </section>
      )}

      {editing && !editing.property && !editing.residence && form}
      {others.length > 0 ? (
        <AssetList
          items={others}
          open={open}
          onOpen={setOpen}
          editing={editing?.property && !editingHome ? { id: editing.property.id, form } : null}
          onEdit={(i) => setEditing({ property: i.property, residence: false })}
          onDeleted={reload}
          action={
            <div className="flex flex-wrap gap-2">
              {presales.length === 0 && addRight}
              {addButton}
            </div>
          }
        />
      ) : (
        !editing && (
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-dashed border-neutral-300 px-4 py-4 dark:border-neutral-700">
            <p className="min-w-56 flex-1 text-sm break-keep text-neutral-500 dark:text-neutral-400">
              {presales.length > 0 ? '가진 부동산이 더 있으면 순자산, 세 준 계약의 만기, 드나드는 돈을 한곳에 모아 드려요.' : '가진 부동산이 더 있으면 순자산과 드나드는 돈을 모아 드리고, 분양권은 낸 돈과 중도금 대출 이자까지 셈해 드려요.'}
            </p>
            {addButton}
            {presales.length === 0 && addRight}
          </div>
        )
      )}

      {home && <BetterHomesPanel key={`better-${home.property.id}`} home={home} />}
      <Withdraw onDone={reload} />
    </>
  )
}

/** 양식을 열면 그 자리로 — 화면 아래쪽 단추로 열어도 첫 칸이 보인다 */
function InView({ children }: { children: ReactNode }) {
  const show = useCallback((el: HTMLDivElement | null) => el?.scrollIntoView({ behavior: 'smooth', block: 'start' }), [])
  return (
    <div ref={show} className="scroll-mt-24">
      {children}
    </div>
  )
}

function Consent({ onDone }: { onDone: () => void }) {
  const { busy, error, run } = useAction()
  return (
    <section className={`${cardBox} space-y-4`} aria-label="자산 정보 수집·이용 동의">
      <h2 className="text-sm font-semibold">자산 정보 수집·이용 동의</h2>
      <InfoList
        rows={[
          ['모으는 정보', '주소·면적·구매한 가격·보증금·월세·대출·관리비·계약 기간, 분양권의 동·호·분양가·내는 일정·중도금 대출, 메모'],
          ['쓰는 곳', '시세·순자산 계산, 계약 만기 알림, 더 나은 집 제안'],
          ['보관 기간', '동의를 거두거나 탈퇴할 때까지. 그때 모두 지워요'],
          ['보는 사람', '나만 볼 수 있어요. 중개사나 다른 회원에게 보이지 않아요'],
        ]}
      />
      <p className={`break-keep ${mutedText}`}>동의하지 않아도 다른 기능은 그대로 쓸 수 있어요. 이 화면만 쓸 수 없어요.</p>
      <ErrorLine error={error} />
      <button
        type="button"
        className={primaryButton}
        disabled={busy}
        onClick={async () => {
          if (await run(consentAssets)) onDone()
        }}
      >
        동의하고 시작하기
      </button>
    </section>
  )
}

function Withdraw({ onDone }: { onDone: () => void }) {
  const { busy, error, run } = useAction()
  return (
    <div className={`flex flex-wrap items-center gap-2 pt-2 ${mutedText}`}>
      <span>적은 정보는 나만 볼 수 있어요.</span>
      <button
        type="button"
        className="cursor-pointer underline"
        disabled={busy}
        onClick={async () => {
          if (window.confirm('동의를 거두면 적어 둔 자산이 모두 지워지고 되돌릴 수 없어요. 계속할까요?') && (await run(withdrawAssets))) onDone()
        }}
      >
        동의 거두고 모두 지우기
      </button>
      <ErrorLine error={error} />
    </div>
  )
}
