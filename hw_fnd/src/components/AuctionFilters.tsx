import type { OnbidOrg } from '../api/client'
import type { Filters } from '../utils/auctionFilters'
import { LevelHint } from './CautionBadges'
import { Chip, LabeledRange, LabeledSelect } from './ListTemplate'
import { StepRangePicker } from './StepRangePicker'

/** 상세검색 — 용도 소분류 (입찰 중인 물건이 많은 것 위주) */
const USAGES = [
  '아파트',
  '다세대주택',
  '연립주택',
  '단독주택',
  '다가구주택',
  '도시형생활주택',
  '오피스텔',
  '근린생활시설',
  '업무시설',
  '판매시설',
  '숙박시설',
  '공장시설',
  '창고시설',
  '대지',
  '전',
  '답',
  '임야',
  '잡종지',
]

/** 공매·경매 상세검색 — 지도 화면과 카드·목록 화면이 같이 쓴다 (칸을 두르는 것은 부르는 쪽) */
export function DetailFilters({
  filters,
  update,
  orgs,
  court,
}: {
  filters: Filters
  update: (patch: Partial<Filters>) => void
  orgs: OnbidOrg[]
  /** 법원 경매 — 처분기관 대신 법원 (목록은 데이터를 이으면) */
  court?: boolean
}) {
  const toggleUsage = (u: string) =>
    update({ usages: filters.usages.includes(u) ? filters.usages.filter((x) => x !== u) : [...filters.usages, u] })
  return (
    <div>
      <p className="mb-2 text-xs font-semibold text-neutral-500 dark:text-neutral-400">용도</p>
      <div className="flex flex-wrap gap-1.5">
        <Chip active={filters.usages.length === 0} onClick={() => update({ usages: [] })}>
          전체
        </Chip>
        {USAGES.map((u) => (
          <Chip key={u} active={filters.usages.includes(u)} onClick={() => toggleUsage(u)}>
            {u}
          </Chip>
        ))}
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2 @lg:grid-cols-3 @3xl:grid-cols-5">
        <div className="col-span-2 sm:col-span-3 lg:col-span-2">
          <LabeledSelect label={court ? '법원' : '처분기관'} value={filters.orgNm} onChange={(v) => update({ orgNm: v })}>
            <option value="">{court ? '전체' : '전체 (법원 경매의 법원에 해당)'}</option>
            {orgs.map((o) => (
              <option key={o.orgNm} value={o.orgNm}>
                {o.orgNm} ({o.count.toLocaleString()})
              </option>
            ))}
          </LabeledSelect>
        </div>
        <LabeledSelect label="감정가 대비" value={filters.maxRatio} onChange={(v) => update({ maxRatio: v })}>
          <option value="">전체</option>
          <option value="90">90% 이하</option>
          <option value="70">70% 이하</option>
          <option value="50">50% 이하</option>
          <option value="30">30% 이하</option>
        </LabeledSelect>
        <LabeledRange label="건물 연식">
          <AgeRangePicker min={filters.minAge} max={filters.maxAge} onChange={(minAge, maxAge) => update({ minAge, maxAge })} />
        </LabeledRange>
        <LabeledRange label="유찰">
          <UsbdRangePicker min={filters.minUsbd} max={filters.maxUsbd} onChange={(minUsbd, maxUsbd) => update({ minUsbd, maxUsbd })} />
        </LabeledRange>
        <LabeledSelect label="입찰 마감" value={filters.endWithin} onChange={(v) => update({ endWithin: v })}>
          <option value="">전체</option>
          <option value="0">오늘</option>
          <option value="3">3일 이내</option>
          <option value="7">7일 이내</option>
          <option value="14">14일 이내</option>
          <option value="30">30일 이내</option>
        </LabeledSelect>
        <LabeledSelect label="재산 종류" value={filters.prptDivCd} onChange={(v) => update({ prptDivCd: v })}>
          <option value="">전체</option>
          <option value="0007">압류재산</option>
          <option value="0010">국유재산</option>
          <option value="0002">공유재산</option>
          <option value="0005">기타일반재산 (신탁 등)</option>
        </LabeledSelect>
        <LabeledSelect label="처분 방식" value={filters.dspsMthodCd} onChange={(v) => update({ dspsMthodCd: v })}>
          <option value="">전체</option>
          <option value="0001">매각</option>
          <option value="0002">임대</option>
        </LabeledSelect>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
        <LabeledSelect label="진행 상태" value={filters.pbctStatCd} onChange={(v) => update({ pbctStatCd: v })} inline>
          <option value="">전체</option>
          <option value="0002">입찰진행중</option>
          <option value="0001">입찰준비중</option>
        </LabeledSelect>
        <label className="flex cursor-pointer items-center gap-1.5 text-neutral-600 dark:text-neutral-300">
          <input
            type="checkbox"
            checked={filters.onlyOpen}
            onChange={(e) => update({ onlyOpen: e.target.checked })}
            className="check"
          />
          입찰 가능한 것만
        </label>
        {/* 경고·주의를 따로 뺀다 — 회색 ? 에 마우스를 올리면 어떤 물건이 해당하는지 보여 준다 */}
        <span className="flex items-center gap-1.5">
          <label className="flex cursor-pointer items-center gap-1.5 text-neutral-600 dark:text-neutral-300">
            <input
              type="checkbox"
              checked={filters.excludeWarning}
              onChange={(e) => update({ excludeWarning: e.target.checked })}
              className="check"
            />
            경고 물건 제외
          </label>
          <LevelHint level="WARNING" />
        </span>
        <span className="flex items-center gap-1.5">
          <label className="flex cursor-pointer items-center gap-1.5 text-neutral-600 dark:text-neutral-300">
            <input
              type="checkbox"
              checked={filters.excludeCaution}
              onChange={(e) => update({ excludeCaution: e.target.checked })}
              className="check"
            />
            주의 물건 제외
          </label>
          <LevelHint level="CAUTION" />
        </span>
      </div>
    </div>
  )
}

/** 건물 연식 슬라이더 끝 칸 — "30년 넘어도 (제한 없음)" */
const AGE_LAST = 30
/** 유찰 슬라이더 끝 칸 — "10회 이상 (제한 없음)" */
const USBD_LAST = 10

/** 문자열 조건 → 슬라이더 칸 (빈 값은 empty 칸) */
const stepOf = (v: string, empty: number, last: number) => (v === '' ? empty : Math.min(last, Math.max(0, Number(v))))

/** 건물 연식 (년) — 0 ~ 30년+. 사용승인일을 모르는 건물(토지 등)은 조건을 걸면 빠진다 */
function AgeRangePicker({ min, max, onChange }: { min: string; max: string; onChange: (min: string, max: string) => void }) {
  const label = (lo: number, hi: number) => {
    if (lo === 0 && hi >= AGE_LAST) return '전체'
    if (lo === 0) return `${hi}년 이내`
    if (hi >= AGE_LAST) return `${lo}년 이상`
    return lo === hi ? `${lo}년` : `${lo}~${hi}년`
  }
  return (
    <StepRangePicker
      title="건물 연식"
      className="h-9"
      lo={stepOf(min, 0, AGE_LAST)}
      hi={stepOf(max, AGE_LAST, AGE_LAST)}
      last={AGE_LAST}
      ticks={[0, 5, 10, 15, 20, 25, 30]}
      formatTick={(i) => (i >= AGE_LAST ? '30년+' : `${i}년`)}
      rangeLabel={label}
      minText={(lo) => (lo > 0 ? `최소 ${lo}년` : '최소 없음 (신축부터)')}
      maxText={(hi) => (hi < AGE_LAST ? `최대 ${hi}년` : '최대 없음 (30년 넘어도)')}
      labelMin="최소 연식"
      labelMax="최대 연식"
      onApply={(lo, hi) => onChange(lo > 0 ? String(lo) : '', hi < AGE_LAST ? String(hi) : '')}
    />
  )
}

/** 유찰 횟수 — 0(신건) ~ 10회+ */
function UsbdRangePicker({ min, max, onChange }: { min: string; max: string; onChange: (min: string, max: string) => void }) {
  const label = (lo: number, hi: number) => {
    if (lo === 0 && hi >= USBD_LAST) return '전체'
    if (hi === 0) return '신건 (유찰 없음)'
    if (lo === 0) return `${hi}회 이하`
    if (hi >= USBD_LAST) return `${lo}회 이상`
    return lo === hi ? `${lo}회` : `${lo}~${hi}회`
  }
  return (
    <StepRangePicker
      title="유찰 횟수"
      className="h-9"
      lo={stepOf(min, 0, USBD_LAST)}
      hi={stepOf(max, USBD_LAST, USBD_LAST)}
      last={USBD_LAST}
      ticks={[0, 2, 4, 6, 8, 10]}
      formatTick={(i) => (i === 0 ? '신건' : i >= USBD_LAST ? '10회+' : `${i}회`)}
      rangeLabel={label}
      minText={(lo) => (lo > 0 ? `최소 ${lo}회` : '최소 없음 (신건부터)')}
      maxText={(hi) => (hi < USBD_LAST ? `최대 ${hi}회` : '최대 없음 (10회 넘어도)')}
      labelMin="최소 유찰 횟수"
      labelMax="최대 유찰 횟수"
      onApply={(lo, hi) => onChange(lo > 0 ? String(lo) : '', hi < USBD_LAST ? String(hi) : '')}
    />
  )
}
