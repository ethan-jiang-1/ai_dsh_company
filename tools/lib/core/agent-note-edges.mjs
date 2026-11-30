// Agent Note 的「三条边」：Owns / Pin / Supersedes（2026-11-30 立，同日回填收口后全量生效）。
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
// **对全部 implemented Note 强制**（2026-11-30 用户裁决：退日期切片）。切片的唯一存在理由「存量还没回填」
// 已随 108/108 回填完成而消失；留着它等于让存量写一次就再也不查。`archived/` 是冻结层（封存件正文零改动，
// 判不了也改不了），不出边。骨架的 `## 问题` / `## 后果` 仍按日期豁免——那两节事后补写会造假。
import { existsSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { headingSections, structuralLines } from './repo-markdown.mjs'

/**
 * 日期豁免的历史坐标——**三边已不按它判**（2026-11-30 退切片），只留给骨架的 `## 问题` / `## 后果`。
 */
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
 * `无 — 代价` 里的占位词：说的是「还没做」，不是「为什么做不到」。
 * 为什么禁：2026-11-30 体检实测 31/108 篇写 `无 — 存量未钉住`，其中 24 篇本可钉住（门禁 id / spec 都在）。
 *   门禁对 `无 — <任意非空>` 放行，等于让占位词过门；收紧后代价串必须回答「这条决定为什么没有可观察的失败」。
 */
const PLACEHOLDER_COST = /存量|未钉|待回填|回填|TODO|待补|暂未|尚未|后续/

/**
 * 判断一个 Pin 值是否可接受：`无 — 代价`（代价不许是占位词），或具体门禁 id / 存在的路径。
 * @param {string} value Pin 原值。
 * @param {string} root 仓库根。
 * @returns {string | undefined} 问题串；`undefined` = 可接受。
 */
function pinProblem(value, root) {
  const pin = edgeValue(value)
  if (NONE_WITH_REASON.test(pin)) {
    const cost = pin.replace(/^无\s*[—–-]\s*/, '').trim()
    return PLACEHOLDER_COST.test(cost)
      ? `\`> Pin:\` 的代价是占位词不是理由（「${cost}」）——写「这条决定为什么没有可观察的失败」，或给出真实门禁/spec`
      : undefined
  }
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
 * 标题的链接锚点写法（GitHub slugger 口径）：小写、去标点、空格换连字符。
 * 为什么需要：`Owns` 不许含空白，所以带空格的中文标题只能用 slug 引用（2026-11-30 用户裁决：判据认 slug，
 *   与全仓 6 处同款 Markdown 链接对齐；不认等于宣告「带空格的标题不能被 Own」）。
 * @param {string} title 标题原文。
 * @returns {string} slug。
 */
export function headingSlug(title) {
  return String(title)
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\p{M}\-_ ]/gu, '')
    .replace(/ /g, '-')
}

/**
 * 锚点是否真的在目标里。三种写法都认：ASCII 标识符（词边界，防 `#e` 命中任意 e）、标题原文、标题 slug。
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
  const slug = headingSlug(anchor)
  const headingHit = headingSections(text).some(section =>
    section.rawTitle === anchor ||
    section.title === anchor ||
    headingSlug(section.rawTitle) === slug ||
    headingSlug(section.title) === slug)
  return headingHit || text.includes(anchor)
}

/**
 * 判一篇 Note 的三条边——**对全部 implemented Note 强制**（2026-11-30 用户裁决：退日期切片）。
 * `archived/` 是冻结层（封存件正文零改动），判不了也改不了 → 不出边。
 * @param {{ root: string, file: string, text: string, date: string, lifecycle: string, ownsOwners?: Map<string, string[]> }} note Note 记录。
 * @returns {string[]} 问题串（空 = 合规）。
 */
export function noteEdgeProblems(note) {
  if (note.lifecycle !== 'implemented') return []
  if (String(note.file).startsWith('notes/archived/')) return []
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
