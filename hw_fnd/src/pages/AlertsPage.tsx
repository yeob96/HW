import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  ApiError,
  deleteSubscription,
  fetchCollectorStatus,
  fetchInbox,
  fetchOnbidRegions,
  fetchSubscriptions,
  markAllNotificationsRead,
  markNotificationRead,
  runCollector,
  saveSubscription,
  setSubscriptionEnabled,
  subscribeAlerts,
  type AlertNotification,
  type AlertSubscription,
  type CollectorStatus,
} from '../api/client'
import { BuyerNeeds } from '../components/platform/BuyerNeeds'
import { useCurrentUser } from '../store/authStore'
import { AUTH_REQUIRED_MESSAGE, useUiStore } from '../store/uiStore'
import { useUnreadStore } from '../store/unreadStore'
import { useLoad } from '../utils/useLoad'

/** 온비드 용도 중분류 — 실제 수집 데이터에서 확인한 값 */
const USAGE_OPTIONS = [
  { id: '10100', label: '토지' },
  { id: '10200', label: '주거용건물' },
  { id: '10300', label: '상가용및업무용건물' },
  { id: '10400', label: '산업용및기타특수용건물' },
  { id: '10500', label: '용도복합용건물' },
]

/** 재산유형 */
const PROPERTY_OPTIONS = [
  { id: '0007', label: '압류재산' },
  { id: '0005', label: '기타일반재산' },
  { id: '0002', label: '공유재산' },
  { id: '0010', label: '국유재산' },
  { id: '0008', label: '수탁재산' },
]

const EMPTY_FORM = {
  name: '',
  sdNm: '',
  sggNm: '',
  usgMclsIds: [] as string[],
  prptDivCds: [] as string[],
  minEok: '',
  maxEok: '',
  maxLowstRatio: '',
  minUsbdNft: '',
}

type Form = typeof EMPTY_FORM

/** 알림을 누르면 갈 곳 — 공매 물건은 물건 상세, 그 밖에는 매물·채팅·판매자 정보·부동산 관리 */
function placeOf(n: AlertNotification): { to: string; label: string } | null {
  switch (n.targetType) {
    case 'LISTING':
      return n.targetId ? { to: `/listings/${n.targetId}`, label: '매물 보기' } : null
    case 'INQUIRY':
      return n.targetId ? { to: `/inquiries/${n.targetId}`, label: '채팅 보기' } : null
    case 'BROKER':
      return { to: '/profile?tab=seller', label: '사무소 정보' }
    case 'SAFETY':
      return { to: '/profile?tab=safety', label: '자세히 보기' }
    case 'REPORT':
      return { to: '/admin/reports', label: '신고 처리' }
    case 'ASSET':
      return { to: '/asset', label: '부동산 관리' }
    default:
      return n.onbidCltrno != null ? { to: `/auction/${n.onbidCltrno}`, label: '물건 보기' } : null
  }
}

function eokToWon(value: string): number | null {
  const n = Number(value)
  return value.trim() === '' || Number.isNaN(n) ? null : Math.round(n * 100_000_000)
}

function wonToEok(won: number | null): string {
  return won === null ? '' : String(won / 100_000_000)
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={[
        'cursor-pointer rounded-full border px-3 py-1 text-xs font-medium transition-colors',
        active
          ? 'border-orange-500 bg-orange-50 text-orange-700'
          : 'border-slate-200 bg-white text-slate-500 hover:border-slate-300 hover:text-slate-700',
      ].join(' ')}
    >
      {children}
    </button>
  )
}

function Panel({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="rounded-lg border border-slate-200 bg-white p-5">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-slate-900">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  )
}

const REGION_BOX = 'mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-orange-400'

/** 지역 칸 — 수집한 물건의 지역 목록에서 고른다. 목록이 없으면 손으로 적는다 */
function RegionInput({ label, value, options, all, placeholder, listed, onChange }: { label: string; value: string; options: string[]; all: string; placeholder: string; listed: boolean; onChange: (v: string) => void }) {
  // 전에 손으로 적어 둔 값도 잃지 않게 보기에 넣는다
  const list = value && !options.includes(value) ? [value, ...options] : options
  return (
    <label className="block text-xs font-semibold text-slate-700">
      {label}
      {listed || list.length > 0 ? (
        <select value={value} onChange={(e) => onChange(e.target.value)} className={`${REGION_BOX} font-normal`}>
          <option value="">{all}</option>
          {list.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
      ) : (
        <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className={`${REGION_BOX} font-normal`} />
      )}
    </label>
  )
}

/** 마감 알림 배지 — 지금은 하루 한 건 "오늘 마감". 예전 기준 시간 알림(24·3시간)은 "D-1" · "3시간 전" */
function deadlineLabel(hours: number | null): string {
  if (hours == null) return '오늘 마감'
  return hours % 24 === 0 ? `마감 D-${hours / 24}` : `마감 ${hours}시간 전`
}

function describe(sub: AlertSubscription): string {
  const parts: string[] = []
  if (sub.sdNm || sub.sggNm) parts.push([sub.sdNm, sub.sggNm].filter(Boolean).join(' '))
  if (sub.usgMclsIds) {
    parts.push(
      sub.usgMclsIds
        .split(',')
        .map((id) => USAGE_OPTIONS.find((o) => o.id === id)?.label ?? id)
        .join('·'),
    )
  }
  if (sub.prptDivCds) {
    parts.push(
      sub.prptDivCds
        .split(',')
        .map((id) => PROPERTY_OPTIONS.find((o) => o.id === id)?.label ?? id)
        .join('·'),
    )
  }
  if (sub.minPrice !== null || sub.maxPrice !== null) {
    parts.push(`${wonToEok(sub.minPrice) || '0'}억~${wonToEok(sub.maxPrice) || '제한없음'}`)
  }
  if (sub.maxLowstRatio !== null) parts.push(`감정가의 ${sub.maxLowstRatio}% 이하`)
  if (sub.minUsbdNft !== null) parts.push(`유찰 ${sub.minUsbdNft}회 이상`)
  return parts.join(' · ') || '조건 없음'
}

export function AlertsPage() {
  const [params, setParams] = useSearchParams()
  const tab = params.get('tab') === 'rules' ? 'rules' : 'inbox'
  const user = useCurrentUser()
  const openAuthModal = useUiStore((s) => s.openAuthModal)
  // 알림 API 는 토큰으로 회원을 알아본다. 여기서는 로그인 여부와 재구독 시점만 본다
  const userId = user?.memberId ?? null

  const [subs, setSubs] = useState<AlertSubscription[]>([])
  const [inbox, setInbox] = useState<{ unreadCount: number; notifications: AlertNotification[] }>({
    unreadCount: 0,
    notifications: [],
  })
  const [status, setStatus] = useState<CollectorStatus | null>(null)
  const [form, setForm] = useState<Form>(EMPTY_FORM)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  // 저장이 거절된 까닭은 누른 단추 옆에 보인다 (화면 맨 위면 안 보인다)
  const [formError, setFormError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const unsubscribe = useRef<(() => void) | null>(null)
  const { data: regions = {} } = useLoad(userId ? 'onbid-regions' : null, fetchOnbidRegions)

  const reload = useCallback(async () => {
    if (!userId) return
    const [nextSubs, nextInbox] = await Promise.all([fetchSubscriptions(), fetchInbox()])
    setSubs(nextSubs)
    setInbox(nextInbox)
    // 머리줄의 숫자도 함께 준다
    void useUnreadStore.getState().refresh()
  }, [userId])

  useEffect(() => {
    if (!userId) return
    // reload 는 서버 응답을 기다린 뒤에 상태를 바꾼다 (바로 바꾸지 않는다) — 린트가 함수 안까지는 보지 못한다
    // eslint-disable-next-line react/set-state-in-effect
    reload().catch(() => setError('백엔드에 연결하지 못했습니다. 서버가 떠 있는지 확인해주세요.'))
    fetchCollectorStatus().then(setStatus).catch(() => undefined)

    unsubscribe.current?.()
    unsubscribe.current = subscribeAlerts(() => {
      void reload()
    })
    return () => {
      unsubscribe.current?.()
      unsubscribe.current = null
    }
  }, [userId, reload])

  if (!userId) {
    return (
      <div className="mx-auto max-w-xl px-6 py-20 text-center">
        <h1 className="text-lg font-semibold text-slate-900">알림</h1>
        <p className="mt-2 text-sm text-slate-500">로그인하면 채팅과 새 매물, 공매 물건 소식을 받아 볼 수 있어요.</p>
        <button
          onClick={() => openAuthModal(AUTH_REQUIRED_MESSAGE)}
          className="mt-4 cursor-pointer rounded-lg btn-accent px-4 py-2 text-sm font-medium"
        >
          로그인
        </button>
      </div>
    )
  }

  const toggleIn = (list: string[], value: string) =>
    list.includes(value) ? list.filter((v) => v !== value) : [...list, value]

  const submit = async () => {
    setFormError(null)
    setBusy(true)
    try {
      await saveSubscription({
        id: editingId ?? undefined,
        name: form.name,
        sdNm: form.sdNm || null,
        sggNm: form.sggNm || null,
        usgMclsIds: form.usgMclsIds.length ? form.usgMclsIds.join(',') : null,
        prptDivCds: form.prptDivCds.length ? form.prptDivCds.join(',') : null,
        minPrice: eokToWon(form.minEok),
        maxPrice: eokToWon(form.maxEok),
        maxLowstRatio: form.maxLowstRatio.trim() === '' ? null : Number(form.maxLowstRatio),
        minUsbdNft: form.minUsbdNft.trim() === '' ? null : Number(form.minUsbdNft),
      })
      setForm(EMPTY_FORM)
      setEditingId(null)
      await reload()
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : '관심조건을 저장하지 못했습니다.')
    } finally {
      setBusy(false)
    }
  }

  const edit = (sub: AlertSubscription) => {
    setEditingId(sub.id)
    setFormError(null)
    setForm({
      name: sub.name,
      sdNm: sub.sdNm ?? '',
      sggNm: sub.sggNm ?? '',
      usgMclsIds: sub.usgMclsIds ? sub.usgMclsIds.split(',') : [],
      prptDivCds: sub.prptDivCds ? sub.prptDivCds.split(',') : [],
      minEok: wonToEok(sub.minPrice),
      maxEok: wonToEok(sub.maxPrice),
      maxLowstRatio: sub.maxLowstRatio === null ? '' : String(sub.maxLowstRatio),
      minUsbdNft: sub.minUsbdNft === null ? '' : String(sub.minUsbdNft),
    })
  }

  const collect = async () => {
    setBusy(true)
    try {
      setStatus(await runCollector())
      await reload()
    } catch {
      setError('수집을 실행하지 못했습니다.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-6 sm:px-6">
      <h1 className="text-lg font-semibold text-slate-900">알림</h1>
      <p className="mt-1 text-sm text-slate-500">
        채팅과 찾는 조건에 맞는 새 매물, 계약 만기를 알려 드려요. 관심에 담은 공매 물건은 입찰이 마감되는 날 아침(8시 이후)에 한 번 모아 알려 드려요.
      </p>

      {error && <p className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>}

      <div role="tablist" aria-label="알림" className="mt-5 flex gap-4 border-b border-neutral-200 dark:border-neutral-800">
        {(['inbox', 'rules'] as const).map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={t === tab}
            onClick={() => setParams(t === 'inbox' ? {} : { tab: t }, { replace: true })}
            className={`-mb-px cursor-pointer border-b-2 px-1 py-2 text-sm font-semibold ${t === tab ? 'border-[#ea580c] text-orange-600 dark:text-orange-400' : 'border-transparent text-neutral-500 dark:text-neutral-400'}`}
          >
            {t === 'inbox' ? '알림함' : '알림 조건'}
          </button>
        ))}
      </div>

      <div className="mt-5 flex flex-col gap-4">
        {tab === 'inbox' && (
          <Panel
            title={`알림함${inbox.unreadCount > 0 ? ` · 읽지 않음 ${inbox.unreadCount}` : ''}`}
            action={
              inbox.unreadCount > 0 ? (
                <button
                  onClick={() => markAllNotificationsRead().then(reload)}
                  className="cursor-pointer text-xs font-medium text-slate-500 hover:text-slate-700"
                >
                  모두 읽음
                </button>
              ) : undefined
            }
          >
            {inbox.notifications.length === 0 ? (
              <p className="rounded-lg border border-dashed border-slate-200 px-4 py-8 text-center text-sm text-slate-400">
                아직 알림이 없어요. ‘알림 조건’에 찾는 집이나 공매 조건을 적어 두면 여기에 쌓여요.
              </p>
            ) : (
              <ul className="flex flex-col gap-2">
                {inbox.notifications.map((n) => {
                  const deadline = n.kind === 'DEADLINE'
                  return (
                    <li
                      key={n.id}
                      className={[
                        'rounded-lg border px-4 py-3',
                        n.readAt
                          ? 'border-slate-200 bg-white'
                          : deadline
                            ? 'border-orange-300 bg-orange-50/60 dark:border-orange-500/50 dark:bg-orange-500/10'
                            : 'border-orange-200 bg-orange-50/40',
                      ].join(' ')}
                    >
                      {/* 휴대폰에서는 단추를 아래로 — 옆에 두면 제목과 내용이 거의 다 잘린다 */}
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between sm:gap-3">
                        <div className="min-w-0">
                          {deadline && (
                            <span className="mb-1 inline-flex items-center gap-1 rounded-full bg-orange-500/10 px-2 py-0.5 text-[11px] font-semibold text-orange-600 dark:text-orange-400">
                              {deadlineLabel(n.deadlineHours)}
                            </span>
                          )}
                          <p className="text-sm font-medium break-keep break-words text-slate-900">{n.title}</p>
                          <p className="mt-0.5 line-clamp-3 text-xs break-keep break-words text-slate-500">{n.body}</p>
                          <p className="mt-1 text-xs text-slate-400">
                            {n.subscriptionName} · {new Date(n.createdAt).toLocaleString('ko-KR', { dateStyle: 'medium', timeStyle: 'short' })}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center justify-end gap-3 sm:flex-col sm:items-end sm:gap-1">
                          {deadline && (
                            <Link
                              to={`/auction/${n.onbidCltrno}`}
                              onClick={() => {
                                if (!n.readAt) void markNotificationRead(n.id).then(reload)
                              }}
                              className="rounded-lg bg-orange-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-orange-500 dark:bg-orange-500 dark:hover:bg-orange-400"
                            >
                              {n.title.includes(' 1건 ') ? '물건 보기' : '먼저 마감하는 물건'}
                            </Link>
                          )}
                          {!deadline && placeOf(n) && (
                            <Link
                              to={placeOf(n)!.to}
                              onClick={() => {
                                if (!n.readAt) void markNotificationRead(n.id).then(reload)
                              }}
                              className="rounded-lg bg-orange-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-orange-500 dark:bg-orange-500 dark:hover:bg-orange-400"
                            >
                              {placeOf(n)!.label}
                            </Link>
                          )}
                          {!deadline && n.cltrMngNo && (
                            <Link
                              to={`/analysis?target=${encodeURIComponent(n.cltrMngNo)}`}
                              className="rounded-lg btn-accent px-2.5 py-1 text-xs font-medium"
                            >
                              등기분석
                            </Link>
                          )}
                          {!n.readAt && (
                            <button
                              onClick={() => markNotificationRead(n.id).then(reload)}
                              className="cursor-pointer text-xs text-slate-400 hover:text-slate-600"
                            >
                              읽음
                            </button>
                          )}
                        </div>
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </Panel>
        )}
        {tab === 'rules' && (
          <>
            <section className="space-y-3">
              <h2 className="text-sm font-semibold">찾는 집</h2>
              <BuyerNeeds />
            </section>
        <Panel title={`공매 조건 ${subs.length}개`}>
          {subs.length === 0 ? (
            <p className="rounded-lg border border-dashed border-slate-200 px-4 py-8 text-center text-sm text-slate-400">
              적어 둔 공매 조건이 없어요. 아래에 적어 두면 새 공매 물건이 올라올 때 알려 드려요.
            </p>
          ) : (
            <ul className="flex flex-col gap-2">
              {subs.map((sub) => (
                <li key={sub.id} className="flex items-start justify-between gap-3 rounded-lg border border-slate-200 px-4 py-3">
                  <div className="min-w-0">
                    <p className="flex items-center gap-2 text-sm font-medium text-slate-900">
                      {sub.name}
                      {!sub.enabled && (
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-500">꺼짐</span>
                      )}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500">{describe(sub)}</p>
                  </div>
                  <div className="flex shrink-0 gap-2 text-xs">
                    <button
                      onClick={() => setSubscriptionEnabled(sub.id, !sub.enabled).then(reload)}
                      className="cursor-pointer text-slate-400 hover:text-slate-600"
                    >
                      {sub.enabled ? '끄기' : '켜기'}
                    </button>
                    <button onClick={() => edit(sub)} className="cursor-pointer text-slate-400 hover:text-slate-600">
                      수정
                    </button>
                    <button
                      onClick={() => deleteSubscription(sub.id).then(reload)}
                      className="cursor-pointer text-red-400 hover:text-red-600"
                    >
                      삭제
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title={editingId ? '공매 조건 고치기' : '공매 조건 더하기'}>
          <div className="flex flex-col gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700">이름</label>
              <input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="예: 강남 아파트 5억 이하"
                className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-orange-400"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <RegionInput label="시/도" value={form.sdNm} options={Object.keys(regions)} all="전국" placeholder="서울특별시" listed={Object.keys(regions).length > 0} onChange={(sdNm) => setForm({ ...form, sdNm, sggNm: '' })} />
              <RegionInput label="시/군/구" value={form.sggNm} options={regions[form.sdNm] ?? []} all="전체" placeholder="강남구" listed={Object.keys(regions).length > 0} onChange={(sggNm) => setForm({ ...form, sggNm })} />
            </div>

            <div>
              <p className="mb-1.5 text-xs font-semibold text-slate-700">용도</p>
              <div className="flex flex-wrap gap-1.5">
                {USAGE_OPTIONS.map((o) => (
                  <Chip
                    key={o.id}
                    active={form.usgMclsIds.includes(o.id)}
                    onClick={() => setForm({ ...form, usgMclsIds: toggleIn(form.usgMclsIds, o.id) })}
                  >
                    {o.label}
                  </Chip>
                ))}
              </div>
            </div>

            <div>
              <p className="mb-1.5 text-xs font-semibold text-slate-700">재산유형</p>
              <div className="flex flex-wrap gap-1.5">
                {PROPERTY_OPTIONS.map((o) => (
                  <Chip
                    key={o.id}
                    active={form.prptDivCds.includes(o.id)}
                    onClick={() => setForm({ ...form, prptDivCds: toggleIn(form.prptDivCds, o.id) })}
                  >
                    {o.label}
                  </Chip>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                { key: 'minEok' as const, label: '최저가 하한(억)', placeholder: '0' },
                { key: 'maxEok' as const, label: '최저가 상한(억)', placeholder: '5' },
                { key: 'maxLowstRatio' as const, label: '감정가 대비 %', placeholder: '70' },
                { key: 'minUsbdNft' as const, label: '유찰 N회 이상', placeholder: '1' },
              ].map((field) => (
                <div key={field.key}>
                  <label className="block text-xs font-semibold text-slate-700">{field.label}</label>
                  <input
                    value={form[field.key]}
                    onChange={(e) => setForm({ ...form, [field.key]: e.target.value })}
                    placeholder={field.placeholder}
                    inputMode="decimal"
                    className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-orange-400"
                  />
                </div>
              ))}
            </div>

            {formError && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm break-keep text-red-600">{formError}</p>}

            <div className="flex gap-2">
              <button
                onClick={submit}
                disabled={busy || !form.name.trim()}
                className="cursor-pointer rounded-lg btn-accent px-4 py-2 text-sm font-medium disabled:cursor-not-allowed"
              >
                {editingId ? '수정' : '등록'}
              </button>
              {editingId && (
                <button
                  onClick={() => {
                    setEditingId(null)
                    setFormError(null)
                    setForm(EMPTY_FORM)
                  }}
                  className="cursor-pointer rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-600 hover:border-slate-300"
                >
                  취소
                </button>
              )}
            </div>
          </div>
        </Panel>
        {/* 수집은 관리자만 돌릴 수 있다 (백엔드 CollectorRunGuard) */}
        {user?.admin && (
          <Panel
            title="수집 상태"
            action={
                <button
                  onClick={collect}
                  disabled={busy}
                  className="cursor-pointer rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:border-slate-300 disabled:text-slate-300"
                >
                  {busy ? '수집 중…' : '지금 수집'}
                </button>
            }
          >
            {status ? (
              <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
                {[
                  ['저장된 물건', status.totalItems.toLocaleString()],
                  ['마지막 수집', status.lastRunAt ? new Date(status.lastRunAt).toLocaleTimeString('ko-KR') : '없음'],
                  ['신규', status.lastRunCreated?.toLocaleString() ?? '—'],
                  ['발송 알림', status.lastRunNotifications?.toLocaleString() ?? '—'],
                ].map(([label, value]) => (
                  <div key={label} className="rounded-lg bg-slate-50 px-3 py-2">
                    <p className="text-xs text-slate-400">{label}</p>
                    <p className="mt-0.5 font-medium text-slate-800">{value}</p>
                  </div>
                ))}
                {status.lastRunBaseline && (
                  <p className="col-span-full text-xs text-slate-400">
                    첫 수집은 기준선으로만 저장하고 알림을 보내지 않습니다. 다음 수집부터 신규 물건에 알림이 갑니다.
                  </p>
                )}
                {status.lastRunError && (
                  <p className="col-span-full rounded-lg bg-red-50 px-3 py-2 text-xs text-red-600">
                    {status.lastRunError}
                  </p>
                )}
              </div>
            ) : (
              <p className="text-sm text-slate-400">수집 상태를 불러오지 못했습니다.</p>
            )}
          </Panel>
        )}
          </>
        )}
      </div>
    </div>
  )
}
