import { useState } from 'react'
import { Link } from 'react-router-dom'
import { fetchOnbidRegions } from '../api/client'
import { type AuctionNote, type NoteStage, type RecommendQuery, type Recommendation, fetchAuctionNotes, fetchRecommendations } from '../api/platform'
import { ApiProblem } from '../components/ApiProblem'
import { CautionBadges } from '../components/CautionBadges'
import { DetailSection } from '../components/DetailParts'
import { FavoriteButton } from '../components/FavoriteButton'
import { CheckOption } from '../components/ListTemplate'
import { FieldGroup, MoneyField, SelectField } from '../components/platform/Fields'
import { Badge, Empty, Loading, LoginGate, Page } from '../components/platform/PageParts'
import { cardBox, mutedText, plainButton, primaryButton, smallButton } from '../components/platform/styles'
import { RegionMultiPicker } from '../components/RegionMultiPicker'
import { useCurrentUser } from '../store/authStore'
import { currentDefaultRegions, toPickerDepth } from '../utils/defaultRegions'
import { formatBidTime, formatWon } from '../utils/format'
import { dDay } from '../utils/onbidFormat'
import { STAGE_LABEL } from '../utils/platformText'
import { useLoad } from '../utils/useLoad'

const USAGE: Record<string, string> = {
  아파트: '아파트',
  오피스텔: '오피스텔',
  다세대주택: '다세대주택',
  연립주택: '연립주택',
  단독주택: '단독주택',
  다가구주택: '다가구주택',
}

/** 공매 투자 — 내가 조사 중인 물건과, 시세·권리·예산으로 고른 추천 */
export function InvestPage() {
  return (
    <Page
      title="공매 추천·내 물건"
      summary="입찰을 받고 있는 주거용 물건을 시세, 권리 주의, 낙찰가율, 예산으로 견줘 골라 드려요."
      actions={
        <>
          <Link to="/auction" className={plainButton}>
            공매 전체 보기
          </Link>
          <Link to="/analysis" className={plainButton}>
            등기부 분석
          </Link>
        </>
      }
    >
      <LoginGate text="로그인하면 권리조사 점검표와 입찰가 계산을 저장하고, 조사 중인 물건을 한눈에 볼 수 있어요.">
        <MyNotes />
      </LoginGate>
      <Recommend />
    </Page>
  )
}

const STAGE_TONE: Record<NoteStage, 'plain' | 'accent' | 'good' | 'bad'> = { RESEARCH: 'accent', READY: 'accent', BID: 'accent', WON: 'good', LOST: 'bad', DROPPED: 'plain' }

function MyNotes() {
  const user = useCurrentUser()
  const { data, error } = useLoad(user ? user.memberId : null, fetchAuctionNotes)
  if (error != null) return <ApiProblem error={error} />
  if (!data) return <Loading />
  if (data.length === 0) {
    return <Empty>아직 조사 중인 물건이 없어요. 물건 상세의 ‘권리조사 점검표’에서 저장하면 여기에 모여요.</Empty>
  }
  return (
    <DetailSection title="조사 중인 물건" aside={`${data.length}건`}>
      <ul className="divide-y divide-neutral-100 dark:divide-neutral-800">
        {data.map((n) => (
          <NoteRow key={n.item.onbidCltrno} n={n} />
        ))}
      </ul>
    </DetailSection>
  )
}

function NoteRow({ n }: { n: AuctionNote }) {
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3">
      <Badge tone={STAGE_TONE[n.stage]}>{STAGE_LABEL[n.stage]}</Badge>
      <Link to={`/auction/${n.item.onbidCltrno}`} className="min-w-0 flex-1 basis-60 truncate text-sm font-semibold hover:underline">
        {n.item.cltrNm ?? '이름 없는 물건'}
      </Link>
      <span className="text-sm tabular-nums">{n.myBid != null ? `입찰 예정 ${formatWon(n.myBid)}` : `최저 ${formatWon(n.item.lowstBidPrc)}`}</span>
      <span className={mutedText}>
        점검 {n.checkedCount}/{n.checklist.length}
        {n.problemCount > 0 && ` · 문제 ${n.problemCount}`}
      </span>
      <span className="text-xs font-semibold" title={`입찰 마감 ${formatBidTime(n.item.bidEndDt)}`}>
        {dDay(n.item.bidEndDt)}
      </span>
    </li>
  )
}

function Recommend() {
  const { data: regions = {} } = useLoad('onbid-regions', fetchOnbidRegions)
  const [form, setForm] = useState<RecommendQuery>(() => ({ budget: null, areas: toPickerDepth(currentDefaultRegions(), false, 2), usgSclsNm: null, includeWarning: false }))
  const [query, setQuery] = useState(form)
  const set = (patch: Partial<RecommendQuery>) => setForm((f) => ({ ...f, ...patch }))
  const { data, error, loading } = useLoad(JSON.stringify(query), (signal) => fetchRecommendations(query, signal))
  return (
    <DetailSection title="추천 물건">
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault()
          setQuery(form)
        }}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <FieldGroup label="지역">
            <RegionMultiPicker regions={regions} depth={2} value={form.areas} onChange={(v) => set({ areas: v })} />
          </FieldGroup>
          <MoneyField label="쓸 수 있는 돈" value={form.budget} onChange={(v) => set({ budget: v })} hint="최저입찰가가 이 금액을 넘는 물건은 빼요." />
          <SelectField label="용도" value={form.usgSclsNm} onChange={(v) => set({ usgSclsNm: v })} options={USAGE} empty="주거용 모두" />
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <CheckOption checked={form.includeWarning} onChange={(v) => set({ includeWarning: v })}>
            떠안을 권리가 있는 물건도 보기
          </CheckOption>
          <button type="submit" className={`${primaryButton} ml-auto`}>
            추천 받기
          </button>
        </div>
      </form>
      <div className="mt-5 space-y-3">
        {loading && <Loading />}
        {!loading && error != null && <ApiProblem error={error} />}
        {!loading && error == null && data && (
          <>
            <p className={`break-keep ${mutedText}`}>
              물건 {data.compared.toLocaleString()}건을 견줬고, 그중 {data.withMarket.toLocaleString()}건은 실거래 시세까지 봤어요. 점수는 조사 순서를 정하는 데 쓰고, 입찰 전에는 권리를 직접 확인하세요.
            </p>
            {data.items.length === 0 ? (
              <Empty>조건에 맞는 물건이 없어요. 지역이나 예산을 넓혀 보세요.</Empty>
            ) : (
              <ol className="space-y-3">
                {data.items.map((r) => (
                  <RecommendCard key={r.item.onbidCltrno} r={r} />
                ))}
              </ol>
            )}
          </>
        )}
      </div>
    </DetailSection>
  )
}

function RecommendCard({ r }: { r: Recommendation }) {
  const i = r.item
  return (
    <li className={cardBox}>
      <div className="flex flex-wrap items-start gap-3">
        <span className="flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-lg bg-orange-500/10 text-orange-700" title="100점 만점">
          <b className="text-base leading-none tabular-nums">{r.score}</b>
          <span className="text-[10px]">점</span>
        </span>
        <div className="min-w-0 flex-1 basis-60">
          <Link to={`/auction/${i.onbidCltrno}`} className="font-semibold hover:underline">
            {i.cltrNm ?? '이름 없는 물건'}
          </Link>
          <p className={mutedText}>
            {[i.usgSclsNm, i.address ?? [i.sdNm, i.sggNm, i.emdNm].filter(Boolean).join(' '), i.pbctStatNm].filter(Boolean).join(' · ')}
          </p>
          <div className="mt-1">
            <CautionBadges cautions={i.cautions} size={16} />
          </div>
        </div>
        <div className="text-right">
          <p className={mutedText}>최저입찰가</p>
          <p className="font-bold tabular-nums">{formatWon(i.lowstBidPrc)}</p>
          <p className={mutedText}>{r.marketPrice != null ? `시세 ${formatWon(r.marketPrice)}` : '시세 모름'}</p>
        </div>
        <FavoriteButton type="AUCTION" id={String(i.onbidCltrno)} small />
      </div>
      <ul className="mt-3 space-y-1 text-sm break-keep">
        {r.reasons.map((x) => (
          <li key={x} className="text-emerald-700">
            ＋ {x}
          </li>
        ))}
        {r.risks.map((x) => (
          <li key={x} className="text-red-700">
            － {x}
          </li>
        ))}
      </ul>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Link to={`/auction/${i.onbidCltrno}`} className={smallButton}>
          입찰가 계산·점검하기
        </Link>
        <span className={mutedText}>
          입찰 마감 {formatBidTime(i.bidEndDt)} ({dDay(i.bidEndDt)}){r.expectedBid != null && ` · 예상 낙찰가 ${formatWon(r.expectedBid)}`}
        </span>
      </div>
    </li>
  )
}
