// 「共享盘中的待核工作候选」扫描的纯逻辑（2026-09-26 立；实验 B 的仪器）。
// 为什么存在：独立评审指出"扫盘推待办"的三种误报（把已关闭动议的历史缺稿报成新待办 /
// 把已出首稿但仍有依赖的角色报成完成 / 漏掉互审、返工、取消、审批等不产生 drafts/<角色>.md 的任务）。
// 本模块实现**三条规则**供对照实验，判据与实现在这里单一来源；IO 与打分在 tools/archive/candidate-scan-eval.mjs。
//
// ⚠ 命名纪律（评审 §五 B 的零容忍条款）：未达判据前，输出只能叫「**待核工作候选**」，
// 不叫"我的待办"，不自动通知。候选项必须带「待核实」标记。

import { splitTableRow } from './markdown-table.mjs'
import { headingSections } from '../core/repo-markdown.mjs'

/**
 * 结构化 ASSIGN 行（R2/R3 用）。形状（一行一格，机器可读）：
 *   `ASSIGN｜T1｜vp-sales｜市场门证据｜deps: none｜status: todo`
 *   `ASSIGN｜T6｜coo｜审 VP-Sales 交付承诺｜deps: T1,T3｜status: todo`
 *   `ASSIGN｜T2｜vp-eng｜技术可行性｜deps: none｜status: cancelled`
 *   `ASSIGN｜T1｜vp-sales｜外部事实包｜deps: none｜status: pending-sources`
 *   `ASSIGN｜T1｜vp-sales｜市场门｜deps: none｜status: todo｜assumption: 待证（客户预算未核）`  ← 可选尾段
 * 状态枚举：todo / drafted / done / cancelled / pending-sources（事实阻塞闸门 2026-10-10 HITL：要外部正文
 * 而本部署读不到 ⇒ 该任务与其依赖链冻结——pending-sources 不算完成、不算依赖满足、盘上有稿也不解锁）。
 * 可选「假设」段（BUG-011 机械兜底，2026-10-11）：手册「指令与假设分离」要求未经证实的因果猜测
 * 要么标「待证」要么不发；本段给"标了没有"一个机器可读落点（只证标没标，不判假设真假）。
 */
export const ASSIGN_LINE = /^ASSIGN｜(T\d+)｜(vp-eng|vp-sales|coo|cfo|ceo|cmo)｜([^｜]*)｜deps: ([^｜]*)｜status: (todo|drafted|done|cancelled|pending-sources)(?:｜assumption: ([^｜]*))?/

/** 自然语言"点名"（R1 用）：任务书正文里出现 `角色 —` 或 `T<n> · 角色` 的地方。 */
export const MENTION = /^(?:###\s*)?(?:T\d+\s*·\s*|\*\*)?(VP-Eng|VP-Sales|COO|CFO|CEO|CMO|vp-eng|vp-sales|coo|cfo|ceo|cmo)\b/
const canon = (role) => role === null ? undefined : String(role).toLowerCase()

/**
 * @typedef {{ rule: string, role: string, why: string, needsVerify: boolean }} ScanR1Candidate
 * @typedef {{ rule: string, role: string, task: string, title: string, deps?: string[] | undefined, why: string, needsVerify: boolean, stale?: boolean | undefined, depByDisk?: boolean | undefined }} ScanTaskCandidate
 * @typedef {{ rule: string, role: string, task: string, title: string, missingDeps: string[], why: string, needsVerify: boolean }} ScanBlockedTask
 * @typedef {{ closed: boolean, candidates: ScanTaskCandidate[], blocked: ScanBlockedTask[] }} ScanR3Result
 */

/**
 * 解析任务书 → 结构化任务清单（R2/R3 的输入）。
 * @param {string} briefText
 * @returns {Array<{ id: string, role: string, title: string, deps: string[], status: string, assumption?: string }>}
 */
export function parseAssignments(briefText) {
  const out = []
  for (const line of briefText.split('\n')) {
    const m = ASSIGN_LINE.exec(line.trim())
    if (m === null) continue
    out.push({
      id: m[1], role: m[2], title: m[3],
      deps: m[4] === 'none' || m[4] === '' ? [] : m[4].split(/[,，、]/).map(s => s.trim()).filter(Boolean),   // 分隔符含中文顿号/全角逗号——r6 真实 CEO 产出用「、」（2026-10-06 case 14 spec 红证）
      status: m[5],
      // 缺段 = undefined（旧任务书不返工）；有段 = 该文本（含「待证」这类标记）
      ...(m[6] === undefined ? {} : { assumption: m[6] }),
    })
  }
  return out
}

/**
 * 自然语言点名（R1 的输入；已知会误报/漏报——这正是实验要量化的）。
 * @param {string} briefText
 * @returns {string[]}
 */
export function mentionedRoles(briefText) {
  const found = new Set()
  for (const line of briefText.split('\n')) {
    const m = MENTION.exec(line.trim())
    if (m !== null) found.add(canon(m[1]))
  }
  return [...found]
}

/**
 * R1 · 纯文件存在规则：任务书"点名"了角色 X，且 drafts 里没有 X 的稿 ⇒ 报候选。
 * 已知缺陷（评审 §三 L2）：不看动议状态、不看依赖、漏互审/返工/取消。
 * @param {string} briefText 任务书全文
 * @param {string[]} draftFiles 稿目录的文件名清单（如 ['cfo.md','coo-review.md']）
 * @returns {ScanR1Candidate[]}
 */
export function scanR1(briefText, draftFiles) {
  const roles = mentionedRoles(briefText)
  const have = new Set(draftFiles.map(f => f.replace(/\.md$/, '').replace(/-review$/, '')))
  return roles.filter(r => !have.has(r))
    .map(role => ({ rule: 'R1', role, why: `任务书点名 ${role}，drafts/ 无其稿`, needsVerify: true }))
}

/**
 * 角色 → 盘上是否已有其稿（<角色>.md 或 <角色>-review.md）——双源核对用。
 * @param {string} role
 * @param {string[]} draftFiles
 * @returns {boolean}
 */
export function roleHasDraft(role, draftFiles) {
  return draftFiles.some(f => f.replace(/\.md$/, '').replace(/-review$/, '') === role)
}

/**
 * R2 · 结构化 ASSIGN 行：按机器可读的 ASSIGN 行报"状态=todo"的任务（不看动议整体状态）。
 * 双源核对（2026-09-26 采纳结论的一部分）：状态行"待办"但该角色稿已在盘上 ⇒ 标 `stale: true`
 * （显示为「待核实」——稿与状态行矛盾，谁漂了待查，不直接当候选催人）。
 * @param {string} briefText
 * @param {string[]} [draftFiles]
 * @returns {ScanTaskCandidate[]}
 */
export function scanR2(briefText, draftFiles = []) {
  return parseAssignments(briefText)
    .filter(t => t.status === 'todo')
    .map(t => ({ rule: 'R2', role: t.role, task: t.id, title: t.title, deps: t.deps, why: `ASSIGN 行状态=todo`, needsVerify: true, stale: roleHasDraft(t.role, draftFiles) }))
}

/**
 * R3 · R2 + 动议状态：动议已关闭（final.md 在场）⇒ 不报新候选（历史缺稿不是新待办）；
 * 依赖未满足的任务 ⇒ 标"依赖未齐"而非直接候选。
 * @param {string} briefText
 * @param {string[]} draftFiles
 * @param {boolean} motionHasFinal 动议是否已有 final.md
 * @returns {ScanR3Result} 候选 + blocked（依赖未齐）两个清单
 */
export function scanR3(briefText, draftFiles, motionHasFinal) {
  if (motionHasFinal) return { candidates: [], blocked: [], closed: true }
  const tasks = parseAssignments(briefText)
  const done = new Set(tasks.filter(t => t.status === 'drafted' || t.status === 'done').map(t => t.id))
  const candidates = []
  const blocked = []
  for (const t of tasks) {
    if (t.status === 'pending-sources') {
      blocked.push({ rule: 'R3', role: t.role, task: t.id, title: t.title, missingDeps: [], why: '状态=pending-sources（事实阻塞闸门：外部事实未到位，不许标完成）', needsVerify: true })
      continue
    }
    if (t.status !== 'todo') continue
    const missing = t.deps.filter(d => !done.has(d))
    if (missing.length === 0) candidates.push({ rule: 'R3', role: t.role, task: t.id, title: t.title, why: '状态=todo且依赖已齐', needsVerify: true, stale: roleHasDraft(t.role, draftFiles) })
    else blocked.push({ rule: 'R3', role: t.role, task: t.id, title: t.title, missingDeps: missing, why: `依赖未齐：${missing.join(',')}`, needsVerify: true })
  }
  return { candidates, blocked, closed: false }
}

// ═══════════════ 金标准标注（实验 B 打分腿；纯逻辑，IO 在 tools/archive/candidate-scan-eval.mjs）═══════════════

/**
 * R2′ · 关闭检查（RFC scan-rule-iteration 2026-10-06）：final.md 在场即不报——修 R2 在
 * 已关闭动议上仍报 stale 候选（quote-z 真盘实证：全表零容忍「已关闭动议仍报」=7 的一部分）。
 * R2 原语义冻结作对照基线，本变体只加关闭门。
 * @param {string} briefText
 * @param {string[]} draftFiles
 * @param {boolean} motionHasFinal
 * @returns {ScanTaskCandidate[]}
 */
export function scanR2Closed(briefText, draftFiles, motionHasFinal) {
  if (motionHasFinal) return []
  return scanR2(briefText, draftFiles)
}

/**
 * R3′ · 双源依赖（RFC scan-rule-iteration 2026-10-06）：依赖完成 = ASSIGN 行状态完成 **或**
 * 依赖任务的角色稿在盘上。修 case 14 真实漂移形状（CEO 不回写状态行 ⇒ R3 把四个待核实任务
 * 沉入不可见 blocked）；**代价由 case 15 钉住**——返工与漂移文件层面同签名（状态待办+稿在场），
 * 盘上稿会在返工形状上假满足依赖。经盘上稿推断满足的候选带 `depByDisk: true` 且
 * `needsVerify` 恒真（降档显示，不升级为干净候选）。**pending-sources任务的盘上稿同样不满足依赖**
 * （事实没回来 ≠ 稿在盘上；2026-10-10 HITL 闸门同款语义）。
 * @param {string} briefText
 * @param {string[]} draftFiles
 * @param {boolean} motionHasFinal
 * @returns {ScanR3Result}
 */
export function scanR3Dual(briefText, draftFiles, motionHasFinal) {
  if (motionHasFinal) return { candidates: [], blocked: [], closed: true }
  const tasks = parseAssignments(briefText)
  const doneStatus = new Set(tasks.filter(t => t.status === 'drafted' || t.status === 'done').map(t => t.id))
  const diskDone = new Set(tasks.filter(t => t.status !== 'pending-sources' && roleHasDraft(t.role, draftFiles)).map(t => t.id))
  const candidates = []
  const blocked = []
  for (const t of tasks) {
    if (t.status === 'pending-sources') {
      blocked.push({ rule: 'R3′', role: t.role, task: t.id, title: t.title, missingDeps: [], why: '状态=pending-sources（事实阻塞闸门：外部事实未到位，不许标完成）', needsVerify: true })
      continue
    }
    if (t.status !== 'todo') continue
    const missing = t.deps.filter(d => !doneStatus.has(d))
    const byDisk = missing.filter(d => diskDone.has(d))
    const trulyMissing = missing.filter(d => !diskDone.has(d))
    if (trulyMissing.length === 0) {
      candidates.push({
        rule: 'R3′', role: t.role, task: t.id, title: t.title,
        why: byDisk.length > 0 ? '状态=todo且依赖由盘上稿推断满足（depByDisk）' : '状态=todo且依赖已齐',
        needsVerify: true, stale: roleHasDraft(t.role, draftFiles), depByDisk: byDisk.length > 0,
      })
    } else {
      blocked.push({ rule: 'R3′', role: t.role, task: t.id, title: t.title, missingDeps: trulyMissing, why: `依赖未齐：${trulyMissing.join(',')}`, needsVerify: true })
    }
  }
  return { candidates, blocked, closed: false }
}

/** 标注状态枚举（格式约定唯一见标注文件头部；改枚举要同步改约定）。 */
export const GOLD_STATUSES = ['待办', '阻塞', '待核实', '取消', '已出稿', '完成', '关闭']
/** 真候选 / 待核实 = 该显示（显示类别不同但都算"surfaced"）。 */
const goldPending = (s) => s === '待办' || s === '待核实'

/**
 * @typedef {{ id: string, kind: string, tasks: Array<{ role: string, task: string, status: string }>, closed: boolean, approvals: number, remind: string, zeroNote: string }} LabelRow
 * @typedef {{ tp: number, reported: number, falseImmediate: number, blockedAsCandidate: number, staleAsCandidate: number, miss: number, missWithDraft: number }} RuleMetric
 */

/**
 * 解析标注文件全文 → 行数组。格式约定唯一见标注文件头部（`；` 分隔条目；条目 = 角色·T号·状态·一句话）。
 * @param {string} text
 * @returns {LabelRow[]}
 */
export function parseLabelsText(text) {
  const rows = []
  // 节归属走 repo-markdown 单原语（顶层 ATX 标题；围栏/注释里的假标题不切节）。
  const KINDS = { 合成语料: 'synthetic', 真盘动议: 'real' }
  const labelLines = headingSections(text, { depth: 2 })
    .flatMap(sec => {
      const kind = KINDS[sec.title.slice(0, 4)]
      return kind === undefined ? [] : sec.structuralBody.split('\n').map(body => [kind, body])
    })
  for (const [section, line] of labelLines) {
    if (!line.trim().startsWith('|') || /\|-{2,}/.test(line)) continue
    const cells = splitTableRow(line)
    if (cells.length < 4 || !cells[0] || cells[0] === 'case' || cells[0] === 'slug') continue
    const tasks = []
    // 分隔符 = `；`，但描述文字里也可能出现 `；` ⇒ 碎片不以下一条的「角色·」开头时并回上一条
    const ENTRY_HEAD = /^(vp-eng|vp-sales|coo|cfo|ceo|cmo|——)·/
    const fragments = []
    for (const raw of cells[1].split('；')) {
      if (raw === '' || raw === '无') continue
      if (fragments.length > 0 && !ENTRY_HEAD.test(raw)) fragments[fragments.length - 1] += `；${raw}`
      else fragments.push(raw)
    }
    for (const entry of fragments) {
      const f = entry.split('·')
      if (f.length < 3) throw new Error(`标注条目缺字段：「${entry}」（${cells[0]}）`)
      const [role, task, status] = [f[0], f[1], f[2]]
      if (!GOLD_STATUSES.includes(status)) throw new Error(`状态非法：「${status}」（${cells[0]}：${entry}）`)
      tasks.push({ role, task, status })
    }
    const approvalMatch = /审批×(\d+)/.exec(cells[3])
    rows.push({
      id: cells[0], kind: section, tasks,
      closed: tasks.some(t => t.status === '关闭'),
      approvals: approvalMatch ? Number(approvalMatch[1]) : 0,
      remind: cells[2], zeroNote: cells[3],
    })
  }
  return rows
}

/**
 * 三规则 vs 金标准打分（纯逻辑）。判据 = 评审 §五 B：召回/精确/错误"已完成"/错误"需立即处理"
 * + 零容忍计数（审批漏报 / 取消误报与静默漏显示 / 阻塞漏显示 / 已关闭动议仍报）。
 * @param {LabelRow[]} rows parseLabelsText 的输出
 * @param {Map<string, { r1: ScanR1Candidate[], r2: ScanTaskCandidate[], r3: ScanR3Result, drafts: string[], r2c?: ScanTaskCandidate[] | undefined, r3d?: ScanR3Result | undefined }>} scans 同 id 的规则实跑结果与稿清单（IO 由调用方做）。
 *   r2c / r3d = 变体（scanR2Closed / scanR3Dual，RFC scan-rule-iteration）：**可选**——在场才计
 *   入 M.R2C / M.R3D 与零容忍 blockedMissR2C/R3D；缺省键零填充，R1/R2/R3 基线指标不受影响。
 * @returns {{
 *   M: { R1: RuleMetric, R2: RuleMetric, R3: RuleMetric, R2C: RuleMetric, R3D: RuleMetric },
 *   zeroTol: { approvalMiss: number, cancelReported: number, cancelSilent: number, blockedMissR1: number, blockedMissR2: number, blockedMissR3: number, blockedMissR2C: number, blockedMissR3D: number, closedButReported: number },
 *   details: Array<{ id: string, r1: ScanR1Candidate[], r2: ScanTaskCandidate[], r3: ScanR3Result, r2c?: ScanTaskCandidate[], r3d?: ScanR3Result, gold: LabelRow['tasks'], approvals: number }>,
 * }} M 按 R1（角色级）/R2/R3（任务级基线）/R2C/R3D（变体）累加
 */
export function scoreLabels(rows, scans) {
  function freshMetric() {
    return { tp: 0, reported: 0, falseImmediate: 0, blockedAsCandidate: 0, staleAsCandidate: 0, miss: 0, missWithDraft: 0 }
  }
  const M = { R1: freshMetric(), R2: freshMetric(), R3: freshMetric(), R2C: freshMetric(), R3D: freshMetric() }
  const zeroTol = { approvalMiss: 0, cancelReported: 0, cancelSilent: 0, blockedMissR1: 0, blockedMissR2: 0, blockedMissR3: 0, blockedMissR2C: 0, blockedMissR3D: 0, closedButReported: 0 }
  const details = []

  for (const row of rows) {
    const scan = scans.get(row.id)
    if (scan === undefined) throw new Error(`标注行没有对应的扫描结果：${row.id}`)
    const { r1, r2, r3, drafts, r2c, r3d } = scan

    const goldTasks = new Map(row.tasks.filter(t => t.status !== '关闭').map(t => [t.task, t]))
    const goldPendingRoles = new Set(row.tasks.filter(t => goldPending(t.status) && t.role !== '——').map(t => t.role))
    const goldBlockedRoles = new Set(row.tasks.filter(t => t.status === '阻塞' && t.role !== '——').map(t => t.role))
    const roleHasDraft = (r) => drafts.some(f => f.replace(/\.md$/, '').replace(/-review$/, '') === r)

    // R1：角色级
    for (const c of r1) {
      M.R1.reported++
      if (goldPendingRoles.has(c.role)) M.R1.tp++
      else if (goldBlockedRoles.has(c.role)) M.R1.blockedAsCandidate++
      else { M.R1.falseImmediate++; if (row.closed) zeroTol.closedButReported++ }
    }
    for (const role of goldPendingRoles) {
      if (!r1.some(c => c.role === role)) {
        M.R1.miss++
        if (roleHasDraft(role)) M.R1.missWithDraft++
      }
    }

    // R2 / R3（基线）+ 变体（R2′=r2c / R3′=r3d.candidates——在场才计；键缺省零填充）
    const taskRules = [['R2', r2], ['R3', r3.candidates]]
    if (r2c !== undefined) taskRules.push(['R2C', r2c])
    if (r3d !== undefined) taskRules.push(['R3D', r3d.candidates])
    for (const [rule, reports] of taskRules) {
      for (const t of reports) {
        M[rule].reported++
        const gold = goldTasks.get(t.task)
        if (gold !== undefined && goldPending(gold.status)) {
          M[rule].tp++
          // 显示类别错误：待核实（稿与状态行矛盾）被当**候选**报出 ⇒ 人会去"立即处理"一件没核实的事
          if (gold.status === '待核实') M[rule].staleAsCandidate++
        }
        else if (gold !== undefined && gold.status === '阻塞') M[rule].blockedAsCandidate++
        else if (gold !== undefined && gold.status === '取消') { M[rule].falseImmediate++; zeroTol.cancelReported++ }
        else { M[rule].falseImmediate++; if (row.closed) zeroTol.closedButReported++ }
      }
      for (const [id, gold] of goldTasks) {
        if (!goldPending(gold.status)) continue
        if (!reports.some(t => t.task === id)) {
          M[rule].miss++
          if (gold.role !== '——' && roleHasDraft(gold.role)) M[rule].missWithDraft++
        }
      }
    }

    // 取消：静默漏显示（规则无"取消"通道 ⇒ 已取消事项在人视角不可见——评审零容忍口径，按全局计）
    zeroTol.cancelSilent += row.tasks.filter(t => t.status === '取消').length

    // 阻塞漏显示：**逐规则记账**（盲审 2026-09-26：此前只查 R3 ⇒ R1/R2 的结构性盲区只有碰巧才被计）
    // - R1 角色级：该角色的阻塞活一整条不可见（角色不在候选里）
    // - R2 任务级：报"状态=待办"的派活行（阻塞若报出 = blockedAsCandidate，可见只是类别错）；无行 ⇒ 不可见
    // - R3 任务级：候选与"依赖未齐"两处都无 ⇒ 不可见（原逻辑）
    for (const gold of row.tasks.filter(t => t.status === '阻塞')) {
      if (gold.role !== '——' && !r1.some(c => c.role === gold.role)) zeroTol.blockedMissR1++
      if (gold.task !== '——' && !r2.some(c => c.task === gold.task)) zeroTol.blockedMissR2++
      if (gold.task !== '——' && !r3.blocked.some(b => b.task === gold.task) && !r3.candidates.some(c => c.task === gold.task)) zeroTol.blockedMissR3++
      if (gold.task !== '——' && r2c !== undefined && !r2c.some(c => c.task === gold.task)) zeroTol.blockedMissR2C++
      if (gold.task !== '——' && r3d !== undefined && !r3d.blocked.some(b => b.task === gold.task) && !r3d.candidates.some(c => c.task === gold.task)) zeroTol.blockedMissR3D++
    }

    // 审批：三条规则结构性看不见 ⇒ 全部计漏报（零容忍）
    zeroTol.approvalMiss += row.approvals

    details.push({ id: row.id, r1, r2, r3, ...(r2c !== undefined ? { r2c } : {}), ...(r3d !== undefined ? { r3d } : {}), gold: row.tasks, approvals: row.approvals })
  }
  return { M, zeroTol, details }
}
