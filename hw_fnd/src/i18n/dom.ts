import { SLOT, type Translator } from './translate.ts'

/**
 * 영어 모드 — 화면에 그려진 한국어를 그 자리에서 영어로 바꾼다.
 *
 * 앱의 값과 견주는 말(지역 이름, 거래 종류)은 모두 한국어 그대로 두고 화면의 글자만 바꾼다 — 그래서 한국어 모드는 이 파일을 아예 부르지 않고,
 * 영어 모드에서도 서버로 가는 값이 달라지지 않는다. 바꾼 글자는 화면이 그려지기 전에(MutationObserver) 들어가 한국어가 비치지 않는다.
 * 사람이 쓴 글(채팅·설명·이야기·뉴스 제목)은 translate="no" 로 표시해 두면 건드리지 않는다.
 * 약관 본문은 data-raw — 사전으로는 옮기지 않되 브라우저의 번역은 막지 않는다.
 */

const HANGUL = /[가-힣]/
const ATTRS = ['aria-label', 'title', 'placeholder', 'alt'] as const
const SKIP = 'script, style, textarea, [translate="no"], [data-raw], [contenteditable="true"]'

interface Written {
  /** 화면이 쓴 한국어 */
  source: string
  /** 우리가 바꿔 쓴 것 — 지금 글자가 이것과 다르면 화면이 새로 쓴 것이다 */
  shown: string
}

export function translateDom(root: Element, translate: Translator): () => void {
  const texts = new WeakMap<Text, Written>()
  const attrs = new WeakMap<Element, Map<string, Written>>()
  /** 우리가 끼워 넣은 글 (한국어에는 글이 없던 자리) */
  const added = new WeakMap<Element, Text[]>()

  const sourceOf = (node: Text) => {
    const known = texts.get(node)
    return known && known.shown === node.data ? known.source : node.data
  }
  const write = (node: Text, source: string, shown: string) => {
    texts.set(node, { source, shown })
    if (node.data !== shown) node.data = shown
  }

  /** 한 요소에 바로 든 글들을 한 문장으로 이어 옮긴다. 사이의 요소는 자리(SLOT)로 둔다 */
  const line = (el: Element) => {
    const mine = added.get(el)
    if (mine) {
      for (const t of mine) t.remove()
      added.delete(el)
    }
    /** 요소와 요소 사이마다의 글 조각들 */
    const gaps: Text[][] = [[]]
    const slots: Element[] = []
    for (const child of el.childNodes) {
      if (child instanceof Text) gaps[gaps.length - 1].push(child)
      else if (child instanceof Element) {
        slots.push(child)
        gaps.push([])
      }
    }
    const sources = gaps.map((g) => g.map(sourceOf).join(''))
    const joined = sources.join(SLOT)
    if (!HANGUL.test(joined)) {
      // 영어로 바꿔 둔 자리에 화면이 숫자만 새로 썼을 수 있다
      for (const g of gaps) for (const t of g) if (texts.has(t)) write(t, sourceOf(t), sourceOf(t))
      return
    }
    const whole = translate(joined)
    const parts = whole != null && whole.split(SLOT).length === gaps.length ? whole.split(SLOT) : sources.map((s) => (HANGUL.test(s) ? (translate(s) ?? s) : s))
    parts.forEach((part, i) => {
      const nodes = gaps[i]
      const source = sources[i]
      let text = part
      if (HANGUL.test(source) || whole != null) {
        // 앞뒤 빈칸은 화면이 띄운 대로, 요소와 맞닿은 낱말은 한 칸 띄운다
        const lead = /^\s/.test(source) || (i > 0 && /^[\p{L}\d₩(]/u.test(text.trimStart()))
        const trail = /\s$/.test(source) || (i < gaps.length - 1 && /[\p{L}\d:,.)]$/u.test(text.trimEnd()))
        text = text.trim()
        if (text) text = `${lead ? ' ' : ''}${text}${trail ? ' ' : ''}`
        else if (i > 0 && i < gaps.length - 1) text = ' '
      }
      if (nodes.length === 0) {
        if (!text.trim()) return
        const t = document.createTextNode(text)
        el.insertBefore(t, slots[i] ?? null)
        added.set(el, [...(added.get(el) ?? []), t])
        return
      }
      nodes.forEach((t, j) => write(t, sourceOf(t), j === 0 ? text : ''))
    })
  }

  const attributes = (el: Element) => {
    for (const name of ATTRS) {
      const now = el.getAttribute(name)
      if (now == null) continue
      const known = attrs.get(el)?.get(name)
      if (known?.shown === now || !HANGUL.test(now)) continue
      const shown = translate(now) ?? now
      if (!attrs.has(el)) attrs.set(el, new Map())
      attrs.get(el)!.set(name, { source: now, shown })
      if (shown !== now) el.setAttribute(name, shown)
    }
  }

  const skipped = (el: Element) => el.closest(SKIP) != null

  const tree = (top: Element) => {
    if (skipped(top)) {
      // 글칸(textarea)도 안내 글(placeholder)은 옮긴다
      if (top.matches('textarea') && !top.closest('[translate="no"]')) attributes(top)
      return
    }
    const walk = (el: Element) => {
      if (el.matches(SKIP)) {
        if (el.matches('textarea')) attributes(el)
        return
      }
      attributes(el)
      let text = false
      for (const child of el.childNodes) {
        if (child instanceof Element) walk(child)
        else if (child instanceof Text) text = true
      }
      if (text) line(el)
    }
    walk(top)
  }

  const watcher = new MutationObserver((records) => {
    const lines = new Set<Element>()
    const trees = new Set<Element>()
    for (const r of records) {
      if (r.type === 'attributes') {
        const el = r.target as Element
        if (el.isConnected && !el.closest('[translate="no"]')) attributes(el)
      } else if (r.type === 'characterData') {
        if (r.target.parentElement) lines.add(r.target.parentElement)
      } else {
        for (const n of r.addedNodes) if (n instanceof Element) trees.add(n)
        lines.add(r.target as Element)
      }
    }
    for (const el of trees) if (el.isConnected) tree(el)
    for (const el of lines) if (el.isConnected && !skipped(el)) line(el)
    // 우리가 쓴 것은 다시 보지 않는다
    watcher.takeRecords()
  })
  tree(root)
  watcher.observe(root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: [...ATTRS] })
  return () => watcher.disconnect()
}
