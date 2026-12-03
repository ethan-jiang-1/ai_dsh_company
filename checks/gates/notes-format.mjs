// 状态：常驻（门禁模块，由 run-gates.mjs 装配；跑法 = pnpm verify）
// 何时跑：每次 verify；改 notes/ 下任何活跃 Note 的头部或章节后。
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { headingSections, structuralLines } from '../../tools/lib/core/repo-markdown.mjs'
import { walkAgentNoteTree } from '../../tools/lib/core/agent-note-tree.mjs'
import { edgeValue, noteEdgeProblems, parseNoteEdges } from '../../tools/lib/core/agent-note-edges.mjs'
import { verifyReceiptLines } from '../../tools/lib/session/notes-audit.mjs'

// ── Agent Note 格式门禁（notes-format，2026-11-30 立，对齐 vendor scripts/verify-agent-note-format.ts）──
// 为什么：我们的 Note 头部曾是散文（`状态：implemented（日期）｜归类：…｜取代：…`），机器读不了；
//   2026-11-30 迁移实测 157 篇里 136 篇状态行带日期（D34 自己明禁），执法的门禁只查前缀所以全绿。
//   格式是**机器语法**：状态归一行、日期归文件名、其余归正文链接。
// 判据（活跃树 proposed/implemented/rejected；archived 由 notes-archive-seal 按封存哈希守）：
//   ① 前三行逐字：`# Agent Note: <标题>` / 空行 / `Status: <状态>`；第四行空行；
//   ② `Status:` 全文件唯一，且与所在 lifecycle 同轴：proposed / implemented / rejected — <一行原因>；
//   ③ 首个二级节必须是 `## 问题`（动机要能脱离方案独立成立）；
//   ④ 各 lifecycle 必需节：implemented = 决定 + 后果（新写）/ 决定（存量）；proposed = 提案/验收标准/风险；
//      rejected = 提案。必需节必须非空；
//   ⑤ implemented 禁提案期标题：`## 提案`、`## 计划`、`## 迁移计划`、`## 验收标准`；
//   ⑥ `## 备选方案` 必载；迁移前写成且备选不可复盘的，只许用精确注释代替。
//   ⑦ 三边（**全部** implemented Note）：头部恰好一行 `> Owns:`（一个交付面，路径存在、`#anchor`
//      在目标里找得到——ASCII 符号 / 标题原文 / 标题 slug 三种写法——活跃树内唯一）、一行 `> Pin:`
//      （具体门禁 id / 存在的 spec 路径，或 `无 — 代价`，代价不许是「存量/未钉/待回填」占位词）、
//      一行 `> Supersedes:`（存在的 Note 路径 / `部分 <path>` / `无`）。`archived/` 冻结层不出边。
//      解析与判据住 `tools/lib/core/agent-note-edges.mjs`；语义对错仍归人读。
//   ⑧ `## 验证` 是指针节（2026-11-30 用户裁决，2026-12-03 全量收口退切片）：commit SHA / `N passed` /
//      `N/M` / `×N` / `ALL PASS` 是收据，归 commit 与 `snapshots/receipts/`。信号唯一定义 = `notes-audit.mjs`
//      的 `verifyReceiptLines`；对**全部** implemented 强制，不再按日期豁免。
// 生效日：格式 2026-11-30 定稿；文件名日期 ≥ 2026-12-01 的 Note 必须满足完整骨架（含 `## 后果`），
//   更早的存量按迁移当日形态保留（`## 后果` 不追补）。**三边不按日期豁免**（2026-11-30 用户裁决：
//   108/108 回填后切片无存在理由；且退切片前先把 31 篇 `无 — 存量未钉住` 占位词钉成真 Pin / 真代价）。
// 负例留证：tests/checks/notes-format.test.mjs（临时树逐条植入 → 红 → 删 → 绿）。
// 真树负例留证 2026-11-30：① 临时放一篇无三边 Note → `FAIL notes-format: 缺 \`> Owns:\`…`；
//   ② 删陈旧 Note `2026-11-10-materiality-and-trace-decision` 的 `> Pin:`（旧日期，切片已退）→
//   `FAIL notes-format: 缺 \`> Pin:\``；还原后 `PASS notes-format`。
// 真树负例留证 2026-12-03：存量 96 篇 `## 验证` 收据清洗后退去日期切片；临时在旧日期 Note 的
//   `## 验证` 塞入 `10 passed` → `FAIL notes-format: ## 验证 ... 是收据不是指针`；还原后 `PASS notes-format`。
export const FORMAT_ADOPTED = '2026-12-01'
export const ALTERNATIVES_GRANDFATHER = '<!-- agent-note-format: alternatives-not-recorded (pre-format Agent Note) -->'
/** 各 lifecycle 的 `Status:` 语法。 */
export const STATUS_GRAMMAR = {
  proposed: /^Status: proposed$/,
  implemented: /^Status: implemented$/,
  rejected: /^Status: rejected — .+$/,
}
/** 除 `## 问题` 之外的必需二级节。 */
export const REQUIRED_SECTIONS = {
  proposed: ['## 提案', '## 验收标准', '## 风险'],
  implemented: ['## 决定'],
  rejected: ['## 提案'],
}
const BANNED_IMPLEMENTED = /^(?:提案|计划|迁移计划|验收标准|proposal|plan|migration plan|acceptance criteria)(?:\s|$)/i
const REQUIRED_ALWAYS = '## 备选方案'

/** 去掉围栏/注释里的伪结构行（示例代码不是文档结构）。 */
function proseLines(text) {
  return structuralLines(text).filter(item => item.structural).map(item => item.text)
}

/** 只去围栏、保留 HTML 注释：迁移注释是文档内容，不是示例（对齐 vendor 的 prose 口径）。 */
function unfencedLines(text) {
  const out = []
  let inFence = false
  for (const line of String(text).split('\n')) {
    if (/^\s*(```|~~~)/.test(line)) { inFence = !inFence; continue }
    if (!inFence) out.push(line)
  }
  return out
}

/**
 * 判一篇活跃 Note 的格式问题（相对仓库根的路径 + 全文 + 文件名日期）。
 * @param {{file: string, text: string, date: string, lifecycle: string, root?: string, ownsOwners?: Map<string, string[]>}} note 待判 Note。
 * @returns {string[]} 问题串（空 = 合规）。
 */
export function noteFormatProblems(note) {
  const problems = []
  const lines = note.text.split('\n')
  const push = message => problems.push(`${note.file} — ${message}`)
  if (!/^# Agent Note: \S/.test(lines[0] ?? '')) push('第 1 行必须是 `# Agent Note: <标题>`')
  if (lines[1] !== '') push('第 2 行必须是空行')
  const grammar = STATUS_GRAMMAR[note.lifecycle]
  if (grammar !== undefined && !grammar.test(lines[2] ?? '')) {
    push(`第 3 行必须匹配 ${note.lifecycle} 的状态语法（${String(grammar)}）`)
  }
  if (lines[3] !== '') push('第 4 行必须是空行')

  const prose = proseLines(note.text)
  const statusLines = prose.filter(line => line.startsWith('Status:'))
  if (statusLines.length !== 1) push(`\`Status:\` 行必须恰好 1 行（实际 ${String(statusLines.length)} 行）`)

  const sections = headingSections(note.text, { depth: 2 })
  const firstSection = sections[0]?.rawTitle
  if (note.date >= FORMAT_ADOPTED && firstSection !== '问题') {
    push(`首个二级节必须是 \`## 问题\`（实际 ${JSON.stringify(firstSection === undefined ? '<无>' : `## ${firstSection}`)}）`)
  }

  for (const required of REQUIRED_SECTIONS[note.lifecycle] ?? []) {
    const title = required.slice(3)
    const section = sections.find(item => item.rawTitle === title)
    if (section === undefined) push(`缺必需节 \`${required}\``)
    else if (section.structuralBody.trim() === '') push(`必需节 \`${required}\` 不能为空`)
  }
  if (note.lifecycle === 'implemented' && note.date >= FORMAT_ADOPTED) {
    const consequences = sections.find(item => item.rawTitle === '后果')
    if (consequences === undefined) push('日期 ≥ 2026-12-01 的 implemented Note 必须有 `## 后果`（付出与买到）')
    else if (consequences.structuralBody.trim() === '') push('必需节 `## 后果` 不能为空')
  }
  if (note.lifecycle === 'implemented') {
    for (const title of sections.map(section => section.rawTitle).filter(item => BANNED_IMPLEMENTED.test(item))) {
      push(`\`## ${title}\` 是提案期标题；implemented Note 只写现在时事实（折进 决定/后果/验证）`)
    }
  }

  const hasAlternatives = sections.some(item => item.rawTitle === '备选方案')
  const hasGrandfather = unfencedLines(note.text).includes(ALTERNATIVES_GRANDFATHER)
  if (hasAlternatives && hasGrandfather) push('同时带了 `## 备选方案` 与「未记录」注释——删掉注释')
  if (!hasAlternatives && !hasGrandfather) push(`缺 \`${REQUIRED_ALWAYS}\`（迁移前的存量确实无法复盘时，用精确注释代替）`)
  if (hasGrandfather && note.date >= FORMAT_ADOPTED) push('「备选未记录」注释只对早于 2026-12-01 的 Note 有效')

  // ⑧ `## 验证` 是指针节（2026-11-30 用户裁决；2026-12-03 全量收口退切片）：只写「哪条检查钉住它 + 红长什么样」。
  //    commit SHA、`N passed`、`N/M`、`×N`、`ALL PASS` 是会腐烂的事实，归 commit 与 `snapshots/receipts/`。
  //    对**全部** implemented 强制；信号唯一定义在 `tools/lib/session/notes-audit.mjs`，`notes:audit` 复用。
  if (note.lifecycle === 'implemented') {
    const receipts = verifyReceiptLines(note.text)
    if (receipts.length > 0) {
      const first = receipts[0]
      push(`\`## 验证\` 第 ${String(first.line)} 行是收据不是指针（${first.signal}：「${first.text}」）——指针写「哪条检查会红 + 红长什么样」，输出/SHA/计数归 commit 与 snapshots/receipts/；共 ${String(receipts.length)} 处`)
    }
  }

  if (note.root !== undefined) {
    problems.push(...noteEdgeProblems({
      root: note.root,
      file: note.file,
      text: note.text,
      date: note.date,
      lifecycle: note.lifecycle,
      ownsOwners: note.ownsOwners,
    }))
  }
  return problems
}

/**
 * 走活跃树并判格式。
 * @param {string} root checkout 根。
 * @returns {{ problems: string[], checked: number }}
 */
export function formatProblems(root) {
  const { notes } = walkAgentNoteTree(root)
  const active = notes.filter(note => !note.archived)
  const problems = []
  const texts = new Map(active.map(note => [note.file, readFileSync(join(root, note.file), 'utf8')]))
  // 同一交付面只能有一个 owner：判**全部** implemented（2026-11-30 退切片后不再有日期豁免）。
  // 之前只收新写 implemented 是为了不让存量把新 Note 判红而存量自己不被判——现在存量也被判，顾虑消失。
  const ownsOwners = new Map()
  const implemented = active.filter(note => note.lifecycle === 'implemented')
  const edgeChecked = implemented.length
  for (const note of implemented) {
    const { edges } = parseNoteEdges(texts.get(note.file) ?? '')
    if (edges.Owns === undefined) continue
    const owns = edgeValue(edges.Owns)
    const owners = ownsOwners.get(owns) ?? []
    owners.push(note.file)
    ownsOwners.set(owns, owners)
  }
  for (const note of active) {
    problems.push(...noteFormatProblems({
      file: note.file,
      text: texts.get(note.file) ?? '',
      date: note.date,
      lifecycle: note.lifecycle,
      root,
      ownsOwners,
    }))
  }
  return { problems, checked: active.length, edgeChecked }
}

export function run({ root, ok, fail }) {
  const { problems, checked, edgeChecked } = formatProblems(root)
  if (checked === 0) {
    fail('notes-format', '活跃 Note 0 篇——路径改名后门禁 ×0 静默通过是本门要防的假绿')
    return
  }
  if (problems.length > 0) {
    const head = problems.slice(0, 6).join('；')
    fail('notes-format', `${head}${problems.length > 6 ? ` …共 ${String(problems.length)} 处` : ''}`)
    return
  }
  // 三边覆盖全部 implemented 后，×0 只可能是「一篇 implemented 都没有」——fail-closed，防切片被加回来而不自知。
  if (edgeChecked === 0) {
    fail('notes-format', 'implemented Note 0 篇——三边判据 ×0 是假绿（日期切片被加回来了？）')
    return
  }
  ok(`notes-format ×${String(checked)}（头部语法 / 三边 ×${String(edgeChecked)} / 问题开头 / 必需节 / 备选必载）`)
}
