// Agent Note 的「三条边」：Owns / Pin / Supersedes（2026-12-01 生效）。
//
// 为什么住这里：`notes-format` 门禁与 `probes/analyze/notes-audit-probe.mjs` 都要读同一套语法。
// 一份解析两份消费；门禁只查可机械判的部分（存在性 / 唯一性 / 语法），语义对错仍归人读。
//
// 设计来源（2026-11-30 对齐轮）：DSH 的 Note 制度把「形状」做硬、把「判断」留给人；
// 本仓的产品是代码 + 提示词组成的智能体，提示词没有编译器兜底，所以补三条边：
//   - Owns：这篇 Note 约束的那**一个**交付面（代码符号 / preset 行 / content 节 / 门禁 / 合同）；
//   - Pin：违反这个决定时哪条检查会红（具体门禁 id / spec 路径 / eval 场景；没有就写 `无 — 代价`）；
//   - Supersedes：写之前搜到的旧 owner（路径），或 `无`。搜索结果是纸面证据，不是记忆。
//
// 语法（头部 blockquote，正文第一行仍是 `## 问题`）：
//   > Owns: `packages/company-pack/src/host/prompt/handbook.ts#registerHandbook`
//   > Pin: `tests/host/prompt/handbook.spec.ts`
//   > Supersedes: 无
//
// 只对文件名日期 ≥ 2026-12-01 的 implemented Note 强制；更早的存量按迁移日形态保留，
// 由处置轮回填（`notes:audit` 会把缺边数打出来）。
import { existsSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { headingSections, structuralLines } from './repo-markdown.mjs'

/** 三条边对新建 implemented Note 生效的日期（与 notes-format 的骨架生效日同轴）。 */
export const NOTE_EDGES_ADOPTED = '2026-12-01'
/** 头部三边的字段名（顺序即阅读顺序）。 */
export const NOTE_EDGE_KEYS = ['Owns', 'Pin', 'Supersedes']

const STRIP_BACKTICKS = /^`([^`]+)`$/
const NONE_WITH_REASON = /^无\s*[—–-]\s*\S/
const SUPERSEDES_PARTIAL = /^部分\s+(.+)$/

/**
 * 去掉一层反引号（三边值统一允许裸写或反引号包裹）。
 * @param {string} value 原始值。
 * @returns {string} 去反引号后的值。
 */
export function edgeValue(value) {
  const match = STRIP_BACKTICKS.exec(String(value ?? '').trim())
  return match === null ? String(value ?? '').trim() : (match[1] ?? '').trim()
}

/**
 * 从 Note 全文解析三条边（只看结构行的 blockquote，代码块/注释里的示例不算）。
 * @param {string} text Note 全文。
 * @returns {{ edges: Record<string, string>, problems: string[] }} 解析结果与语法问题。
 */
export function parseNoteEdges(text) {
  const edges = {}
  const problems = []
  // 三边是**头部**字段：`Status:` 之后、第一个二级标题之前；正文里的示例 blockquote 不算。
  // 负例留证 2026-11-30（盲审 B3）：把三行放到 `## 决定` 之后 → 必须红“缺三边”，不能全绿。
  let seenStatus = false
  const firstH2 = headingSections(text, { depth: 2 })[0]?.startLine ?? Number.POSITIVE_INFINITY
  for (const item of structuralLines(text)) {
    if (!item.structural) continue
    if (item.lineNumber >= firstH2) break
    const line = item.text.trim()
    if (/^Status:/.test(line)) {
      seenStatus = true
      continue
    }
    if (!seenStatus) continue
    if (!line.startsWith('>')) continue
    const body = line.slice(1).trim()
    const colon = body.indexOf(':')
    if (colon === -1) continue
    const key = body.slice(0, colon).trim()
    if (!NOTE_EDGE_KEYS.includes(key)) continue
    const value = body.slice(colon + 1).trim()
    if (edges[key] !== undefined) {
      problems.push(`\`> ${key}:\` 只能出现 1 行（多写会让读者不知道哪个是 owner）`)
      continue
    }
    edges[key] = value
  }
  return { edges, problems }
}

/**
 * 判断一个 Pin 值是否是可接受的形态：`无 — 代价`，或具体门禁 id / 存在的路径。
 * @param {string} value Pin 原值。
 * @param {string} root 仓库根。
 * @returns {string | undefined} 问题串；`undefined` = 可接受。
 */
function pinProblem(value, root) {
  const pin = edgeValue(value)
  if (NONE_WITH_REASON.test(pin)) return undefined
  if (pin === '无' || pin === 'none') {
    return '\`> Pin:\` 写 `无` 时必须带代价（`无 — 为什么这条决定无法被机械钉住`）'
  }
  if (pin.includes('..')) return `\`> Pin:\` 不能含 \`..\`（越界路径不是检查）：${pin}`
  if (/^[a-z0-9][a-z0-9-]*$/.test(pin)) {
    const gate = join(root, 'checks/gates', `${pin}.mjs`)
    return existsSync(gate) && statSync(gate).isFile()
      ? undefined
      : `\`> Pin:\` 找不到门禁 id \`${pin}\`（checks/gates/${pin}.mjs）；不是门禁就写 spec/场景路径`
  }
  const allowed = ['checks/gates/', 'checks/lanes/', 'tests/', 'snapshots/']
  if (!allowed.some(prefix => pin.startsWith(prefix))) {
    return `\`> Pin:\` 必须是门禁 id，或 ${allowed.join(' ')} 下的检查/场景路径：${pin}`
  }
  const abs = join(root, pin)
  if (!existsSync(abs)) return `\`> Pin:\` 指向的路径不存在：${pin}`
  if (!statSync(abs).isFile()) return `\`> Pin:\` 必须指向文件，不能是目录：${pin}`
  return undefined
}

/**
 * 判断 Supersedes 值是否指向存在的 Note（或 `无` / `部分 <path>`）。
 * @param {string} value Supersedes 原值。
 * @param {string} root 仓库根。
 * @returns {string | undefined} 问题串；`undefined` = 可接受。
 */
function supersedesProblem(value, root) {
  const raw = edgeValue(value)
  if (raw === '无' || raw === 'none') return undefined
  const partial = SUPERSEDES_PARTIAL.exec(raw)
  // 目标允许 `部分 ` 前缀、外层反引号、括号理由；只取第一个路径 token。
  const target = (partial === null ? raw : (partial[1] ?? '').trim())
    .replace(/^`+|`+$/g, '')
    .trim()
    .split(/[\s（(]/)[0] ?? ''
  const base = target.split('/').pop() ?? ''
  if (!target.startsWith('notes/') || !/^\d{4}-\d{2}-\d{2}-[a-z0-9][a-z0-9._-]*\.md$/.test(base)) {
    return `\`> Supersedes:\` 必须指向 Note 文件（notes/.../yyyy-mm-dd-slug.md）、\`部分 <path>\` 或 \`无\`：${target}`
  }
  if (!existsSync(join(root, target))) return `\`> Supersedes:\` 指向的 Note 不存在：${target}`
  return undefined
}

/**
 * 锚点是否真的在目标里：ASCII 标识符用词边界（防 `#e` 命中任意 e），中文标题用整行相等或长度 ≥ 2 的子串。
 * @param {string} text 目标全文。
 * @param {string} anchor 锚点。
 * @returns {boolean} 是否命中。
 */
function anchorMatches(text, anchor) {
  if (anchor.length < 2) return false
  if (/^[A-Za-z0-9_$][A-Za-z0-9_$.-]*$/.test(anchor)) {
    const escaped = anchor.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    return new RegExp(`(^|[^A-Za-z0-9_$])${escaped}([^A-Za-z0-9_$]|$)`).test(text)
  }
  const headingHit = headingSections(text).some(section => section.rawTitle === anchor || section.title === anchor)
  return headingHit || text.includes(anchor)
}

/**
 * 判一篇 Note 的三条边（仅 implemented 且日期 ≥ 生效日）。
 * @param {{ root: string, file: string, text: string, date: string, lifecycle: string, ownsOwners?: Map<string, string[]> }} note Note 记录。
 * @returns {string[]} 问题串（空 = 合规）。
 */
export function noteEdgeProblems(note) {
  if (note.lifecycle !== 'implemented' || note.date < NOTE_EDGES_ADOPTED) return []
  const { edges, problems } = parseNoteEdges(note.text)
  const out = [...problems]
  if (edges.Owns === undefined) {
    out.push('缺 `> Owns:`（一篇 Note 恰好约束一个交付面；值写 path#anchor）')
  }
  if (edges.Pin === undefined) {
    out.push('缺 `> Pin:`（写具体门禁 id / spec 路径；没有就写 无 — 代价）')
  }
  if (edges.Supersedes === undefined) {
    out.push('缺 `> Supersedes:`（旧 Note 路径或 无；写之前必须搜过同面 owner）')
  }
  if (out.length > 0) return out

  const owns = edgeValue(edges.Owns)
  const hash = owns.indexOf('#')
  const pathPart = hash === -1 ? owns : owns.slice(0, hash)
  const anchor = hash === -1 ? '' : owns.slice(hash + 1).trim()
  const allowed = ['notes/', 'packages/', 'presets/', 'docs/', 'checks/', 'tests/', '_backlog/', 'tools/', 'probes/', '.agents/', 'snapshots/']
  if (/\s/.test(owns)) {
    out.push(`\`> Owns:\` 不能含空白（只写一个路径 + 可选 #anchor）：${owns}`)
  } else if (owns.includes('..')) {
    out.push(`\`> Owns:\` 不能含 \`..\`（只写仓库根相对路径）：${owns}`)
  } else if (!allowed.some(prefix => pathPart.startsWith(prefix))) {
    out.push(`\`> Owns:\` 必须是仓库根相对路径（${allowed.join(' ')}）：${pathPart}`)
  } else if (!existsSync(join(note.root, pathPart)) || !statSync(join(note.root, pathPart)).isFile()) {
    out.push(`\`> Owns:\` 指向的交付面不存在：${pathPart}`)
  } else if (hash !== -1 && anchor === '') {
    out.push(`\`> Owns:\` 的 \`#\` 后不能为空（要锚就写符号名/标题）`)
  } else if (anchor !== '') {
    const target = readFileSync(join(note.root, pathPart), 'utf8')
    if (!anchorMatches(target, anchor)) {
      out.push(`\`> Owns:\` 的锚点 \`${anchor}\` 在 ${pathPart} 里找不到（改名后要同 diff 改新）`)
    }
  }
  if (note.ownsOwners !== undefined) {
    const others = (note.ownsOwners.get(owns) ?? []).filter(file => file !== note.file)
    if (others.length > 0) {
      out.push(`\`> Owns:\` 与 ${others.join('、')} 重复（同一交付面只能有一个 owner；合并或换锚点）`)
    }
  }
  const pin = pinProblem(edges.Pin, note.root)
  if (pin !== undefined) out.push(pin)
  const supersedes = supersedesProblem(edges.Supersedes, note.root)
  if (supersedes !== undefined) out.push(supersedes)
  return out
}
