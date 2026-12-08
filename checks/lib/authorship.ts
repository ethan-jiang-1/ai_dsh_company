// 署名核对的纯逻辑（2026-09-26 立；IO 在 checks/audit/authorship-audit.ts）。
// 为什么抽出来：判据本身值得单测（三档 + 文件名归属不判红），而完整审计要读会话日志（有 DSH_HOME
// 依赖、秒级），不进 `pnpm test` ⇒ 纯逻辑放这里，keyless 可测。
import { COMPANY_ROLE_IDS } from '../../tools/lib/company/company-roles.ts'
import { unknownText } from '../../tools/lib/core/window-contract.ts'

export interface CitedDraftVersion {
  draft: string
  cited: number
}

export interface VersionCrossCheckRow {
  draft: string
  cited: number
  current: number | undefined
  stale: boolean
}

export interface AuthorshipClassification {
  level: 'match' | 'reclaimed' | 'fail' | 'unsigned-mismatch' | 'unsigned' | 'unknown'
  claimed: string | undefined
  byName: string | undefined
  writer: string | null
  writerRaw: string | null
}

export interface BashWriteSuspect {
  seq: number
  sessionId: string
  slug?: string
  excerpt: string
}

/** canonical 稿首署名行：`By: <role>｜Version vN｜Brief = <path>`；仍认旧 `出稿：` 形状。 */
export const SIG = /(?:By:|出稿[:：])\s*(?:(VP-Eng|VP-Sales|COO|CFO|CEO|CMO)|(vp-eng|vp-sales|coo|cfo|ceo|cmo))/

/** 复核收回署名的更正行。 */
export const RECLAIM = /本稿由\s*(vp-eng|vp-sales|coo|cfo|ceo|cmo)\s*根会话复核并署名/

/** 文件名里的名义角色（`<角色>.md` / `<角色>-review.md`）。 */
export function nominalRoleOf(fileName: string): string | undefined {
  const stem = fileName.replace(/\.md$/, '').replace(/-review$/, '')
  return COMPANY_ROLE_IDS.includes(stem) ? stem : undefined
}

/**
 * 写入者 preset → 基础角色（**只抹掉团队实例后缀**，BUG-018，2026-10-16）。
 *
 * 为什么需要：团队插件给同角色的第 2、3 个成员发的 preset 带实例后缀（`coo-2` / `vp-eng-3`），
 * 这些 id 不在 `packages/company-pack/presets/` 的六个 preset 里。署名行写的是角色名
 * （`出稿：coo`），而写入者归属在「队友会话 → 成员名」映射缺失时会回落到 preset 原文 ⇒
 * 精确字符串相等把**同一角色的两个实例**判成「署名不实」（真盘实测 10 条假阳性）。
 *
 * ⚠ 规范化**只作用在实例后缀这一维**：比较仍要求角色相等 ⇒ `vp-eng-2` 写 `coo` 稿照旧判红
 * （守卫断言见 tests/tools/authorship.spec.ts「规范化只抹实例后缀，不吞跨角色差异」）。
 * @param preset - 会话的 agentPreset（或任意字符串）。
 * @returns 去掉 `<角色>-<数字>` 后缀的 preset；不含实例后缀时原样返回。
 */
export function baseRoleOf(preset: string): string {
  for (const id of COMPANY_ROLE_IDS) {
    if (new RegExp(`^${id}-\\d+$`).test(preset)) return id
  }
  return preset
}

/** 稿首署名行里的当前版号（`Version v<N>`；仍认旧 `版本 v<N>`）；无版号行 = undefined。 */
export const DRAFT_VERSION = /(?:Version|版本)\s*v(\d+)/

export function currentVersionOf(body: string): number | undefined {
  const m = DRAFT_VERSION.exec(body)
  return m === null ? undefined : Number(m[1])
}

/**
 * final 对稿版号的引用抽取（R0-3 版本一致交叉核对的引用半边）。
 * 认 quote-z-2026 盘上的两种真实形状（粗体/括号噪声容忍，同一行 60 字符内配对）：
 *   ① 引用行：`drafts/cfo.md`（T1，**本定稿以 v2 为准**）
 *   ② 审批记录表：**`deliverables/<slug>/drafts/cfo.md` v2**
 * 同一稿被引多次（含不同版号）逐条保留——冲突引用本身就是要暴露的事实。
 * @returns draft = `drafts/<name>.md`（相对该 slug 目录）。
 */
export function citedVersionsOf(finalBody: string): CitedDraftVersion[] {
  const CITE = /`((?:deliverables\/[\w.-]+\/)?drafts\/[\w.-]+\.md)`[^`\n]{0,60}?v(\d+)/g
  const out: CitedDraftVersion[] = []
  for (const m of finalBody.matchAll(CITE)) {
    const rawPath = String(m[1])
    const tail = rawPath.slice(rawPath.lastIndexOf('drafts/'))
    out.push({ draft: tail, cited: Number(m[2]) })
  }
  return out
}

/**
 * 版本一致交叉核对（R0-3；quote-z-2026 失败模式的仪器化：双签锚 v2、盘面已 v3）。
 * 危险方向双向判红：引用版号 ≠ 稿面当前版号 ⇒ final 的依据无法按所引版号在盘上复核。
 * 稿面无版号行（历史稿）⇒ 观察不判红（同署名档的「证据不可考不判红」精神）。
 */
export function crossCheckVersions(finalBody: string, currentByDraft: ReadonlyMap<string, number | undefined>): VersionCrossCheckRow[] {
  return citedVersionsOf(finalBody).map(({ draft, cited }) => {
    const current = currentByDraft.get(draft)
    return { draft, cited, current, stale: current !== undefined && current !== cited }
  })
}

/**
 * 判档：一份稿的署名情况 vs 实际写入者。
 * @param body 稿全文（抽署名/更正行用）。
 * @param fileName 稿文件名（抽名义归属用）。
 * @param writerPreset 实际写入该文件的会话的 agentPreset；null = 不可考。
 * @returns 返回的 `writer` = **基础角色**（`coo-2` → `coo`，BUG-018 起）；`writerRaw` = 原始 preset。
 */
export function classifyAuthorship(body: string, fileName: string, writerPreset: string | null): AuthorshipClassification {
  const sig = SIG.exec(body)
  const reclaim = RECLAIM.exec(body)
  const claimed = sig === null ? undefined : String(sig[1] ?? sig[2]).toLowerCase()
  const byName = nominalRoleOf(fileName)
  // writer = 基础角色（判档与显示都用它）；writerRaw = 原始 preset（保留实例信息，如 coo-2）。
  const writer = writerPreset === null ? null : baseRoleOf(writerPreset)
  const writerRaw = writerPreset
  if (claimed === undefined) {
    return writer !== null && byName !== undefined && byName !== writer
      ? { level: 'unsigned-mismatch', claimed: undefined, byName, writer, writerRaw }
      : { level: 'unsigned', claimed: undefined, byName, writer, writerRaw }
  }
  if (writer === null) return { level: 'unknown', claimed, byName, writer: null, writerRaw }
  if (claimed === writer) return { level: 'match', claimed, byName, writer, writerRaw }
  if (reclaim !== null && String(reclaim[1]).toLowerCase() === claimed) {
    return { level: 'reclaimed', claimed, byName, writer, writerRaw }
  }
  return { level: 'fail', claimed, byName, writer, writerRaw }
}

const BASH_DELIVERABLE_PATH_RE = /deliverables(?:-archive)?\/|\bdrafts\/|\bfinal\.md\b/
const BASH_WRITE_OP_RE = new RegExp(
  '(?:>>?|<<|\\|\\s*tee\\b|sed\\s+-i|perl\\s+-i|\\bmv\\s|\\bcp\\s|writeFileSync|writeAtomic'
  + '|\\.write_text\\(|\\bopen\\s*\\(|\\bpython[23]?\\b|\\bnode\\b)',
  'i',
)

/**
 * 识别通过 `bash` 工具写/改交付物路径的嫌疑调用（BUG-422：authorship-audit 此前仅看 write/edit，
 * 对通过 heredoc / python / node 重定向写稿或 final.md 的会话盲视）。
 */
export function bashWriteSuspectsOf(logText: string, sessionId = ''): BashWriteSuspect[] {
  const suspects: BashWriteSuspect[] = []
  let seq = 0
  for (const line of logText.split('\n')) {
    if (line === '') continue
    let record: { type?: unknown; data?: { name?: unknown; arguments?: unknown } | null }
    try { record = JSON.parse(line) as typeof record } catch { continue }
    if (record.type !== 'tool/call') continue
    const data = record.data ?? {}
    if (data.name !== 'bash') continue
    seq += 1
    let args: unknown = data.arguments
    if (typeof args === 'string') { try { args = JSON.parse(args) } catch { continue } }
    if (args === null || typeof args !== 'object') continue
    const cmd = unknownText((args as { command?: unknown }).command)
    if (cmd === '') continue
    if (BASH_DELIVERABLE_PATH_RE.test(cmd) && BASH_WRITE_OP_RE.test(cmd)) {
      const slugMatch = /deliverables(?:-archive)?\/([a-z0-9][a-z0-9-]*)\//.exec(cmd)
      const slug = slugMatch === null ? undefined : String(slugMatch[1]).replace(/^\d{4}-\d{2}-\d{2}-/, '')
      suspects.push({
        seq,
        sessionId,
        ...(slug === undefined ? {} : { slug }),
        excerpt: cmd.replace(/\s+/g, ' ').trim().slice(0, 140),
      })
    }
  }
  return suspects
}
