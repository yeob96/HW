import assert from 'node:assert/strict'
import { globSync, readFileSync } from 'node:fs'
import { test } from 'node:test'

/** 어두운 화면에서는 색의 밝은 단계(50~300)가 바탕색으로 어둡게 바뀐다 (dark-palette.css). 글자에 쓰면 묻힌다 */
test('어두운 화면의 색 글자는 400 부터 쓴다', () => {
  const found = globSync('src/**/*.{ts,tsx}').flatMap((file) =>
    [...readFileSync(file, 'utf8').matchAll(/dark:(?:[a-z-]+:)*text-(?!neutral)[a-z]+-(?:50|100|200|300)\b/g)].map((m) => `${file}: ${m[0]}`),
  )
  assert.deepEqual(found, [])
})
