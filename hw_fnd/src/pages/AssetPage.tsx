import { useState } from 'react'
import { Link } from 'react-router-dom'
import { type AssetItem, type AssetProperty, consentAssets, deleteAsset, fetchAssets, withdrawAssets } from '../api/platform'
import { ApiProblem } from '../components/ApiProblem'
import { InfoList } from '../components/DetailParts'
import { AssetForm } from '../components/platform/AssetForm'
import { BetterHomesPanel } from '../components/platform/BetterHomesPanel'
import { Badge, Empty, ErrorLine, Loading, LoginGate, Page, Stat } from '../components/platform/PageParts'
import { cardBox, mutedText, plainButton, primaryButton, smallButton } from '../components/platform/styles'
import { useCurrentUser } from '../store/authStore'
import { CONTRACT_LABEL, CONVERSION_PCT, MINE_LABEL, basisText } from '../utils/contractPrice'
import { formatManwon, formatWon } from '../utils/format'
import { BASIS_LABEL, PROPERTY_LABEL, TENURE_LABEL, areaText, signedWon } from '../utils/platformText'
import { useAction } from '../utils/useAction'
import { useHomeCompare } from '../utils/useHomeCompare'
import { useLoad } from '../utils/useLoad'

/** 내 집·자산 — 지금 집과 보유 부동산의 시세·순자산, 지금보다 나은 집 */
export function AssetPage() {
  return (
    <Page title="내 집·자산" summary="현거주지와 보유 부동산을 설정하면 최근 시세와 순자산을 보여 드리고, 지금보다 나은 집을 찾아 드려요.">
      <LoginGate text="로그인하면 내 집의 시세와 순자산을 보고, 지금보다 나은 집을 제안받을 수 있어요.">
        <Assets />
      </LoginGate>
    </Page>
  )
}

type Editing = { property: AssetProperty | null; residence: boolean } | null

function Assets() {
  const user = useCurrentUser()
  const [version, setVersion] = useState(0)
  const [editing, setEditing] = useState<Editing>(null)
  const { data, error, loading } = useLoad(user ? `${user.memberId}#${version}` : null, fetchAssets)
  const reload = () => {
    setEditing(null)
    setVersion((v) => v + 1)
  }

  if (error != null) return <ApiProblem error={error} />
  if (!data) return <Loading />
  if (!data.consented) return loading ? <Loading /> : <Consent onDone={reload} />

  const home = data.items.find((i) => i.property.residence)
  const { total } = data
  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="순자산" value={signedWon(total.netWorth)} note={total.unknownValues > 0 ? `시세를 모르는 ${total.unknownValues}건은 뺐어요` : '시세·보증금에서 대출을 뺀 금액'} />
        <Stat label="시세 합계" value={formatWon(total.value)} />
        <Stat label="대출" value={formatWon(total.liability)} />
        <Stat label="한 달 주거비" value={formatWon(total.monthlyCost)} note="이자·월세·관리비" />
      </div>

      {editing ? (
        <AssetForm key={editing.property?.id ?? 'new'} property={editing.property} residence={editing.residence} onSaved={reload} onCancel={() => setEditing(null)} />
      ) : (
        <div className="flex flex-wrap gap-2">
          {!home && (
            <button type="button" className={primaryButton} onClick={() => setEditing({ property: null, residence: true })}>
              현거주지 설정
            </button>
          )}
          <button type="button" className={plainButton} onClick={() => setEditing({ property: null, residence: false })}>
            보유 부동산 더하기
          </button>
        </div>
      )}

      {data.items.length === 0 && !editing && <Empty>아직 적은 집이 없어요. 현거주지부터 설정해 보세요.</Empty>}
      <ul className="grid gap-3 lg:grid-cols-2">
        {data.items.map((i) => (
          <AssetCard key={i.property.id} item={i} onEdit={() => setEditing({ property: i.property, residence: i.property.residence })} onDeleted={reload} />
        ))}
      </ul>

      {home && <BetterHomesPanel key={`better-${home.property.id}`} home={home} />}
      <Withdraw onDone={reload} />
    </>
  )
}

function Consent({ onDone }: { onDone: () => void }) {
  const { busy, error, run } = useAction()
  return (
    <section className={`${cardBox} space-y-4`} aria-label="자산 정보 수집·이용 동의">
      <h2 className="text-sm font-semibold">자산 정보 수집·이용 동의</h2>
      <InfoList
        rows={[
          ['모으는 정보', '주소·면적·구매한 가격·보증금·월세·대출·관리비·메모'],
          ['쓰는 곳', '시세·순자산 계산과 더 나은 집 제안'],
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

function AssetCard({ item: i, onEdit, onDeleted }: { item: AssetItem; onEdit: () => void; onDeleted: () => void }) {
  const { busy, error, run } = useAction()
  const p = i.property
  const own = p.tenure === 'OWN'
  // 아파트 자가는 위의 평가액·'산 뒤 오른 금액'이 있으니, 전세·월세와 평가액이 없는 빌라·오피스텔만 최근 거래와 견준다
  const compared = useHomeCompare(p.residence && (!own || p.propertyType !== 'APT') ? p : null)
  // 평가액은 없어도 최근 거래가 있으면 '시세를 몰라요'를 그 위에 적지 않는다
  const onlyDeals = i.value == null && compared?.recent.avg != null
  return (
    <li className={cardBox}>
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-semibold">{p.name}</h2>
        {p.residence && <Badge tone="accent">현거주지</Badge>}
        <Badge>{TENURE_LABEL[p.tenure]}</Badge>
      </div>
      <p className={`mt-1 ${mutedText}`}>{[PROPERTY_LABEL[p.propertyType], p.address === p.name ? null : p.address, areaText(p.areaM2)].filter(Boolean).join(' · ')}</p>
      {own && !onlyDeals && (
        <p className="mt-3 text-lg font-bold tabular-nums">
          {i.value == null ? '시세를 몰라요' : formatWon(i.value)}
          <span className={`ml-2 font-normal ${mutedText}`}>{i.value != null ? BASIS_LABEL[i.valueBasis] : p.propertyType === 'APT' ? '시세를 직접 적거나 단지를 골라 주세요' : '시세를 직접 적으면 순자산에 들어가요'}</span>
        </p>
      )}
      {compared && (
        <p className="mt-3 text-lg font-bold tabular-nums">
          {compared.recent.avg == null ? '최근 거래 없음' : formatManwon(compared.recent.avg)}
          {compared.pct != null && (
            <span className={`ml-2 text-sm ${compared.pct > 0 ? 'text-rose-500' : compared.pct < 0 ? 'text-blue-500' : 'text-neutral-400'}`}>
              {MINE_LABEL[compared.contract]} 대비 {compared.pct > 0 ? '+' : ''}
              {compared.pct}%
            </span>
          )}
          <span className={`block font-normal ${mutedText}`}>
            최근 6개월 {CONTRACT_LABEL[compared.contract]} · {basisText(compared.scope, compared.town)} · {compared.recent.count}건
            {compared.contract === 'monthly' ? ` · 월세는 연 ${CONVERSION_PCT}% 로 보증금에 합침` : ''}
            {own && onlyDeals ? ' · 순자산에 넣으려면 시세를 직접 적어 주세요' : ''}
          </span>
        </p>
      )}
      <div className="mt-3">
        <InfoList
          rows={[
            // 전세·월세는 대출이 없으면 돌려받을 돈이 보증금 그대로라 같은 값을 두 번 적지 않는다
            [own ? '순자산' : '돌려받을 돈', i.equity == null || (!own && i.liability === 0) ? null : signedWon(i.equity)],
            ['구매 뒤 오른 금액', own && i.gain != null ? `${signedWon(i.gain)}${i.gainPct != null ? ` (${i.gainPct}%)` : ''}` : null],
            ['보증금', p.deposit ? formatWon(p.deposit) : null],
            ['월세', p.monthlyRent ? formatWon(p.monthlyRent) : null],
            ['대출', i.liability > 0 ? `${formatWon(i.liability)}${i.monthlyInterest > 0 ? ` · 한 달 이자 ${formatWon(i.monthlyInterest)}` : ''}` : null],
            ['단지 1년 시세', own && i.growthPct != null ? `${i.growthPct > 0 ? '+' : ''}${i.growthPct}% · 거래 ${i.tradeCount12m ?? 0}건` : null],
          ]}
        />
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        {p.complexId && (
          <Link to={`/apt/${encodeURIComponent(p.complexId)}`} className={smallButton}>
            단지 시세
          </Link>
        )}
        {own && (
          <Link to={`/listings/new?asset=${p.id}`} className={smallButton}>
            이 집 내놓기
          </Link>
        )}
        {/* 고치기·지우기는 좁은 화면에서도 함께 다음 줄로 */}
        <div className="ml-auto flex gap-2">
          <button type="button" className={smallButton} onClick={onEdit}>
            {p.residence ? '현거주지 바꾸기' : '고치기'}
          </button>
          <button
            type="button"
            className={smallButton}
            disabled={busy}
            onClick={async () => {
              if (window.confirm(`'${p.name}'을(를) 지울까요? 되돌릴 수 없어요.`) && (await run(() => deleteAsset(p.id)))) onDeleted()
            }}
          >
            지우기
          </button>
        </div>
      </div>
      <ErrorLine error={error} />
    </li>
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
