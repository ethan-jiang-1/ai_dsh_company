/**
 * dim1 守卫：company-pack client 源里的全局 DOM 查询只允许出现在 contract/dom-anchors.ts 一处。
 *
 * 为什么：上游 DOM 属性不是 slot 合同，散落的 `document.querySelector` 会在上游改名时静默失效（维 1 缺口）。
 * 收口后任何新增的全局查询都会在这里点名（文件:行），迫使其改走 slot 或登记到 dom-anchors.ts。
 * 负例留证：在 CuratedPresetSeat.tsx 临时加 `document.querySelector('[data-x]')` 或 `doc.querySelector('[data-x]')` → 本用例红，还原 → 绿。
 */
import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

const ROOT = join(import.meta.dirname, '../../..')
const CLIENT_SRC = join(ROOT, 'packages/company-pack/src/client')
const SEAM = 'packages/company-pack/src/client/contract/dom-anchors.ts'
/** `document` 与测试注入的 `doc` 都算全局查询；元素自身上的 `querySelector` （`strip.querySelector`）不算。 */
const GLOBAL_DOM = /\b(?:document|doc)\.querySelector(?:All)?\s*[<(]/
/** 上游锚点属性名字面量：散落在组件里与全局查询一样，上游改名会静默失效。 */
const ANCHOR_NAMES = [
  'composer-card',
  'conversation-content',
  'conversation-session',
  'conversation-scroll',
  'conversation-region',
  'message-bubble',
  'variant',
  'composer-dock',
  'dockkit-strip-tabs',
  'row-key',
  'slot',
  'input-modality',
  'sidebar-right-guide',
  'sidebar-right-session',
  'sidebar-right-open',
  'rightbar-collapsed',
  'rightbar-fullscreen',
  'platform',
].join('|')
const ANCHOR_LITERAL = new RegExp(`['"\`]data-(?:${ANCHOR_NAMES})['"\`]`)
/** 非属性接缝（字典键/class 后缀/slot id）同样只能住 dom-anchors.ts。 */
const SEAM_NAMES = [
  'searchResultRow',
  'rowActions',
  'rowResting',
  'triggerEffort',
  'search\\.placeholder',
  'session\\.new\\.label',
  'actions\\.newSession\\.aria',
  'conversation\\.hero\\.brand\\.mark',
  'sidebar\\.brand\\.name',
].join('|')
const SEAM_LITERAL = new RegExp(`['"](?:${SEAM_NAMES})['"]`)
const isCommentLine = (line: string): boolean => {
  const trimmed = line.trimStart()
  return trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/*')
}
function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) walk(full, out)
    else if (/\.(ts|tsx)$/.test(name)) out.push(full)
  }
  return out
}

describe('dom seam：全局 DOM 查询单一家', () => {
  it('client 源内只有 dom-anchors.ts 允许 document/doc.querySelector*', () => {
    const files = walk(CLIENT_SRC)
    expect(files.length).toBeGreaterThan(0)
    const offenders: string[] = []
    for (const file of files) {
      const rel = relative(ROOT, file)
      if (rel === SEAM) continue
      readFileSync(file, 'utf8').split('\n').forEach((line, index) => {
        if (GLOBAL_DOM.test(line)) offenders.push(`${rel}:${String(index + 1)}`)
      })
    }
    expect(offenders).toEqual([])
  })

  it('上游锚点属性名与接缝 token 只允许出现在 dom-anchors.ts', () => {
    const offenders: string[] = []
    for (const file of walk(CLIENT_SRC)) {
      const rel = relative(ROOT, file)
      if (rel === SEAM) continue
      readFileSync(file, 'utf8').split('\n').forEach((line, index) => {
        if (isCommentLine(line)) return
        if (ANCHOR_LITERAL.test(line) || SEAM_LITERAL.test(line)) offenders.push(`${rel}:${String(index + 1)}`)
      })
    }
    expect(offenders).toEqual([])
  })
})
