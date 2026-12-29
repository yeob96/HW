// 화면에 나오는 한국어를 코드에서 모두 뽑는다 — 영어 사전(src/i18n/en.ts)을 만들고 빠진 것을 찾는 데 쓴다.
//   node scripts/i18n-keys.mjs            빠진 말 (파일별)
//   node scripts/i18n-keys.mjs --all      전부 (JSON)
import fs from 'node:fs'
import path from 'node:path'
import ts from 'typescript'

const HANGUL = /[가-힣]/
/** 영어로 옮기지 않는 곳 — 약관(한국어가 원본), 관리자 화면, 개발용 화면, 사전 자신 */
const SKIP = /^src[\\/](legal|i18n)[\\/]|[\\/]admin[\\/]|(VisitStats|BrokerReview|ReportReview|Test|Health)Page\.tsx$|visitPages\.ts$|adminPages\.ts$/

const files = []
const walk = (dir) => {
  for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, f.name)
    if (f.isDirectory()) walk(p)
    else if (/\.tsx?$/.test(f.name) && !SKIP.test(p)) files.push(p)
  }
}

/** JSX 글의 줄바꿈 규칙 — 줄 끝·앞의 빈칸은 버리고 줄 사이는 한 칸 */
const jsxText = (raw) => {
  const lines = raw.split(/\r?\n/)
  return lines
    .map((l, i) => (i > 0 ? l.trimStart() : l))
    .map((l, i) => (i < lines.length - 1 ? l.trimEnd() : l))
    .filter((l, i) => l !== '' || (lines.length === 1 && i === 0))
    .join(' ')
}

export function keysOf(file) {
  const source = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
  const keys = []
  const add = (text, node) => {
    const key = text.replace(/\s+/g, ' ').trim()
    if (HANGUL.test(key)) keys.push({ key, line: source.getLineAndCharacterOfPosition(node.getStart()).line + 1 })
  }
  const hasJsx = (x) => ts.isJsxElement(x) || ts.isJsxSelfClosingElement(x) || ts.isJsxFragment(x) || ts.forEachChild(x, hasJsx) === true
  const template = (x) => x.head.text + x.templateSpans.map((s, i) => `{${i}}${s.literal.text}`).join('')
  const visit = (x) => {
    if (ts.isJsxElement(x) || ts.isJsxFragment(x)) {
      let n = 0
      const joined = x.children
        .map((c) => {
          if (ts.isJsxText(c)) return jsxText(c.text)
          if (ts.isJsxExpression(c)) {
            if (!c.expression) return ''
            if (ts.isStringLiteralLike(c.expression)) return c.expression.text
            // 요소가 들어갈 자리는 <0> — 영어로 옮길 때도 요소의 차례는 그대로여야 한다
            return hasJsx(c.expression) ? `<${n++}>` : `{${n++}}`
          }
          return `<${n++}>`
        })
        .join('')
      if (HANGUL.test(joined)) add(joined, x)
    } else if (ts.isStringLiteralLike(x) && HANGUL.test(x.text)) {
      const p = x.parent
      const compared = ts.isBinaryExpression(p) && /^(={2,3}|!==?)$/.test(p.operatorToken.getText())
      const inJsx = ts.isJsxExpression(p) && (ts.isJsxElement(p.parent) || ts.isJsxFragment(p.parent))
      if (!compared && !inJsx && !ts.isLiteralTypeNode(p) && !ts.isCaseClause(p)) add(x.text, x)
    } else if (ts.isTemplateExpression(x)) add(template(x), x)
    ts.forEachChild(x, visit)
  }
  visit(source)
  return keys
}

/** 옮기지 않는 말 — 셈에 쓰는 조각, 다른 사이트의 로고 글자, 언어 이름, 손님에게 보내는 한국어 인사 */
const KEEP = /\|#|^#version|^\^\(|^\(\?:|^(호|당|직|다|만|억|역|충청[남북]|전라[남북]|경상[남북]|한국어|한국어로 보기)$|^안녕하세요, 관심 가져 주신/

export function allKeys() {
  files.length = 0
  walk('src')
  const seen = new Map()
  for (const f of files) for (const k of keysOf(f)) if (!KEEP.test(k.key) && !seen.has(k.key)) seen.set(k.key, `${f.replaceAll('\\', '/')}:${k.line}`)
  return seen
}

/** 사전에도 없고 규칙(금액·날짜·주소)으로도 옮기지 못하는 것 */
export async function missingKeys(keys = allKeys()) {
  const { EN } = await import('../src/i18n/en.ts')
  const { createTranslator } = await import('../src/i18n/translate.ts')
  const translate = createTranslator({ phrases: EN, names: null })
  return [...keys].filter(([k]) => {
    if (k in EN) return false
    const out = translate(k.replace(/<\d+>/g, '\uFFFC').replace(/\{\d+\}/g, '12'))
    return out == null || HANGUL.test(out)
  })
}

if (process.argv[1]?.endsWith('i18n-keys.mjs')) {
  const keys = allKeys()
  if (process.argv.includes('--all')) console.log(JSON.stringify([...keys], null, 0))
  else {
    const missing = await missingKeys(keys)
    for (const [k, at] of missing) console.log(`${at}\t${k}`)
    console.log(`전체 ${keys.size}개, 빠진 것 ${missing.length}개`)
  }
}
