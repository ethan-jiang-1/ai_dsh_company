// 状态：常驻
// 何时跑：改 content / preset / src 的政策数字、或新增公司层文件后；发布前。跑法 = pnpm verify。
//
// 一事实一个家：报价、预算、产能与政策阈值（百分比 / 美元 / 个数 / 折扣）只在
// `content/company/policy-lines.md` 出现。
// 为什么：2026-11-09 盘点实测毛利线有 8 个源文件 10 余处；2026-11-11 BUG-069 又发现
//   10% 服务信用藏在 charter 里、四条硬编码正则覆盖不到。判据改成**从 policy-lines 派生词表**，
//   新增一条政策数字不用再改门禁。
// 判据（双向）：
//   ① 负向：从 policy-lines 的 `- **Key**：...` 行抽出数字 token（%、$、个、折），除 policy-lines
//      外任何 content / presets / src 的 Markdown/代码出现同一 token → 红；
//   ② 正向：policy-lines 必须仍含四条核心线（删一条 = 公司没了签字线，也红）。
// 边界：只抓政策行里的数字 token；不算公式里的普通常数。`<待填>` 等占位没有数字，不参与。
// 负例留证 2026-11-11（实地造红→还原→绿）：把「毛利 < 30%」写回 charters/vp-eng.md → 红；
//   把 `10%` 写回 charters/cfo.md → 红；从 policy-lines 删「并行交付上限」→ 正向红；还原 → 绿。
// 2026-11-30（提示词面）：`content/**` 与 `presets/*/skills/**/SKILL.md` 禁 `notes/` 路径与 `Agent Note`——
//   它们逐字进 system prompt / 加载时进上下文，维护指针会污染模型可见面；`agent.cordis.yml` 的 YAML 注释
//   不进模型，放行。负例留证 2026-11-30（真树植入 `content/zz-note-leak.md` 写 `notes/implemented/...`）→
//   `FAIL content-single-home: …维护指针出现在模型可见面…`；删除 → `verify: ALL PASS`。
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { loadCordisYaml } from '../../tools/lib/core/repo-markdown.ts'
import type { GateContext } from './lib/worktree-files.ts'

const CONTENT = 'packages/company-pack/content'
const ALLOWED = 'company/policy-lines.md'
const CODE_ROOTS = ['packages/company-pack/src', 'packages/company-pack/presets']
const CODE_EXTS = /\.(?:ts|tsx|yml|md)$/
const REQUIRED = ['Gross margin floor', 'Discount floor', 'Fixed-spend co-sign line', 'Parallel delivery limit', 'Service credit']

/** 递归收集目录下的文本文件（相对路径）；`filter` 决定收哪些。 */
function textFiles(dir: string, filter: RegExp, prefix = ''): string[] {
  const out: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const rel = prefix === '' ? entry.name : `${prefix}/${entry.name}`
    if (entry.isDirectory()) out.push(...textFiles(join(dir, entry.name), filter, rel))
    else if (filter.test(entry.name)) out.push(rel)
  }
  return out
}

/** content 下的 Markdown（政策线扫描的主面）。 */
function markdownFiles(dir: string, prefix = ''): string[] {
  return textFiles(dir, /\.md$/, prefix)
}

/** 从 policy-lines 的 `- **Key**：...` 行抽出数字 token。 */
function policyTokens(text: string): Map<string, string> {
  const tokens = new Map<string, string>()
  for (const line of text.split('\n')) {
    const match = /^- \*\*(.+?)\*\*[：:](.+)$/.exec(line)
    if (match === null) continue
    const label = match[1] ?? ''
    let body = match[2] ?? ''
    // 区间先抽并从 body 删掉，避免端点又被单值计数一次。
    for (const range of [...body.matchAll(/(?<![\d.])(\d+(?:\.\d+)?)\s*[–—-]\s*(\d+(?:\.\d+)?)\s*%/g)]) {
      tokens.set(`${String(range[1])}-${String(range[2])}%`, label)
      body = body.replace(range[0], ' ')
    }
    for (const range of [...body.matchAll(/(?<![\d.])(\d+)\s*[–—-]\s*(\d+)\s*个/g)]) {
      tokens.set(`${String(range[1])}-${String(range[2])}个`, label)
      body = body.replace(range[0], ' ')
    }
    for (const matchPct of body.matchAll(/(?<![\d.])(\d+(?:\.\d+)?)\s*%/g)) tokens.set(`${String(matchPct[1])}%`, label)
    for (const matchUsd of body.matchAll(/\$\s*(\d[\d,]*)/g)) tokens.set(`$${String(matchUsd[1]).replace(/,/g, '')}`, label)
    for (const matchCount of body.matchAll(/(?<![\d.])(\d+)\s*个/g)) tokens.set(`${String(matchCount[1])}个`, label)
    for (const matchDiscount of body.matchAll(/(?<![\d.])(\d+)\s*折/g)) tokens.set(`${String(matchDiscount[1])}折`, label)
  }
  return tokens
}

const escapeRe = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** token → 可跨空格/破折号/千分位的匹配器。 */
function tokenRegex(token: string): RegExp | null {
  if (token.endsWith('%')) {
    const num = token.slice(0, -1)
    if (num.includes('-')) {
      const [low = '', high = ''] = num.split('-')
      return new RegExp(`(?<![\\d.])${escapeRe(low)}\\s*[–—-]\\s*${escapeRe(high)}\\s*%`, 'g')
    }
    return new RegExp(`(?<![\\d.])${escapeRe(num)}\\s*%`, 'g')
  }
  if (token.startsWith('$')) {
    const num = token.slice(1)
    const grouped = num.replace(/\B(?=(\d{3})+(?!\d))/g, ',?')
    return new RegExp(`\\$\\s*${grouped}(?![\\d,])`, 'g')
  }
  if (token.endsWith('折')) return new RegExp(`(?<![\\d.])${escapeRe(token.slice(0, -1))}\\s*折`, 'g')
  if (token.endsWith('个')) {
    const num = token.slice(0, -1)
    if (num.includes('-')) {
      const [low = '', high = ''] = num.split('-')
      return new RegExp(`(?<![\\d.])${escapeRe(low)}\\s*[–—-]\\s*${escapeRe(high)}\\s*个`, 'g')
    }
    return new RegExp(`(?<![\\d.])${escapeRe(num)}\\s*个`, 'g')
  }
  return null
}

function collectStrings(value: unknown): string[] {
  if (typeof value === 'string') return [value]
  if (Array.isArray(value)) return value.flatMap(collectStrings)
  if (value !== null && typeof value === 'object') return Object.values(value).flatMap(collectStrings)
  return []
}

export function run({ root, ok, fail }: GateContext): void {
  const content = join(root, CONTENT)
  if (!existsSync(content)) {
    fail('content-single-home', `content 目录不存在：${CONTENT}`)
    return
  }
  const allowedPath = join(content, ALLOWED)
  if (!existsSync(allowedPath)) {
    fail('content-single-home', `${CONTENT}/${ALLOWED} 缺失（政策线唯一家不在）`)
    return
  }
  const policyText = readFileSync(allowedPath, 'utf8')
  const tokens = policyTokens(policyText)
  const matchers: Array<{ token: string; label: string; re: RegExp }> = []
  for (const [token, label] of tokens.entries()) {
    const re = tokenRegex(token)
    if (re !== null) matchers.push({ token, label, re })
  }
  const problems: string[] = []
  if (matchers.length === 0) problems.push(`${CONTENT}/${ALLOWED} 没有可解析的政策数字（门禁无从扫）`)
  for (const key of REQUIRED) {
    const line = new RegExp(`^- \\*\\*${escapeRe(key)}\\*\\*[：:]`, 'm')
    if (!line.test(policyText)) problems.push(`${CONTENT}/${ALLOWED} 缺政策线「${key}」`)
  }

  const scan = (display: string, text: string): void => {
    for (const [index, line] of text.split('\n').entries()) {
      for (const { token, label, re } of matchers) {
        re.lastIndex = 0
        if (re.test(line)) {
          problems.push(`${display}:${String(index + 1)} 复述政策数字「${token}」——唯一家 = ${CONTENT}/${ALLOWED}「${label}」`)
        }
      }
    }
  }

  // 提示词面（2026-11-30 加）：content/** 与 presets/*/skills/**/SKILL.md 是模型可见面，
  // 不得出现维护指针（notes/ 路径或 Agent Note）。为什么：`readHandbook()` 把 content/AGENTS.md
  // 原样拼进 system prompt，SKILL.md 正文加载时进上下文；维护元数据会污染模型可见面。
  // 指针只许进 YAML 注释（不进字符串）或维护面（docs/、notes/、_backlog/）。
  const leak = /notes\/|Agent Note/
  const scanLeak = (display: string, text: string): void => {
    for (const [index, line] of text.split('\n').entries()) {
      if (leak.test(line)) {
        problems.push(
          `${display}:${String(index + 1)} 维护指针出现在模型可见面（content/ 或 persona/skill）——`
          + 'Note 写不变量、不写文案；指针只进 YAML 注释/维护面',
        )
      }
    }
  }

  const files = markdownFiles(content)
  for (const rel of files) {
    if (rel === ALLOWED) continue
    const text = readFileSync(join(content, rel), 'utf8')
    scan(`${CONTENT}/${rel}`, text)
    scanLeak(`${CONTENT}/${rel}`, text)
  }
  // content 的 JSON/YAML 文本也要扫泄漏（seed / delivery-rules）；政策数字仍只扫 Markdown。
  for (const rel of textFiles(content, /\.(?:json|ya?ml|txt)$/)) {
    scanLeak(`${CONTENT}/${rel}`, readFileSync(join(content, rel), 'utf8'))
  }
  for (const dir of CODE_ROOTS) {
    const abs = join(root, dir)
    if (!existsSync(abs)) continue
    for (const rel of textFiles(abs, CODE_EXTS)) {
      const text = readFileSync(join(abs, rel), 'utf8')
      scan(`${dir}/${rel}`, text)
      if (dir.endsWith('presets') && rel.includes('/skills/') && rel.endsWith('.md')) scanLeak(`${dir}/${rel}`, text)
      // persona `prefix:` 是 YAML **字符串值**，逐字进 prompt；解析后只扫字符串，YAML 注释不在值里。
      if (dir.endsWith('presets') && /\.(?:yml|yaml)$/.test(rel)) {
        try {
          for (const value of collectStrings(loadCordisYaml(text))) scanLeak(`${dir}/${rel}`, value)
        } catch (error: unknown) {
          problems.push(`${dir}/${rel} YAML 不可解析（无法检查模型可见字符串）：${String(error).split('\n')[0] ?? ''}`)
        }
      }
    }
  }
  if (problems.length === 0) {
    ok(`content-single-home（policy-lines ${String(tokens.size)} 个政策数字；${String(files.length)} 份 Markdown + 代码面零复述）`)
  } else {
    const suffix = problems.length > 8 ? ` …共 ${String(problems.length)} 处` : ''
    fail('content-single-home', `${problems.slice(0, 8).join('；')}${suffix}`)
  }
}
