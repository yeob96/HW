import { SIDO_EN, addressEn, capitalized, placeWord, romanize } from './romanize.ts'

/**
 * 화면의 한국어 한 줄 → 영어. 사전의 문장 틀("{0}건 중 {1}건")과 견주고, 금액·넓이·날짜·주소는 규칙으로 옮긴다.
 *
 * 틀의 자리
 *   {0}  글자 (건수·금액·이름) — 영어 문장에서 차례를 바꿔도 된다
 *   <0>  그 자리에 화면 요소가 든다 — 차례를 바꿀 수 없다
 *   {0|home|homes}  {0} 이 1 이면 앞, 아니면 뒤 (숫자는 적지 않는다)
 *   {0:won}  만원으로 적힌 숫자를 원으로 · {0:month}  달 이름 · {0:low}  첫 글자를 작게
 */

const HANGUL = /[가-힣]/
/** 화면 요소가 든 자리 (dom.ts 가 넣는다) */
export const SLOT = '\uFFFC'

export interface Dictionary {
  /** 문장과 낱말 */
  phrases: Record<string, string>
  /** 이름 속 낱말 — 단지·공고·역·시설 이름을 풀 때만 */
  names: Record<string, string>
}

interface Template {
  match: RegExp
  order: number[]
  /** 화면 요소가 드는 자리 (<0>) */
  slots: Set<number>
  out: string
  /** 틀에서 글자로 정해진 만큼 — 많이 정해진 틀이 먼저 */
  fixed: number
  /** 한국어가 한 글자뿐인 틀("{0}동", "{0}건")은 자리에 숫자나 금액이 들 때만 */
  bare: boolean
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

function compile(key: string, out: string): Template | null {
  const order: number[] = []
  const slots = new Set<number>()
  let source = ''
  let fixed = 0
  let hangul = 0
  let last = 0
  for (const m of key.matchAll(/[{<](\d+)[}>]/g)) {
    const text = key.slice(last, m.index)
    source += `${escape(text)}(.*?)`
    fixed += text.trim().length
    hangul += text.match(/[가-힣]/g)?.length ?? 0
    order.push(Number(m[1]))
    if (m[0][0] === '<') slots.add(Number(m[1]))
    last = m.index + m[0].length
  }
  if (order.length === 0) return null
  const rest = key.slice(last)
  source += escape(rest)
  fixed += rest.trim().length
  hangul += rest.match(/[가-힣]/g)?.length ?? 0
  return { match: new RegExp(`^${source}$`), order, slots, out, fixed, bare: hangul <= 1 }
}

// ── 숫자 ──
const num = (s: string) => Number(s.replaceAll(',', ''))
const trim = (n: number, digits: number) => n.toLocaleString('en-US', { maximumFractionDigits: digits })

/** 만원 → "₩650,000" · "₩32.5M" · "₩1.23B" */
export function wonEn(manwon: number): string {
  const sign = manwon < 0 ? '-' : ''
  const abs = Math.abs(manwon)
  if (abs >= 100_000) return `${sign}₩${trim(abs / 100_000, 4)}B`
  if (abs >= 100) return `${sign}₩${trim(abs / 100, 2)}M`
  return `${sign}₩${trim(abs * 10_000, 0)}`
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const WEEKDAYS: Record<string, string> = { 월: 'Mon', 화: 'Tue', 수: 'Wed', 목: 'Thu', 금: 'Fri', 토: 'Sat', 일: 'Sun' }
const count = (n: string, one: string, many: string) => `${n} ${num(n) === 1 ? one : many}`
const sqft = (sqm: number) => trim(sqm * 10.7639, 0)

/** 숫자가 든 낱낱의 꼴 — 차례가 중요하다 (긴 꼴 먼저) */
const UNITS: readonly [RegExp, (m: RegExpExecArray) => string][] = [
  // 넓이 — 평 대신 제곱피트
  [/([\d,.]+)\s*~\s*([\d,.]+)\s*㎡ \([^)]*평\)/, (m) => `${m[1]}–${m[2]} m² (${sqft(num(m[1]))}–${sqft(num(m[2]))} sq ft)`],
  [/([\d,.]+)\s*㎡ \([^)]*평\)/, (m) => `${m[1]} m² (${sqft(num(m[1]))} sq ft)`],
  [/([\d,.]+)\s*~\s*([\d,.]+)\s*평/, (m) => `${sqft(num(m[1]) * 3.3058)}–${sqft(num(m[2]) * 3.3058)} sq ft`],
  [/([\d,.]+)\s*평/, (m) => `${sqft(num(m[1]) * 3.3058)} sq ft`],
  [/([\d,.]+)\s*㎡/, (m) => `${m[1]} m²`],
  // 돈
  [/(-?[\d,.]+)억\s*([\d,]+)천만(?:\s*원)?/, (m) => wonEn(num(m[1]) * 10_000 + num(m[2]) * 1000)],
  [/(-?[\d,.]+)억\s*([\d,]+)만?(?:\s*원)?(?![\d년월일층건개세])/, (m) => wonEn(num(m[1]) * 10_000 + num(m[2]))],
  [/([\d,.]+)\s*~\s*([\d,.]+)억(?:\s*원)?/, (m) => `${wonEn(num(m[1]) * 10_000)}–${wonEn(num(m[2]) * 10_000)}`],
  [/(-?[\d,.]+)억(?:\s*원)?/, (m) => wonEn(num(m[1]) * 10_000)],
  [/(-?[\d,.]+)천만(?:\s*원)?/, (m) => wonEn(num(m[1]) * 1000)],
  [/([\d,.]+)\s*~\s*([\d,.]+)만\s*원/, (m) => `${wonEn(num(m[1]))}–${wonEn(num(m[2]))}`],
  [/(-?[\d,.]+)만\s*원/, (m) => wonEn(num(m[1]))],
  [/(-?[\d,.]+)만(?![가-힣])/, (m) => wonEn(num(m[1]))],
  [/(-?[\d,]+)원/, (m) => `₩${m[1]}`],
  // 날짜와 시각
  [/(\d{4})년 ?(\d{1,2})월 ?(\d{1,2})일(?: ?\(([월화수목금토일])\)| ([월화수목금토일])요일)?/, (m) => `${m[4] || m[5] ? `${WEEKDAYS[m[4] ?? m[5]]}, ` : ''}${MONTHS[Number(m[2]) - 1]} ${Number(m[3])}, ${m[1]}`],
  [/(\d{1,2})월 ?(\d{1,2})일(?: ?\(([월화수목금토일])\)| ([월화수목금토일])요일)?/, (m) => `${m[3] || m[4] ? `${WEEKDAYS[m[3] ?? m[4]]}, ` : ''}${MONTHS[Number(m[1]) - 1]} ${Number(m[2])}`],
  [/(\d{4})년 ?(\d{1,2})월/, (m) => `${MONTHS[Number(m[2]) - 1]} ${m[1]}`],
  [/(\d{4})년/, (m) => m[1]],
  [/\(([월화수목금토일])\)/, (m) => `(${WEEKDAYS[m[1]]})`],
  [/오전 (\d{1,2}):(\d{2})(?::\d{2})?/, (m) => `${m[1]}:${m[2]} AM`],
  [/오후 (\d{1,2}):(\d{2})(?::\d{2})?/, (m) => `${m[1]}:${m[2]} PM`],
  [/오전 (\d{1,2})시/, (m) => `${m[1]} AM`],
  [/오후 (\d{1,2})시/, (m) => `${m[1]} PM`],
  // 동안
  [/(\d+)시간 (\d+)분/, (m) => `${m[1]} h ${m[2]} min`],
  [/([\d.]+)시간/, (m) => count(m[1], 'hour', 'hours')],
  [/(\d+)(~\d+)?분/, (m) => `${m[1]}${m[2] ?? ''} min`],
  [/(\d+)년 (\d+)개월/, (m) => `${count(m[1], 'year', 'years')} ${count(m[2], 'month', 'months')}`],
  [/(\d+)개월/, (m) => count(m[1], 'month', 'months')],
  [/(\d+)년/, (m) => count(m[1], 'year', 'years')],
  [/(\d+)주/, (m) => count(m[1], 'week', 'weeks')],
  [/(\d+)일/, (m) => count(m[1], 'day', 'days')],
  // 집
  [/([\d,]+)세대/, (m) => count(m[1], 'unit', 'units')],
  [/([\d,]+)개동/, (m) => count(m[1], 'building', 'buildings')],
  [/지하 ?(\d+)층/, (m) => `B${m[1]}`],
  [/(\d+)\/(\d+)층/, (m) => `floor ${m[1]} of ${m[2]}`],
  [/(\d+)층/, (m) => `${m[1]}F`],
  [/(\d+)단지/, (m) => `Complex ${m[1]}`],
  [/(\d+)차/, (m) => m[1]],
  [/(\d+)동/, (m) => `Bldg ${m[1]}`],
  [/(\d+)호선/, (m) => `Line ${m[1]}`],
  [/(\d+)호/, (m) => `Unit ${m[1]}`],
  // 세는 말
  [/([\d,]+)(?:건|개|곳|명|채|가지|장)/, (m) => m[1]],
  [/([\d,]+)번/, (m) => count(m[1], 'time', 'times')],
  [/([\d,.]+)점/, (m) => `${m[1]} pts`],
  [/([\d,.]+)배/, (m) => `${m[1]}×`],
  [/([\d,.]+)위/, (m) => `#${m[1]}`],
]

/** 글 끝이 말이면(…요, …다) 이름이 아니라 문장이다 */
const SENTENCE = /(요|다|까|죠|니다|세요|네요|군요)[.!?…"'”’)]*$|[.!?] [가-힣]|(니다|세요|어요|아요|해요)[:,] /
/** 이름으로 풀어 볼 만한 길이 */
const NAME_MAX = 70

export interface Translator {
  /** 옮긴 글. 옮기지 못하면(남의 글·새 문장) null */
  (text: string): string | null
}

/** names 가 null 이면 이름 풀이를 하지 않는다 — 사전에 빠진 말을 찾을 때 */
export function createTranslator({ phrases, names }: { phrases: Dictionary['phrases']; names: Dictionary['names'] | null }, onMiss?: (text: string) => void, onName?: (text: string, shown: string) => void): Translator {
  // 자주 나오는 두 글자로 찾아볼 틀을 추린다 — 틀 2천 개를 줄마다 견주지 않게
  const byPiece = new Map<string, Template[]>()
  const singles: Template[] = []
  for (const [key, out] of Object.entries(phrases)) {
    const t = compile(key, out)
    if (!t) continue
    const pieces = key.replace(/[{<]\d+[}>]/g, '\n').split('\n').sort((a, b) => b.length - a.length)
    const piece = /[가-힣]{2}/.exec(pieces.find((p) => /[가-힣]{2}/.test(p)) ?? '')?.[0]
    if (!piece) singles.push(t)
    else if (byPiece.has(piece)) byPiece.get(piece)!.push(t)
    else byPiece.set(piece, [t])
  }
  const nameWords = Object.keys(names ?? {}).sort((a, b) => b.length - a.length)

  const cache = new Map<string, string | null>()

  const fill = (t: Template, m: RegExpExecArray): string => {
    const raw: string[] = []
    t.order.forEach((id, i) => (raw[id] = m[i + 1]))
    const args = raw.map((a) => (a == null ? '' : HANGUL.test(a) ? (run(a) ?? a) : a))
    return t.out
      .replace(/\{(\d+)\|([^|}]*)\|([^}]*)\}/g, (_, i: string, one: string, many: string) => (num(raw[Number(i)] ?? '') === 1 ? one : many))
      .replace(/\{(\d+):low\}/g, (_, i: string) => (args[Number(i)] ?? '').replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase()))
      .replace(/\{(\d+):won\}/g, (_, i: string) => wonEn(num(raw[Number(i)] ?? '')))
      .replace(/\{(\d+):month\}/g, (_, i: string) => MONTHS[num(raw[Number(i)] ?? '') - 1] ?? '')
      .replace(/[{<](\d+)[}>]/g, (_, i: string) => args[Number(i)] ?? '')
      .replace(/ {2,}/g, ' ')
  }

  /** 글 전체가 숫자 꼴 하나 */
  const byWholeUnit = (s: string): string | null => {
    for (const [pattern, write] of UNITS) {
      const m = pattern.exec(s)
      if (m && m[0].length === s.length) return write(m)
    }
    return null
  }

  /** strict: 자리 하나가 다른 토막(가운뎃점·줄·문장)까지 삼키지 않게 */
  const byTemplate = (s: string, strict: boolean): string | null => {
    const seen = new Set<Template>()
    let best: { t: Template; m: RegExpExecArray } | null = null
    const consider = (list: readonly Template[]) => {
      for (const t of list) {
        if (seen.has(t)) continue
        seen.add(t)
        if (best && best.t.fixed >= t.fixed) continue
        const m = t.match.exec(s)
        if (!m) continue
        if (t.bare && m.slice(1).some((a) => HANGUL.test(a) && byWholeUnit(a) == null)) continue
        // 글자 자리에 요소와 글이 섞여 들면 그 틀이 아니다 (그림이 앞에 붙은 단추)
        if (t.order.some((id, i) => !t.slots.has(id) && m[i + 1].includes(SLOT) && m[i + 1].replaceAll(SLOT, '').trim())) continue
        if (strict && m.slice(1).some((a) => / · |\n|[.!?] /.test(a))) continue
        best = { t, m }
      }
    }
    for (let i = 0; i + 1 < s.length; i++) {
      const list = byPiece.get(s.slice(i, i + 2))
      if (list) consider(list)
    }
    if (!best) consider(singles)
    const hit = best as { t: Template; m: RegExpExecArray } | null
    return hit && fill(hit.t, hit.m)
  }

  /** 숫자가 든 꼴만 바꾸고 남은 말은 사전에서. 남은 말을 하나라도 모르면 null */
  const byUnits = (s: string): string | null => {
    // 사전에 없는 문장을 토막 내면 뜻 모를 말이 된다 — 한국어 그대로 두는 편이 낫다
    if (SENTENCE.test(s)) return null
    for (const [pattern, write] of UNITS) {
      const m = pattern.exec(s)
      if (!m) continue
      const side = (part: string): string | null => {
        const word = part.trim()
        if (!word || !HANGUL.test(word)) return part
        const got = run(word)
        return got == null ? null : part.replace(word, () => got)
      }
      const before = side(s.slice(0, m.index))
      const after = side(s.slice(m.index + m[0].length))
      if (before == null || after == null) return null
      const mid = write(m)
      return `${before}${/[\p{L}\d]$/u.test(before) ? ' ' : ''}${mid}${/^[\p{L}\d]/u.test(after) ? ' ' : ''}${after}`
    }
    return null
  }

  const bySplit = (s: string): string | null => {
    for (const sep of [' · ', '\n', ' | ', ' → ', ' › ', ' ~ ', ' / ', ', ', ' — ', ' - ', '·', '/', ':']) {
      if (!s.includes(sep)) continue
      const parts = s.split(sep).map((p) => (HANGUL.test(p) ? run(p.trim()) : p))
      if (parts.every((p) => p != null)) return parts.join(sep === '·' ? ' · ' : sep)
    }
    // "이름 (덧붙임)"
    const m = /^(.+?)\s*\(([^()]+)\)$/.exec(s)
    if (m) {
      const [head, inner] = [HANGUL.test(m[1]) ? run(m[1]) : m[1], HANGUL.test(m[2]) ? run(m[2]) : m[2]]
      if (head != null && inner != null) return `${head} (${inner})`
    }
    return null
  }

  /** 두 문장이 이어진 것 — "…요. …요." */
  const bySentence = (s: string): string | null => {
    const parts = s.split(/(?<=[.!?]) (?=\S)/)
    if (parts.length < 2) return null
    const out = parts.map((p) => (HANGUL.test(p) ? run(p) : p))
    return out.every((p) => p != null) ? out.join(' ') : null
  }

  /** 이름 — 아는 낱말은 뜻으로, 모르는 것은 소리 나는 대로 */
  const byName = (s: string): string | null => {
    if (!names || s.length > NAME_MAX || SENTENCE.test(s)) return null
    const words = s.split(/(\s+|[^가-힣A-Za-z\d]+)/).filter(Boolean)
    // 이름이 아니라 글이면(모르는 낱말이 넷 이상이거나 아주 길면) 소리만 적어 봐야 읽을 수 없다
    const strange = words.filter((w) => HANGUL.test(w) && names[w] == null && phrases[w] == null && placeWord(w) == null && !nameWords.some((n) => n.length > 1 && w.includes(n)))
    if (strange.length > 3 || (strange.length > 1 && / (및|또는|등) /.test(s)) || strange.some((w) => w.length > 12)) return null
    return words
      .map((w) => {
        if (!HANGUL.test(w)) return w
        const whole = names[w] ?? phrases[w] ?? placeWord(w)
        if (whole != null) return whole
        const pieces: string[] = []
        let unknown = ''
        const flush = () => {
          if (!unknown) return
          pieces.push(unknown.replace(/[가-힣]+/g, (h) => capitalized(romanize(h))))
          unknown = ''
        }
        for (let i = 0; i < w.length; ) {
          // 한 글자 낱말(역)은 끝에서만 — '역삼'의 역은 역이 아니다
          const hit = nameWords.find((n) => w.startsWith(n, i) && (n.length > 1 || (i > 0 && i + 1 === w.length)))
          if (hit) {
            flush()
            pieces.push(names[hit])
            i += hit.length
          } else unknown += w[i++]
        }
        flush()
        return pieces.filter(Boolean).join(' ')
      })
      .join('')
      .replace(/ {2,}/g, ' ')
      .trim()
  }

  const named = (s: string) => {
    const out = byName(s)
    if (out != null) onName?.(s, out)
    return out
  }

  function run(text: string): string | null {
    const s = text.replace(/\s+/g, ' ').trim()
    if (!HANGUL.test(s)) return s
    // 끝의 화살표·가위표는 떼고 옮겨 다시 붙인다 ("네이버 뉴스에서 보기 ↗")
    const mark = phrases[s] == null ? /^(.+?) ?([↗→←✕×›]+)$/.exec(s) : null
    if (mark) {
      const core = run(mark[1])
      return core == null ? null : `${core} ${mark[2]}`
    }
    const known = cache.get(s)
    if (known !== undefined) return known
    // 스스로를 다시 부르는 틀에서 맴돌지 않게
    cache.set(s, null)
    // 요소가 끼인 글은 사전의 문장일 때만 통째로 — 아니면 dom.ts 가 토막마다 다시 묻는다
    if (s.includes(SLOT)) {
      const joined = byTemplate(s, true) ?? byTemplate(s, false)
      cache.set(s, joined)
      return joined
    }
    let out = phrases[s] ?? SIDO_EN[s] ?? byWholeUnit(s) ?? addressEn(s) ?? byTemplate(s, true) ?? placeWord(s) ?? bySentence(s) ?? bySplit(s) ?? byUnits(s) ?? byTemplate(s, false) ?? named(s)
    if (out != null) out = out.replace(/([A-Za-z\d²])\((?!s\))/g, '$1 (')
    cache.set(s, out)
    if (cache.size > 20_000) cache.clear()
    return out
  }

  return (text) => {
    const out = run(text)
    if (out == null) onMiss?.(text)
    return out
  }
}
