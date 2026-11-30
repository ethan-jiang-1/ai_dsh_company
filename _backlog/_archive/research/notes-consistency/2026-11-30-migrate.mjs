// 冻结迁移记录（2026-11-30）：一次性脚本，只在 9324d759 的干净树上跑过一次，用于复现当轮 notes/ 迁移。
// 不要重跑：它会 rm -rf notes/ 并从 runtime/notes-migration/notes-before.tgz 恢复后重放。
// 输入 = 2026-11-30-inventory.tsv（357 行清单，含 2 个 pin 人审 JSON）与 2026-11-30-classes.tsv（六类分类表）；
// 输出与证据 = 卡 _backlog/_archive/settled_issues/2026-11-30-notes-dsh-agent-note-alignment.md §进度。
// 一次性迁移：notes/ 平铺 → DSH 双轴 {lifecycle}/{class}/；头部/章节归一；链接改写。
// 不进 git：迁移证据住本仓 runtime/（gitignored），决策与结果由收尾 Note 承载。
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'

const root = process.cwd()
const DRY = process.argv.includes('--dry')
const only = process.argv.find(arg => arg.startsWith('--only='))?.slice(7)

const rows = readFileSync(join(root, 'runtime/notes-migration/classes.tsv'), 'utf8')
  .trim().split('\n').slice(1)
  .map(line => line.split('\t'))
  .map(([lifecycle, file, cls]) => ({ lifecycle, file, cls }))

const moves = rows.map(row => ({
  ...row,
  oldRel: `notes/${row.lifecycle}/${row.file}`,
  newRel: `notes/${row.lifecycle}/${row.cls}/${row.file}`,
}))

for (const move of moves) {
  if (!existsSync(join(root, move.oldRel))) throw new Error(`缺文件：${move.oldRel}`)
}
const byOldAbs = new Map(moves.map(move => [resolve(root, move.oldRel), move]))

/** 拆 `path#anchor` / `path:12`。 */
function splitTarget(href) {
  const match = /^(.*?)((?:[#:].*)?)$/.exec(href)
  return [match?.[1] ?? href, match?.[2] ?? '']
}

const LINK = /\]\(([^)\s]+)\)/g

/** 把相对 `.md` 链接按旧坐标解析，再按新坐标重算；命中迁移表才改。 */
function rewriteRelativeLinks(text, oldDirAbs, newDirAbs, options = {}) {
  const { recomputeAll = false } = options
  return text.replace(LINK, (whole, href) => {
    if (/^(?:https?:|mailto:|#|conversation:|file:)/i.test(href)) return whole
    const [pathPart, suffix] = splitTarget(href)
    if (pathPart.startsWith('/') || pathPart === '') return whole
    if (!pathPart.endsWith('.md') && !recomputeAll) return whole
    const oldTarget = resolve(oldDirAbs, pathPart)
    const target = byOldAbs.get(oldTarget)
    if (target === undefined && !recomputeAll) return whole
    const targetAbs = target === undefined ? oldTarget : resolve(root, target.newRel)
    const rel = relative(newDirAbs, targetAbs).split(sep).join('/')
    return `](${rel || '.'}${suffix})`
  })
}

const RENAMES = [
  [/^## 输掉的方案\s*$/, '## 备选方案'],
  [/^## 后果与边界\s*$/, '## 后果'],
]
const VERIFY_VARIANT = /^## 验证（.*）\s*$/

/** 标题：去 RFC 前缀与文件名日期前缀。 */
function cleanTitle(h1Text) {
  return h1Text
    .replace(/^#\s+/, '')
    .replace(/^RFC\s*[:：]\s*/i, '')
    .replace(/^\d{4}-\d{2}-\d{2}\s*[·:：\-—|/]?\s*/, '')
    .trim()
}


/** 去掉状态行头部：`状态：<生命周期词>（…平衡括号…）`，返回其余段。 */
function stripStatusHead(line) {
  let text = line.replace(/^状态[:：]\s*/, '')
  text = text.replace(/^(?:已交付|已消化|implemented|proposed|rejected)\s*/i, '')
  if (text.startsWith('（') || text.startsWith('(')) {
    let depth = 0
    let index = 0
    for (; index < text.length; index += 1) {
      if (text[index] === '（' || text[index] === '(') depth += 1
      if (text[index] === '）' || text[index] === ')') {
        depth -= 1
        if (depth === 0) { index += 1; break }
      }
    }
    text = text.slice(index)
  }
  return text.replace(/^[｜\s]+/, '')
}

/** 从状态块里取一段 `键：值`（可跨续行，直到空行）。 */
function metaValue(lines, key) {
  const start = lines.findIndex(line => new RegExp(`^>?\\s*(?:[^｜\\n]*｜\\s*)?${key}\\s*[:：]`).test(line))
  if (start === -1) return undefined
  const parts = []
  for (let index = start; index < lines.length; index += 1) {
    const line = lines[index]
    if (line.trim() === '') break
    parts.push(line)
  }
  const text = parts.join(' ').replace(/^>?\s*/, '')
  const match = new RegExp(`${key}\\s*[:：]\\s*([^｜]*(?:\\｜[^｜]*){0,4})`).exec(text)
  const value = (match?.[1] ?? '').trim()
  // 只保留到下一个「键：」前（状态块常把 批准/上游 串在同一物理行）。
  return value.replace(/\s*｜\s*(?:状态|批准|上游|归类|取代)\s*[:：].*$/, '').trim() || undefined
}

/** 顶层 `｜` 切分（不切括号/引号里的竖线）。 */
function splitTopLevel(text, separator) {
  const parts = []
  let depth = 0
  let buffer = ''
  for (const char of text) {
    if ('「『（(【['.includes(char)) depth += 1
    if ('」』）)】]'.includes(char)) depth = Math.max(0, depth - 1)
    if (char === separator && depth === 0) { parts.push(buffer); buffer = ''; continue }
    buffer += char
  }
  parts.push(buffer)
  return parts
}

/**
 * 一篇 Note 的迁移改写（返回新全文）。
 * 不丢内容的硬约束：旧状态行/状态续行/frontmatter/H1 之前的行，全部逐字保留为引用块；
 * 只剥掉 `状态：<生命周期词>` 与两类纯元数据段（`归类：…`、`取代：无`）。
 */
function transformNote(text, move) {
  if (move.file.endsWith('.json')) return text
  let body = text.replace(/^\uFEFF/, '')
  let frontmatter = undefined
  if (body.startsWith('---\n')) {
    const end = body.indexOf('\n---', 4)
    if (end > 0) {
      frontmatter = body.slice(4, end)
      body = body.slice(end + 4).replace(/^\s*\n/, '')
    }
  }
  const lines = body.split('\n')
  const h1Index = lines.findIndex(line => /^# \S/.test(line))
  const foundStatus = lines.findIndex(line => /^>?\s*(?:状态[:：]|Status:)/.test(line))
  let statusEnd = foundStatus
  if (foundStatus !== -1) {
    while (statusEnd + 1 < lines.length && lines[statusEnd + 1].trim() !== '' && !/^# /.test(lines[statusEnd + 1])) statusEnd += 1
  }
  const metaLines = foundStatus === -1 ? [] : lines.slice(foundStatus, statusEnd + 1)

  const quotes = []
  if (frontmatter !== undefined) {
    for (const line of frontmatter.split('\n')) {
      const value = line.trim()
      if (value === '' || /^(?:status|opened)\s*:/i.test(value)) continue
      quotes.push(`迁移前 frontmatter：${value}`)
    }
  }
  if (foundStatus !== -1) {
    const head = (metaLines[0] ?? '')
      .replace(/^>\s*/, '')
      .replace(/^状态[:：]\s*/, '')
      .replace(/^(?:已交付|已消化|implemented|proposed|rejected)\s*/i, '')
    for (const raw of splitTopLevel(head, '｜')) {
      const segment = raw.trim()
      if (segment === '') continue
      if (/^归类[:：]/.test(segment)) continue
      if (/^取代[:：]\s*(?:无|none)\s*$/i.test(segment)) continue
      quotes.push(segment)
    }
    for (const line of metaLines.slice(1)) {
      const segment = line.replace(/^>\s*/, '').trim()
      if (segment !== '') quotes.push(segment)
    }
  }
  // 状态行位置在 H1 之前时，H1 之前的其余行也逐字保留。
  if (h1Index > 0) {
    lines.slice(0, h1Index).forEach((line, index) => {
      if (foundStatus !== -1 && index >= foundStatus && index <= statusEnd) return
      const segment = line.trim()
      if (segment !== '') quotes.push(segment)
    })
  }

  const title = h1Index === -1
    ? cleanTitle(`# ${move.file.replace(/^\d{4}-\d{2}-\d{2}-/, '').replace(/\.md$/, '').replaceAll('-', ' ')}`)
    : cleanTitle(lines[h1Index])
  const statusValue = move.lifecycle === 'rejected'
    ? 'rejected — 方案被否（历史记录）'
    : move.lifecycle === 'archived' ? 'implemented' : move.lifecycle

  // 正文 = H1 之后的全部行，减去状态块（状态块可能夹在 H1 与正文之间）。
  const bodyLines = lines.slice(h1Index + 1)
  let rest = bodyLines.filter((line, index) => {
    const absolute = h1Index + 1 + index
    return !(foundStatus !== -1 && absolute >= foundStatus && absolute <= statusEnd)
  })
  while (rest.length > 0 && rest[0].trim() === '') rest.shift()

  // 第一节：`## 问题` 缺省时，把首个二级节之前的非引用正文提为问题。
  const firstH2 = rest.findIndex(line => /^## /.test(line))
  if (firstH2 !== -1 && rest[firstH2].trim() !== '## 问题') {
    const intro = rest.slice(0, firstH2).filter(line => line.trim() !== '' && !/^\s*>/.test(line))
    if (intro.join('\n').trim().length > 20) {
      const kept = rest.slice(0, firstH2).filter(line => /^\s*>/.test(line))
      rest = [...kept, '## 问题', '', ...intro, '', ...rest.slice(firstH2)]
    }
  }

  // 章节重命名（围栏外）。
  let inFence = false
  const seen = new Set()
  rest = rest.map(line => {
    if (/^\s*(```|~~~)/.test(line)) { inFence = !inFence; return line }
    if (inFence) return line
    if (/^## /.test(line)) seen.add(line.trim())
    const headingWithText = /^## (问题|决定|后果)\s*[：:]\s*(.+)$/.exec(line)
    if (headingWithText !== null) return `## ${headingWithText[1]}\n\n${headingWithText[2]}`
    if (move.lifecycle === 'implemented' && /^## 验收\s*$/.test(line)) return '## 验证'
    if (move.lifecycle === 'proposed' && /^## 方案\s*$/.test(line)) return '## 提案'
    if (move.lifecycle === 'proposed' && /^## 验收\s*$/.test(line)) return '## 验收标准'
    if (VERIFY_VARIANT.test(line) && !seen.has('## 验证')) return '## 验证'
    for (const [pattern, replacement] of RENAMES) if (pattern.test(line)) return replacement
    return line
  })

  const header = [`# Agent Note: ${title}`, '', `Status: ${statusValue}`]
  if (move.lifecycle === 'archived') header.push('Archived: 2026-11-30')
  const quoteBlock = quotes.map(segment => `> ${segment}`).join('\n')
  const blocks = [header.join('\n'), quoteBlock, rest.join('\n').replace(/^\n+/, '')].filter(part => part !== '')
  return `${blocks.join('\n\n').replace(/\n+$/, '')}\n`
}

// ── 1. 移动 ───────────────────────────────────────────────────────────────────
for (const move of moves) {
  if (DRY) continue
  mkdirSync(dirname(join(root, move.newRel)), { recursive: true })
  execFileSync('git', ['mv', move.oldRel, move.newRel], { cwd: root })
}

// ── 2. 迁移文件自身的正文改写 ───────────────────────────────────────────────────
let transformed = 0
for (const move of moves) {
  if (only !== undefined && !move.oldRel.includes(only)) continue
  const original = readFileSync(join(root, DRY ? move.oldRel : move.newRel), 'utf8')
  const linked = rewriteRelativeLinks(original, dirname(join(root, move.oldRel)), dirname(join(root, move.newRel)), { recomputeAll: true })
  const next = transformNote(linked, move)
  transformed += 1
  if (DRY) {
    if (transformed <= 3) console.log(`\n===== ${move.oldRel} → ${move.newRel} =====\n${next.slice(0, 900)}`)
    continue
  }
  writeFileSync(join(root, move.newRel), next, 'utf8')
}

// ── 3. 全仓字面路径替换（代码/文档/测试里的 `notes/<lifecycle>/<file>`）──────────
const tracked = execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8' }).split('\0').filter(Boolean)
const LITERAL = moves.map(move => [move.oldRel, move.newRel]).sort((a, b) => b[0].length - a[0].length)
let touched = 0
for (const file of tracked) {
  if (file.startsWith('vendor/') || file === '' || !/\.(?:md|mjs|js|ts|tsx|json|ya?ml)$/.test(file)) continue
  const abs = join(root, file)
  if (!existsSync(abs) || !statSync(abs).isFile()) continue
  let text = readFileSync(abs, 'utf8')
  const before = text
  for (const [from, to] of LITERAL) text = text.split(from).join(to)
  if (text === before) continue
  touched += 1
  if (!DRY) writeFileSync(abs, text, 'utf8')
}

// ── 4. 未移动的 .md 里指向旧坐标的相对链接 ──────────────────────────────────────
let relTouched = 0
for (const file of tracked) {
  if (!file.endsWith('.md') || file.startsWith('vendor/')) continue
  const abs = join(root, file)
  if (!existsSync(abs)) continue
  const text = readFileSync(abs, 'utf8')
  const next = rewriteRelativeLinks(text, dirname(abs), dirname(abs))
  if (next === text) continue
  relTouched += 1
  if (!DRY) writeFileSync(abs, next, 'utf8')
}

// ── 5. 退役目录 ───────────────────────────────────────────────────────────────
const receipts = join(root, 'notes/archived/receipts')
if (!DRY && existsSync(receipts)) rmSync(receipts, { recursive: true, force: true })
for (const lifecycle of ['proposed', 'implemented', 'rejected', 'archived']) {
  const readme = join(root, 'notes', lifecycle, 'README.md')
  if (!DRY && existsSync(readme)) rmSync(readme)
}
for (const [label, count] of [['moved', moves.length], ['transformed', transformed], ['literal-path files', touched], ['relative-link files', relTouched]]) {
  console.log(`${label}: ${count}`)
}
