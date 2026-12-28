/**
 * 历史缺陷 → 具名守卫覆盖（生成物，2026-11-14）。
 *
 * 为什么：census 数「资产有多少」，guard-red-record 查「声称守卫 BUG 的 spec 有没有红配方」，
 * 但没有人回答「181 张已修卡里，哪些根本没有具名守卫」。没有这张账，资产杠杆只能靠感觉。
 *
 * 口径（保守下界）：`tests/` 下 `*.spec.ts(x)` / `tests/checks/*.test.ts` 的 `it/test/describe`
 * 标题里找 `BUG-<nnn>`，或 `checks/lib/bug-graduation.json` 里通过 validateGraduation 校验的
 * graduation 记录。两者都没有的守卫不计入；所以「无守卫」是**候选缺口**，不是「一定没测」。
 * 报告只做账，不自动判红（guard-red-record 才判红）。
 */
import { closeSync, existsSync, openSync, readdirSync, readFileSync, readSync } from 'node:fs'
import { join, relative } from 'node:path'
import { headingSections, parseFrontmatter } from '../core/repo-markdown.ts'
import {
  BUG_COVERAGE_RATCHET_SINCE,
  LEDGER_REL_PATH,
  bugIntervalsContain,
  compareBugIds,
  expandBugIntervals,
  formatBugId,
  readBacklogArchiveLedger,
} from './backlog-ledger.ts'

export interface FixedBugRecord {
  id: string
  opened: string
  slug: string
  title: string
  file: string
}

export interface BugCoverageRow extends FixedBugRecord {
  guards: string[]
}

/** 反查行：一个守卫资产（spec 文件）承接了哪些事故。 */
export interface GuardAssetRow {
  file: string
  bugs: string[]
}

export interface BugCoverageModel {
  rows: BugCoverageRow[]
  covered: BugCoverageRow[]
  uncovered: BugCoverageRow[]
  /** 守卫资产 → 事故（2026-12-09 A4；只做账，不阻塞）。 */
  byGuard: GuardAssetRow[]
  total: number
}

/**
 * 读**真已修**卡：id/opened/slug/title。
 *
 * 2026-11-22：`fixed_bugs/` 也住「撤回/非缺陷」卡（`status: 已结`，见该目录 AGENTS 与
 * notes/implemented/process/2026-11-22-retracted-bugs-in-fixed-bugs.md）——它们没有、也不该有修复守卫，
 * 所以这里按 `status === '已修'` 过滤：目录位置不再等于「需要具名守卫」（否则 BUG-288/140/150
 * 这类反证卡会凭空要求一份不存在的守卫）。
 * @param root - 仓库根。
 * @returns 真已修卡清单（按编号）。
 */
const HEAD_SCAN_BYTES = 2048

/** 仅读取卡头部前 2KB 解析 frontmatter 与一级标题；头部超出时按需回落整文件读取。 */
function readBugHead(filePath: string): string {
  const buf = Buffer.allocUnsafe(HEAD_SCAN_BYTES)
  const fd = openSync(filePath, 'r')
  let bytesRead = 0
  try {
    bytesRead = readSync(fd, buf, 0, HEAD_SCAN_BYTES, 0)
  } finally {
    closeSync(fd)
  }
  const head = buf.toString('utf8', 0, bytesRead)
  if (bytesRead < HEAD_SCAN_BYTES) return head
  const lastNewline = head.lastIndexOf('\n')
  const safeHead = lastNewline === -1 ? '' : head.slice(0, lastNewline)
  const fm = parseFrontmatter(safeHead)
  const hasH1 = headingSections(safeHead, { depth: 1 }).length > 0
  return fm.present && fm.error === undefined && hasH1 ? safeHead : readFileSync(filePath, 'utf8')
}

export function fixedBugs(root: string): FixedBugRecord[] {
  const dir = join(root, '_backlog/_archive/fixed_bugs')
  const bugs: FixedBugRecord[] = []
  const seenIds = new Set<string>()
  if (existsSync(dir)) {
    for (const name of readdirSync(dir)) {
      const match = /^BUG-(\d{3,})-(.+)\.md$/.exec(name)
      if (match === null) continue
      const id = String(Number(match[1])).padStart(3, '0')
      const slug = String(match[2])
      const text = readBugHead(join(dir, name))
      const fm = parseFrontmatter(text)
      if (fm.data?.status !== '已修') continue
      const rawOpened = fm.data.opened
      const opened = typeof rawOpened === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(rawOpened) ? rawOpened : '—'
      const title = headingSections(text, { depth: 1 })[0]?.rawTitle || name
      seenIds.add(id)
      bugs.push({ id, opened, slug, title, file: `_backlog/_archive/fixed_bugs/${name}` })
    }
  }
  const ledgerResult = readBacklogArchiveLedger(root)
  if (ledgerResult.exists && ledgerResult.problems.length > 0) {
    throw new Error(`ledger.json 无效，无法计算 BUG 覆盖：${ledgerResult.problems.join('; ')}`)
  }
  if (ledgerResult.ledger !== null) {
    for (const epoch of ledgerResult.ledger.epochs) {
      const nonFixed = new Set(epoch.nonFixedBugIds)
      for (const num of expandBugIntervals(epoch.bugIntervals)) {
        if (nonFixed.has(num)) continue
        const id = String(num).padStart(3, '0')
        if (seenIds.has(id)) continue
        seenIds.add(id)
        const opened = bugIntervalsContain(epoch.postRatchetBugIntervals, num) ? BUG_COVERAGE_RATCHET_SINCE : '—'
        bugs.push({
          id,
          opened,
          slug: `cold (${epoch.id})`,
          title: formatBugId(num),
          file: LEDGER_REL_PATH,
        })
      }
    }
  }
  return bugs.sort((a, b) => compareBugIds(a.id, b.id))
}

/** 收集 tests 下的 spec/checks 自测文件（相对路径）。 */
function testFiles(root: string): string[] {
  const out: string[] = []
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === 'node_modules' || entry.name === 'fixtures') continue
      const path = join(dir, entry.name)
      if (entry.isDirectory()) { walk(path); continue }
      if (/\.spec\.tsx?$/.test(entry.name) || entry.name.endsWith('.test.ts')) out.push(path)
    }
  }
  walk(join(root, 'tests'))
  return out
}

/** 从 openIndex 处的 `(` 找配对的 `)`（跳过字符串字面量）；找不到返回 -1。 */
function matchingParen(text: string, openIndex: number): number {
  let depth = 0
  let quote: string | null = null
  for (let i = openIndex; i < text.length; i += 1) {
    const ch = text[i] ?? ''
    if (quote !== null) {
      if (ch === '\\') { i += 1; continue }
      if (ch === quote) quote = null
      continue
    }
    if (ch === "'" || ch === '"' || ch === '`') { quote = ch; continue }
    if (ch === '(') depth += 1
    else if (ch === ')') {
      depth -= 1
      if (depth === 0) return i
    }
  }
  return -1
}

/** 该行前缀是否落在字符串/模板字面量里（奇数次引号 = 是）——跳过 fixture 字符串里的假 `it(`。 */
function insideStringLiteral(prefix: string): boolean {
  let quotes = 0
  let escaped = false
  for (const ch of prefix) {
    if (escaped) { escaped = false; continue }
    if (ch === '\\') { escaped = true; continue }
    if (ch === "'" || ch === '"' || ch === '`') quotes += 1
  }
  return quotes % 2 === 1
}

/** 取调用第一个实参（标题）：字符串字面量原样；非字面量则读到顶层 `,` / `)`。 */
function firstArgumentTitle(text: string, openIndex: number): string {
  let i = openIndex + 1
  while (i < text.length && /\s/.test(text[i] ?? '')) i += 1
  const quote = text[i]
  if (quote === "'" || quote === '"' || quote === '`') {
    let out = ''
    for (i += 1; i < text.length; i += 1) {
      const ch = text[i] ?? ''
      if (ch === '\\') { out += text[i + 1] ?? ''; i += 1; continue }
      if (ch === quote) break
      out += ch
    }
    return out
  }
  let out = ''
  let depth = 0
  for (; i < text.length; i += 1) {
    const ch = text[i] ?? ''
    if (ch === '(' || ch === '[' || ch === '{') depth += 1
    else if (ch === ')' || ch === ']' || ch === '}') {
      if (depth === 0) break
      depth -= 1
    }
    if (ch === ',' && depth === 0) break
    out += ch
  }
  return out
}

/**
 * 具名守卫：it/test/describe 调用里的 BUG-nnn → 去重排序后的守卫文件路径（不锁 `:line` 防尾税）。
 * BUG-895：标题可跨行（`it(\n 'BUG-121 …'`），`.each(...)` 的参数可含嵌套括号（`cases.map(c => c)`）——
 * 不能按单行正则扫；这里用括号配平 + 第一个实参（标题）判。
 */
export function bugGuards(root: string): Map<string, string[]> {
  const byId = new Map<string, Set<string>>()
  for (const path of testFiles(root)) {
    const rel = relative(root, path)
    const text = readFileSync(path, 'utf8')
    const lines = text.split('\n')
    let lineStart = 0
    for (const line of lines) {
      if (!/^\s*(?:\/\/|\*)/.test(line)) {
        const callRe = /\b(?:it|test|describe)\b/g
        for (let match = callRe.exec(line); match !== null; match = callRe.exec(line)) {
          if (insideStringLiteral(line.slice(0, match.index))) continue
          let cursor = lineStart + match.index + match[0].length
          // 跳过可嵌套的 .each(...) 链（括号配平）
          let ok = true
          for (;;) {
            const rest = text.slice(cursor)
            const each = /^\s*\.each\s*\(/.exec(rest)
            if (each === null) break
            const open = cursor + each[0].length - 1
            const close = matchingParen(text, open)
            if (close === -1) { ok = false; break }
            cursor = close + 1
          }
          if (!ok) continue
          const paren = /^\s*\(/.exec(text.slice(cursor))
          if (paren === null) continue
          const open = cursor + paren[0].length - 1
          const title = firstArgumentTitle(text, open)
          for (const idMatch of title.matchAll(/BUG-(\d{3,})(?!\d)/g)) {
            const id = String(Number(idMatch[1])).padStart(3, '0')
            let files = byId.get(id)
            if (files === undefined) {
              files = new Set<string>()
              byId.set(id, files)
            }
            files.add(rel)
          }
        }
      }
      lineStart += line.length + 1
    }
  }
  const guards = new Map<string, string[]>()
  for (const [id, files] of byId) {
    guards.set(id, [...files].sort())
  }
  return guards
}

export interface BugGraduationEntry {
  readonly bug: string
  readonly test: string
  readonly testTitle: string
  readonly kind: string
  readonly proof: string
}

export const BUG_GRADUATION_REL = 'checks/lib/bug-graduation.json'

/** 读毕业账本并校验条目形状；语义判据见 validateGraduation（coverageReport 与 guard-red-record 共用）。 */
export function readGraduation(root: string): { entries: readonly BugGraduationEntry[]; problems: string[] } {
  const path = join(root, BUG_GRADUATION_REL)
  if (!existsSync(path)) return { entries: [], problems: [] }
  let raw: unknown
  try {
    raw = JSON.parse(readFileSync(path, 'utf8'))
  } catch (error) {
    return { entries: [], problems: [`${BUG_GRADUATION_REL} 不可解析：${error instanceof Error ? error.message : String(error)}`] }
  }
  const record = raw as { schemaVersion?: unknown; entries?: unknown } | null
  if (record === null || typeof record !== 'object' || !Array.isArray(record.entries)) {
    return { entries: [], problems: [`${BUG_GRADUATION_REL} 缺 entries 数组`] }
  }
  if (record.schemaVersion !== 1) return { entries: [], problems: [`${BUG_GRADUATION_REL} schemaVersion 须为 1`] }
  const entries: BugGraduationEntry[] = []
  const problems: string[] = []
  for (const rawEntry of record.entries as unknown[]) {
    if (rawEntry === null || typeof rawEntry !== 'object' || Array.isArray(rawEntry)) {
      problems.push(`${BUG_GRADUATION_REL}：entry 必须是对象`)
      continue
    }
    const rec = rawEntry as Record<string, unknown>
    const fields = ['bug', 'test', 'testTitle', 'kind', 'proof'] as const
    const bad = fields.filter(key => typeof rec[key] !== 'string')
    if (bad.length > 0) {
      problems.push(`${BUG_GRADUATION_REL}：entry 缺字符串字段 ${bad.join(', ')}`)
      continue
    }
    entries.push({
      bug: rec.bug as string,
      test: rec.test as string,
      testTitle: rec.testTitle as string,
      kind: rec.kind as string,
      proof: rec.proof as string,
    })
  }
  return { entries, problems }
}

export function redRecordPattern(label: string): RegExp {
  return new RegExp(
    `^\\s*//\\s*负例留证\\s+\\d{4}-\\d{2}-\\d{2}：(?:[^\\n]*\\n(?:\\s*//[^\\n]*\\n)*\\s*//)?[^\\n]*${label}(?!\\d)`,
    'm',
  )
}

export interface GraduationValidation {
  readonly valid: readonly BugGraduationEntry[]
  readonly problems: readonly string[]
}

/** 单一机械覆盖谓词：graduation entry 必须通过全部判据才计入 covered（coverageReport 与 guard-red-record 共用）。 */
export function validateGraduation(root: string): GraduationValidation {
  const read = readGraduation(root)
  if (read.problems.length > 0) return { valid: [], problems: read.problems }
  if (read.entries.length === 0) return { valid: [], problems: [] }
  if (!existsSync(join(root, 'tests'))) {
    return { valid: [], problems: [`${BUG_GRADUATION_REL}：tests/ 不存在，graduation 无法校验`] }
  }
  const problems: string[] = []
  const valid: BugGraduationEntry[] = []
  const guards = bugGuards(root)
  const titlesByFile = testTitleIndex(root)
  let fixedIds: Set<string>
  try {
    fixedIds = new Set(fixedBugs(root).map(bug => bug.id))
  } catch (error) {
    return { valid: [], problems: [`${BUG_GRADUATION_REL}：无法读取已修卡（${error instanceof Error ? error.message : String(error)}）`] }
  }
  for (const entry of read.entries) {
    const m = /^BUG-(\d+)$/.exec(entry.bug)
    const num = m !== null ? Number(m[1]) : NaN
    if (!Number.isInteger(num)) {
      problems.push(`bug-graduation.json：${entry.bug} 不是合法 BUG 号`)
      continue
    }
    const id = String(num).padStart(3, '0')
    if (!fixedIds.has(id)) {
      problems.push(`bug-graduation.json：${entry.bug} 悬空（不在已修卡也不在 ledger）`)
      continue
    }
    if (!['property', 'deep-seam', 'architecture'].includes(entry.kind)) {
      problems.push(`bug-graduation.json：${entry.bug} kind 非法（${entry.kind}）`)
      continue
    }
    if (entry.proof.trim() === '') {
      problems.push(`bug-graduation.json：${entry.bug} proof 为空`)
      continue
    }
    if (!entry.test.startsWith('tests/') || entry.test.includes('..')) {
      problems.push(`bug-graduation.json：${entry.bug} test 必须在 tests/ 下（${entry.test}）`)
      continue
    }
    if ((guards.get(id) ?? []).length > 0) {
      problems.push(`bug-graduation.json：${entry.bug} 双通道（标题守卫 + graduation 同时存在）`)
      continue
    }
    const titles = titlesByFile.get(entry.test)
    if (titles === undefined || !titles.has(entry.testTitle)) {
      problems.push(`bug-graduation.json：${entry.bug} testTitle 不存在于 ${entry.test}`)
      continue
    }
    const text = readFileSync(join(root, entry.test), 'utf8')
    if (!redRecordPattern(entry.bug).test(text)) {
      problems.push(`bug-graduation.json：${entry.bug} 的 ${entry.test} 缺同款 // 负例留证 行`)
      continue
    }
    valid.push(entry)
  }
  return { valid, problems }
}

/** 所有 it/test/describe 的标题（相对路径 → 标题集合）；复用 bugGuards 的括号配平解析。 */
export function testTitleIndex(root: string): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>()
  for (const path of testFiles(root)) {
    const rel = relative(root, path)
    const text = readFileSync(path, 'utf8')
    const lines = text.split('\n')
    let lineStart = 0
    for (const line of lines) {
      if (!/^\s*(?:\/\/|\*)/.test(line)) {
        const callRe = /\b(?:it|test|describe)\b/g
        for (let match = callRe.exec(line); match !== null; match = callRe.exec(line)) {
          if (insideStringLiteral(line.slice(0, match.index))) continue
          let cursor = lineStart + match.index + match[0].length
          let ok = true
          for (;;) {
            const rest = text.slice(cursor)
            const each = /^\s*\.each\s*\(/.exec(rest)
            if (each === null) break
            const open = cursor + each[0].length - 1
            const close = matchingParen(text, open)
            if (close === -1) { ok = false; break }
            cursor = close + 1
          }
          if (!ok) continue
          const paren = /^\s*\(/.exec(text.slice(cursor))
          if (paren === null) continue
          const open = cursor + paren[0].length - 1
          const title = firstArgumentTitle(text, open)
          const set = out.get(rel) ?? new Set<string>()
          set.add(title)
          out.set(rel, set)
        }
      }
      lineStart += line.length + 1
    }
  }
  return out
}

/** 覆盖报告模型。 */
export function coverageReport(root: string): BugCoverageModel {
  const bugs = fixedBugs(root)
  const guards = bugGuards(root)
  const gradByBug = new Map<string, string[]>()
  for (const entry of validateGraduation(root).valid) {
    const m = /^BUG-(\d+)$/.exec(entry.bug)
    if (m === null) continue
    const id = String(Number(m[1])).padStart(3, '0')
    const list = gradByBug.get(id) ?? []
    list.push(entry.test)
    gradByBug.set(id, list)
  }
  const rows = bugs.map(bug => ({
    ...bug,
    guards: [...new Set([...(guards.get(bug.id) ?? []), ...(gradByBug.get(bug.id) ?? [])])],
  }))
  const covered = rows.filter(row => row.guards.length > 0)
  const uncovered = rows.filter(row => row.guards.length === 0)
  // 反查：守卫资产 → 事故集合（同一文件多条 BUG 标题只算一次）。
  const byGuardMap = new Map<string, Set<string>>()
  for (const row of covered) {
    for (const file of row.guards) {
      const set = byGuardMap.get(file) ?? new Set<string>()
      set.add(row.id)
      byGuardMap.set(file, set)
    }
  }
  const byGuard = [...byGuardMap.entries()]
    .map(([file, bugs]) => ({ file, bugs: [...bugs].sort(compareBugIds) }))
    .sort((a, b) => b.bugs.length - a.bugs.length || a.file.localeCompare(b.file))
  return { rows, covered, uncovered, byGuard, total: rows.length }
}

/** 渲染生成物。 */
export function renderCoverage(model: BugCoverageModel): string {
  const lines: string[] = []
  lines.push('# 历史缺陷 → 具名守卫覆盖（生成物，勿手改）')
  lines.push('')
  lines.push('> 生成 = `pnpm exec tsx tools/repo/bug-coverage.ts --write`；一致门 = `tests/repo/budget/bug-coverage.spec.ts`。')
  lines.push('> 口径 = `it/test/describe` 标题里的 `BUG-<NNN+>`，或 `checks/lib/bug-graduation.json` 里通过校验的 graduation 记录；两者都没有的守卫不计入——「无守卫」是候选缺口，不是「一定没测」。')
  lines.push('')
  lines.push('## 汇总')
  lines.push('')
  lines.push('| 指标 | 数量 |')
  lines.push('|---|---|')
  lines.push(`| 已修卡 | ${model.total} |`)
  lines.push(`| 有具名守卫 | ${model.covered.length} |`)
  lines.push(`| 无具名守卫 | ${model.uncovered.length} |`)
  lines.push(`| 覆盖率 | ${model.total === 0 ? '—' : `${((model.covered.length / model.total) * 100).toFixed(1)}%`} |`)
  lines.push('')
  lines.push('## 守卫 → 事故（反查，按承接事故数倒序）')
  lines.push('')
  lines.push('| 守卫资产 | 承接 BUG 数 | BUG |')
  lines.push('|---|---|---|')
  for (const guard of model.byGuard) {
    lines.push(`| ${guard.file} | ${guard.bugs.length} | ${guard.bugs.join('、')} |`)
  }
  lines.push('')
  lines.push('## 无具名守卫（候选缺口，按 opened 倒序）')
  lines.push('')
  lines.push('| BUG | opened | slug |')
  lines.push('|---|---|---|')
  for (const bug of [...model.uncovered].sort((a, b) => b.opened.localeCompare(a.opened) || compareBugIds(b.id, a.id))) {
    lines.push(`| ${bug.id} | ${bug.opened} | ${bug.slug} |`)
  }
  lines.push('')
  lines.push('## 有具名守卫')
  lines.push('')
  lines.push('| BUG | opened | 守卫 |')
  lines.push('|---|---|---|')
  for (const bug of model.covered) {
    lines.push(`| ${bug.id} | ${bug.opened} | ${bug.guards.join('；')} |`)
  }
  return `${lines.join('\n')}\n`
}
