// 다크 모드 색상표를 만든다 → src/dark-palette.css
//
// 화면마다 dark: 변형을 하나하나 달지 않고, <html class="dark"> 일 때 Tailwind 색 변수를 바꿔 끼운다.
//  - 회색 계열(slate·gray·zinc·stone)은 무채색으로 뒤집는다: 50(밝은 배경) ↔ 어두운 면, 900(진한 글자) ↔ 밝은 글자
//  - 색상(emerald·amber·red …)은 옅은 배경(50–300)을 어두운 색조로, 진한 글자(700–950)를 밝은 쪽으로
//  - 그러면 "진한 배경 + 흰 글자" 버튼(bg-slate-900, bg-emerald-700 …)이 밝아져 글자가 안 보이므로
//    그 배경 클래스만 따로 어두운 값으로 되돌린다
//  - neutral 은 건드리지 않는다 — dark: 변형을 직접 단 화면(공매 목록)이 쓴다
//
// 실행: node scripts/build-dark-palette.mjs  (Tailwind 를 올리면 다시 돌린다)
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const theme = readFileSync(resolve(root, 'node_modules/tailwindcss/theme.css'), 'utf8')

const palette = {}
for (const m of theme.matchAll(/--color-([a-z]+)-(\d+):\s*([^;]+);/g)) {
  ;(palette[m[1]] ??= {})[m[2]] = m[3].trim()
}

const SHADES = ['50', '100', '200', '300', '400', '500', '600', '700', '800', '900', '950']
const GRAYS = ['slate', 'gray', 'zinc', 'stone']
const SKIP = new Set(['neutral', ...GRAYS])
const HUES = Object.keys(palette).filter((h) => !SKIP.has(h) && SHADES.every((s) => palette[h][s]))

/** 다크 화면의 바탕 (index.css 의 html.dark body 와 같다) */
const BASE = '#171717'

/** 회색 → 무채색 뒤집기 (글자·테두리·옅은 배경용) */
const GRAY_FLIP = {
  50: '#1f1f1f',
  100: '#262626',
  200: '#333333',
  300: '#474747',
  400: '#8a8a8a',
  500: '#a3a3a3',
  600: '#bdbdbd',
  700: '#d4d4d4',
  800: '#e5e5e5',
  900: '#f5f5f5',
  950: '#fafafa',
}

/** 진한 회색 배경(흰 글자 버튼 등)은 어둡게 남긴다 — 바탕보다 조금 밝게 */
const GRAY_DARK_BG = { 600: '#5c5c5c', 700: '#525252', 800: '#474747', 900: '#3a3a3a', 950: '#2e2e2e' }

const vars = []
for (const g of GRAYS) {
  if (!palette[g]) continue
  for (const s of SHADES) vars.push(`  --color-${g}-${s}: ${GRAY_FLIP[s]};`)
}
const TINT = { 50: 12, 100: 18, 200: 30, 300: 45 }
const LIGHTEN = { 700: '300', 800: '200', 900: '100', 950: '50' }
for (const h of HUES) {
  for (const [s, pct] of Object.entries(TINT)) {
    vars.push(`  --color-${h}-${s}: color-mix(in oklab, ${palette[h]['500']} ${pct}%, ${BASE});`)
  }
  for (const [s, from] of Object.entries(LIGHTEN)) vars.push(`  --color-${h}-${s}: ${palette[h][from]};`)
}

const esc = (cls) => cls.replace(/[:/.]/g, (c) => '\\' + c)
/** 배경 클래스와 그 hover·group-hover 변형. dark: 변형을 직접 단 요소는 건드리지 않는다 */
function bgRule(cls, value) {
  const guard = ':not([class*="dark:bg"]):not([class*="dark:hover:bg"])'
  const sel = [
    `html.dark .${esc(cls)}${guard}`,
    `html.dark .${esc('hover:' + cls)}${guard}:hover`,
    `html.dark .group:hover .${esc('group-hover:' + cls)}${guard}`,
  ]
  return `${sel.join(',\n')} {\n  background-color: ${value};\n}`
}

const rules = []
// 흰 배경(카드·입력칸) → 바탕보다 살짝 밝은 면
rules.push(bgRule('bg-white', '#1c1c1c'))
for (const a of [10, 20, 30, 40, 50, 60, 70, 80, 90, 95]) {
  rules.push(bgRule(`bg-white/${a}`, `rgb(28 28 28 / ${a}%)`))
}
// 진한 회색 배경
for (const g of GRAYS) {
  for (const [s, v] of Object.entries(GRAY_DARK_BG)) rules.push(bgRule(`bg-${g}-${s}`, v))
  // 덮개(backdrop·사진 위 그늘)는 검정 반투명으로
  for (const a of [0, 5, 10, 20, 30, 40, 50, 60, 70, 80, 90]) {
    rules.push(bgRule(`bg-${g}-900/${a}`, a === 0 ? 'transparent' : `rgb(0 0 0 / ${a}%)`))
  }
}
// 진한 색 배경(버튼) — 원래 값으로
for (const h of HUES) {
  for (const s of ['700', '800', '900', '950']) rules.push(bgRule(`bg-${h}-${s}`, palette[h][s]))
}

const css = `/* 자동 생성 — scripts/build-dark-palette.mjs. 직접 고치지 말 것 */
html.dark {
${vars.join('\n')}
}

${rules.join('\n\n')}
`
writeFileSync(resolve(root, 'src/dark-palette.css'), css)
console.log(`src/dark-palette.css — 변수 ${vars.length}개, 규칙 ${rules.length}개 (색상 ${HUES.length}종)`)
