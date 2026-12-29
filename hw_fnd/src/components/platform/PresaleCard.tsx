import { type ReactNode, useState } from 'react'
import { Link } from 'react-router-dom'
import { type PresaleItem, type PresalePayment, deletePresale } from '../../api/platform'
import { formatWon } from '../../utils/format'
import { daysBetween, todayKst } from '../../utils/noticePlaces'
import { areaText, signedWon } from '../../utils/platformText'
import { INTEREST_LABEL, nextPayment, paymentLabels, presaleBasisNote } from '../../utils/presaleRight'
import { ComplexPresaleBox } from '../ComplexPresaleBox'
import { InfoTip } from '../InfoTip'
import { LocationPanel } from '../LocationPanel'
import { Change, ManageButtons } from './AssetParts'
import { Badge } from './PageParts'
import { PARTS, cardBox, mutedText, smallButton } from './styles'

const dot = (day: string) => day.replaceAll('-', '.')

/** 'D-40' · '오늘' · '지남' */
const until = (day: string, today: string): string => {
  const left = daysBetween(today, day)
  return left === 0 ? '오늘' : left > 0 ? `D-${left.toLocaleString()}` : '지남'
}

/**
 * 가진 분양권 하나 — 분양가와 견준 지금 시세, 내가 낸 돈, 중도금 대출과 이자, 내는 일정.
 * 펼치면 아파트 시세의 단지 창처럼 위치·다니는 곳까지·분양 당시 정보·주변 시세
 */
export function PresaleCard({ item: i, open: opened, onEdit, onDeleted }: { item: PresaleItem; /** 처음부터 펼쳐 둘지 */ open: boolean; onEdit: () => void; onDeleted: () => void }) {
  const r = i.right
  const today = todayKst()
  const [open, setOpen] = useState(opened)
  const next = nextPayment(r.payments, today)
  const moved = r.moveInOn <= today
  return (
    <section aria-label={`분양권 ${r.name}`} className="space-y-3">
      <div className={`${cardBox} sm:p-6`}>
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-lg font-bold break-keep">{r.name}</h3>
          <Badge tone="accent">분양권</Badge>
          <Badge>{moved ? '입주 예정일 지남' : `입주 ${until(r.moveInOn, today)}`}</Badge>
        </div>
        <p className={`mt-1 break-keep ${mutedText}`}>{[r.address, areaText(r.areaM2), r.unit, `${dot(r.moveInOn).slice(0, 7)} 입주 예정`].filter(Boolean).join(' · ')}</p>

        <div className="mt-5 grid gap-6 md:grid-cols-[3fr_2fr]">
          <div className="min-w-0">
            <p className={mutedText}>지금 시세 · {presaleBasisNote(i)}</p>
            <p className="mt-1 text-3xl font-bold tabular-nums">{i.price == null ? '아직 몰라요' : `${i.basis === 'NEARBY' ? '약 ' : ''}${formatWon(i.price)}`}</p>
            {i.baseGain != null && (
              <p className="mt-1.5 text-base font-semibold">
                <Change won={i.baseGain} pct={i.baseGainPct} />
                <span className={`ml-2 font-normal ${mutedText}`}>분양가 대비</span>
              </p>
            )}
            {i.price == null && (
              <button type="button" className={`${smallButton} mt-2`} onClick={onEdit}>
                시세 직접 적기
              </button>
            )}
            <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
              <Fact name="분양가">{formatWon(r.basePrice)}</Fact>
              <Fact name="옵션비">{r.optionPrice > 0 ? formatWon(r.optionPrice) : '없음'}</Fact>
              {r.premium > 0 && <Fact name="사들일 때 준 웃돈">{formatWon(r.premium)}</Fact>}
              <Fact name="모두 더한 값">{formatWon(i.cost)}</Fact>
              {i.gain != null && i.cost !== r.basePrice && (
                <Fact name="더한 값 대비">
                  <Change won={i.gain} pct={i.gainPct} />
                </Fact>
              )}
              {i.equity != null && (
                <Fact
                  name="지금 내 몫"
                  tip={
                    <InfoTip label="지금 내 몫이란" place="bottom-full left-0 mb-1.5 max-w-48! sm:-left-20">
                      지금 시세에서 아직 안 낸 대금과 나간 대출, 쌓인 이자를 뺀 돈이에요. 세금과 중개보수는 넣지 않았어요.
                    </InfoTip>
                  }
                >
                  {signedWon(i.equity)}
                </Fact>
              )}
            </dl>
          </div>
          <div className="min-w-0 border-t border-neutral-100 pt-5 md:border-t-0 md:border-l md:pt-0 md:pl-6 dark:border-neutral-800">
            <p className={mutedText}>지금까지 내가 낸 돈</p>
            <p className="mt-1 mb-3 text-2xl font-bold tabular-nums">{formatWon(i.myMoney)}</p>
            <ul className="space-y-1.5 text-sm">
              <Line name="분양 대금 가운데 내 돈" value={formatWon(i.myPaid)} />
              {r.premium > 0 && <Line name="웃돈" value={formatWon(r.premium)} />}
              {r.interestMode === 'MONTHLY' && i.interestSoFar > 0 && <Line name="낸 이자 (어림)" value={formatWon(i.interestSoFar)} />}
            </ul>
            <ul className="mt-3 space-y-1.5 border-t border-neutral-100 pt-3 text-sm empty:hidden dark:border-neutral-800">
              {next && <Line name={<>다음에 낼 돈 · <span className="whitespace-nowrap">{`${dot(next.dueOn)} (${until(next.dueOn, today)})`}</span></>} value={formatWon(next.amount)} note={next.loan > 0 ? (next.loan === next.amount ? '모두 대출로' : `이 가운데 대출 ${formatWon(next.loan)}`) : undefined} />}
              {!moved && <Line name="입주 때 정리할 돈" value={formatWon(i.atMoveIn)} note={i.loanTotal > 0 ? `잔금 + 중도금 대출${r.interestMode !== 'DEFERRED' ? '' : i.rateKnown ? ' + 이자' : ' (이자 빼고)'}` : '잔금'} />}
            </ul>
          </div>
        </div>

        <PaidBar item={i} />
        {i.loanTotal > 0 && <LoanFacts item={i} onEdit={onEdit} />}
        <Payments item={i} today={today} />

        {moved && <p className="mt-4 rounded-lg bg-orange-500/10 px-3 py-2 text-sm break-keep">입주 예정일이 지났어요. 잔금을 치렀다면 이 분양권은 지우고 ‘부동산 더하기’로 옮겨 적어 주세요.</p>}
        {r.memo && <p className="mt-4 text-sm break-keep whitespace-pre-line text-neutral-500 dark:text-neutral-400" translate="no">{r.memo}</p>}

        <div className="mt-6 border-t border-neutral-100 pt-4 dark:border-neutral-800">
          <ManageButtons name={r.name} onEdit={onEdit} remove={() => deletePresale(r.id)} onDeleted={onDeleted}>
            <button type="button" className={smallButton} aria-expanded={open} onClick={() => setOpen(!open)}>
              {open ? '위치·단지 정보 접기' : '위치·단지 정보 보기'}
            </button>
          </ManageButtons>
        </div>
      </div>

      {open && (
        <div className="grid items-start gap-3 md:grid-cols-2">
          <LocationPanel name={r.name} address={r.address} lat={r.lat} lng={r.lng} approx={r.approxLocation} type="APT" />
          <div className="min-w-0 space-y-3">
            {r.noticeNo && <ComplexPresaleBox noticeNo={r.noticeNo} area={r.areaM2} className="bg-white dark:bg-neutral-800/40" />}
            {i.deals.length > 0 && <DealsBox item={i} />}
            {i.nearby.length > 0 && <NearbyBox item={i} />}
          </div>
        </div>
      )}
    </section>
  )
}

/** 설명(tip)이 있는 칸은 휴대폰에서 늘 왼쪽에 — 설명이 화면 밖으로 나가지 않게 */
function Fact({ name, tip, children }: { name: string; tip?: ReactNode; children: ReactNode }) {
  return (
    <div className={`min-w-0 ${tip ? 'max-sm:col-span-2' : ''}`}>
      <dt className={`flex items-center gap-1 ${mutedText}`}>
        {name}
        {tip}
      </dt>
      <dd className="mt-0.5 font-semibold break-keep tabular-nums">{children}</dd>
    </div>
  )
}

function Line({ name, value, note, mark }: { name: ReactNode; value: string; note?: string; mark?: string }) {
  return (
    <li className="flex items-baseline gap-2">
      {mark && <span className="size-2.5 shrink-0 self-center rounded-sm" style={{ background: mark }} aria-hidden />}
      <span className="min-w-0 break-keep text-neutral-500 dark:text-neutral-400">{name}</span>
      <span className="ml-auto shrink-0 text-right font-medium tabular-nums">
        {value}
        {note && <span className={`block font-normal ${mutedText}`}>{note}</span>}
      </span>
    </li>
  )
}

/** 분양가 + 옵션비 가운데 얼마를 무엇으로 냈는지 */
function PaidBar({ item: i }: { item: PresaleItem }) {
  const whole = i.paid + i.unpaid
  // 만원보다 적은 끝수는 '0만원'으로 보인다
  const left = i.unpaid >= 10_000
  if (whole <= 0) return null
  const parts = [
    { key: 'mine', name: '내 돈으로 냄', amount: i.myPaid, color: PARTS.net },
    { key: 'loan', name: '대출로 냄', amount: i.loanNow, color: PARTS.loan },
  ].filter((p) => p.amount > 0)
  return (
    <div className="mt-6 border-t border-neutral-100 pt-5 dark:border-neutral-800">
      <p className="text-sm font-semibold">
        분양 대금 {Math.round((i.paid / whole) * 100)}% 냈어요 <span className={`font-normal ${mutedText}`}>{formatWon(whole)} 가운데</span>
      </p>
      <div className="mt-2.5 flex h-2.5 gap-0.5 overflow-hidden rounded-full" aria-hidden>
        {parts.map((p) => (
          <span key={p.key} className="min-w-1" style={{ background: p.color, flexGrow: p.amount, flexBasis: 0 }} />
        ))}
        {left && <span className="min-w-1 bg-neutral-500/20" style={{ flexGrow: i.unpaid, flexBasis: 0 }} />}
      </div>
      <ul className="mt-2.5 grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-3">
        {parts.map((p) => (
          <Line key={p.key} name={p.name} value={formatWon(p.amount)} mark={p.color} />
        ))}
        {left && <Line name="앞으로 낼 돈" value={formatWon(i.unpaid)} mark="rgb(115 115 115 / 0.35)" />}
      </ul>
    </div>
  )
}

/** 중도금 대출 — 나간 돈, 지금까지의 이자, 금리가 그대로일 때 입주까지의 이자 */
function LoanFacts({ item: i, onEdit }: { item: PresaleItem; onEdit: () => void }) {
  const r = i.right
  const free = r.interestMode === 'FREE'
  return (
    <div className="mt-6 border-t border-neutral-100 pt-5 dark:border-neutral-800">
      <p className="flex flex-wrap items-center gap-x-2 text-sm font-semibold">
        중도금 대출
        <InfoTip label="이자를 어떻게 셈했나요" place="bottom-full -left-8 mb-1.5">
          {free
            ? '무이자 중도금은 사업주체가 이자를 내요.'
            : '회차마다 대출금 × 금리 × 날수 ÷ 365 로, 입주 예정일까지 셈했어요. 금리가 바뀌거나 입주가 늦어지면 달라지고, 은행의 실제 이자와 조금 다를 수 있어요.'}
        </InfoTip>
        <span className={`font-normal ${mutedText}`}>
          {INTEREST_LABEL[r.interestMode]}
          {!free && r.loanRate != null && ` · 연 ${r.loanRate}%`}
        </span>
      </p>
      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
        <Fact name="지금까지 나간 대출">
          {formatWon(i.loanNow)}
          {i.loanTotal > i.loanNow && <span className={`block font-normal ${mutedText}`}>모두 {formatWon(i.loanTotal)} 예정</span>}
        </Fact>
        {free ? (
          <Fact name="내가 낼 이자">없음</Fact>
        ) : i.rateKnown ? (
          <>
            <Fact name={r.interestMode === 'DEFERRED' ? '지금까지 쌓인 이자' : '지금까지 낸 이자'}>{formatWon(i.interestSoFar)}</Fact>
            <Fact name="입주까지 예상 이자">
              {formatWon(i.interestTotal)}
              <span className={`block font-normal ${mutedText}`}>금리가 그대로일 때</span>
            </Fact>
            <Fact name="지금 한 달 이자">
              {formatWon(i.monthlyInterest)}
              {r.interestMode === 'DEFERRED' && <span className={`block font-normal ${mutedText}`}>입주 때 한꺼번에</span>}
            </Fact>
          </>
        ) : (
          <div className="col-span-1 sm:col-span-3">
            <p className="text-sm break-keep text-neutral-500 dark:text-neutral-400">금리를 적으면 지금까지의 이자와 입주까지 예상 이자를 셈해 드려요.</p>
            <button type="button" className={`${smallButton} mt-2`} onClick={onEdit}>
              금리 적기
            </button>
          </div>
        )}
      </dl>
    </div>
  )
}

/** 내는 일정 — 낸 것은 접어 두고, 다음에 낼 것부터 */
function Payments({ item: i, today }: { item: PresaleItem; today: string }) {
  const rows = i.right.payments
  const names = paymentLabels(rows)
  const interest = i.right.interestMode !== 'FREE' && i.rateKnown && i.loanTotal > 0
  const next = rows.findIndex((p) => !p.paid)
  return (
    <details className="group mt-6 border-t border-neutral-100 pt-4 dark:border-neutral-800">
      <summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-semibold [&::-webkit-details-marker]:hidden">
        내는 일정
        <span className={`font-normal ${mutedText}`}>
          {rows.length}번 가운데 {rows.filter((p) => p.paid).length}번 냄
        </span>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="ml-auto text-neutral-400 transition-transform group-open:rotate-180">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </summary>
      <table className="mt-3 w-full text-right text-sm tabular-nums">
        <thead className={mutedText}>
          <tr className="border-b border-neutral-500/15">
            <th className="py-1.5 text-left font-normal whitespace-nowrap">회차 · 내는 날</th>
            <th className="font-normal">내는 돈</th>
            {interest && (
              <th className="font-normal">
                이자<span className="hidden sm:inline"> (지금까지 / 입주까지)</span>
              </th>
            )}
            <th className="w-14 font-normal sm:w-24">상태</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((p, k) => (
            <PaymentRow key={k} row={p} name={names[k]} interest={interest} state={p.paid ? '냄' : until(p.dueOn, today)} next={k === next} />
          ))}
        </tbody>
      </table>
      <p className={`mt-2 break-keep ${mutedText}`}>
        {interest && '이자는 위가 지금까지, 아래가 입주까지예요. '}내는 날이 지난 것은 낸 것으로 셈해요. 미뤄졌으면 ‘고치기’에서 날짜를 바꿔 주세요.
      </p>
    </details>
  )
}

function PaymentRow({ row: p, name, interest, state, next }: { row: PresalePayment; name: string; interest: boolean; state: string; next: boolean }) {
  return (
    <tr className={`border-b border-neutral-500/10 align-top ${next ? 'bg-orange-500/10' : ''}`}>
      <td className="py-2 text-left">
        <span className="font-medium whitespace-nowrap">{name}</span>
        <span className={`block ${mutedText}`}>{dot(p.dueOn)}</span>
      </td>
      <td className="py-2">
        <span className="font-medium whitespace-nowrap">{formatWon(p.amount)}</span>
        {p.loan > 0 && <span className={`block ${mutedText}`}>{p.loan === p.amount ? '대출' : `대출 ${formatWon(p.loan)}`}</span>}
      </td>
      {interest && (
        <td className="py-2">
          {p.loan > 0 ? (
            <>
              <span className="whitespace-nowrap">{p.interestSoFar > 0 ? formatWon(p.interestSoFar) : '-'}</span>
              <span className={`block whitespace-nowrap ${mutedText}`}>{formatWon(p.interestTotal)}</span>
            </>
          ) : (
            <span className="text-neutral-400">-</span>
          )}
        </td>
      )}
      <td className={`py-2 whitespace-nowrap ${p.paid ? 'text-neutral-400' : next ? 'font-semibold' : ''}`}>{state}</td>
    </tr>
  )
}

/** 이 단지의 분양권 전매 실거래 — 분양가와 견준 차이까지 */
function DealsBox({ item: i }: { item: PresaleItem }) {
  return (
    <section aria-label="이 단지 전매 실거래" className={cardBox}>
      <p className="flex items-center gap-1.5 text-sm font-semibold">
        이 단지 전매 실거래
        <InfoTip label="어떤 거래인가요" place="bottom-full -left-24 mb-1.5">
          국토교통부에 신고된 분양권·입주권 거래 가운데 내 전용면적과 같은 최근 6개월 거래예요. 신고된 금액 그대로라 옵션비가 함께 들어 있을 수 있어요.
        </InfoTip>
      </p>
      <table className="mt-2 w-full text-right text-sm tabular-nums">
        <thead className={mutedText}>
          <tr className="border-b border-neutral-500/15">
            <th className="py-1 text-left font-normal">계약일</th>
            <th className="font-normal">층</th>
            <th className="font-normal">거래 금액</th>
            <th className="font-normal">분양가 대비</th>
          </tr>
        </thead>
        <tbody>
          {i.deals.map((d, k) => (
            <tr key={k} className="border-b border-neutral-500/10">
              <td className="py-1.5 text-left">{dot(d.date)}</td>
              <td>{d.floor == null ? '-' : `${d.floor}층`}</td>
              <td className="font-medium whitespace-nowrap">{formatWon(d.price)}</td>
              <td className="whitespace-nowrap">
                <Change won={d.price - i.right.basePrice} pct={null} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}

/** 시세를 어림한 주변 새 아파트 — 누르면 그 단지의 시세로 */
function NearbyBox({ item: i }: { item: PresaleItem }) {
  return (
    <section aria-label="견준 주변 아파트" className={cardBox}>
      <p className="flex items-center gap-1.5 text-sm font-semibold">
        견준 주변 아파트
        <InfoTip label="시세를 어떻게 어림했나요" place="bottom-full -left-24 mb-1.5">
          가까운 새 아파트의 최근 실거래 ㎡당 가격 가운데 값에 내 전용면적을 곱했어요. 층·향·브랜드는 넣지 않아 실제 거래 가격과 다를 수 있어요.
        </InfoTip>
      </p>
      <ul className="mt-2 divide-y divide-neutral-100 dark:divide-neutral-800">
        {i.nearby.map((n) => (
          <li key={n.complexId}>
            <Link to={`/apt/${encodeURIComponent(n.complexId)}`} className="flex items-center gap-3 py-2 text-sm hover:text-orange-700">
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{n.name}</span>
                <span className={`block truncate ${mutedText}`}>{[n.umdNm, n.buildYear && `${n.buildYear}년`, !i.right.approxLocation && `${n.km}km`].filter(Boolean).join(' · ')}</span>
              </span>
              <span className="shrink-0 text-right tabular-nums">
                <span className="block font-semibold">{formatWon(n.price)}</span>
                <span className={`block ${mutedText}`}>
                  {Math.round(n.area)}㎡ · ㎡당 {formatWon(n.pricePerM2)}
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
