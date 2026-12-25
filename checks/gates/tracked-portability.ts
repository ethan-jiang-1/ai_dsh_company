// 状态：常驻（门禁模块，由 run-gates.ts 装配；跑法 = pnpm verify）
// 何时跑：pnpm verify（每次）；新增活动文档/脚本/路径，或改 .gitattributes/换行策略后。
// 为什么：开源/多环境不是“大家机器一样”——活动 tracked 面里的绝对 home 路径、CRLF、大小写冲突、
// macOS 专属命令会在一台机器上绿、另一台上红。规则唯一家 = docs/contracts/repo-hygiene.md §四。
// 负例留证 2026-10-25：`docs/zz-portability.md` 写 `/Users/someone/tmp` → 红（点名 file:line）；
// 删除 → 绿。删 .gitattributes → 红；还原 → 绿。
// 负例留证 2026-11-10（误报收紧）：`docs/guides/quality-loop.md` 尾部加一行 `/Users/bowhead/probe-abs/`
// → 红（点名 `quality-loop.md:88`）；`git checkout HEAD --` 还原 → 绿（×784）。
// 同轮反证「相对路径不再误红」：`tests/fixtures/methods/home/company/methods/` 三处（guide / Note / spec）
// 在收紧前连报 3 处假红，收紧后仍绿而真绝对路径仍红——两者都是本次实跑，不是推测。
// 负例留证 2026-11-11（untracked 漏扫）：新建 untracked `docs/zz-untracked-portability.md` 写
// `/Users/bowhead/...` → 修前 verify 全绿、commit 后才红；本门改扫 tracked + untracked 非 ignored 后，
// 未 commit 也直接红（点名文件:行），删除即绿。
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, statSync, type Stats } from 'node:fs'
import { join } from 'node:path'
import { inlineExemptionValues } from '../../tools/lib/core/inline-exemption-registry.ts'
import { indexFiles, worktreeFiles, type GateContext } from './lib/worktree-files.ts'

const MAX_BYTES = 2 * 1024 * 1024
// 「绝对」是这条规则的判据（规则唯一家 = docs/contracts/repo-hygiene.md §四.2），所以起点必须是真路径根：
// 行首，或紧跟在一个不可能构成路径段边界的字符之后（空格/引号/括号/等号/反引号/`:` 之外的标点）。
// 反例（2026-11-10 实证）：`tests/fixtures/methods/home/company/methods/` 这类**仓库内相对路径**
// 里字面目录名 `home` 曾被当成 Linux 家目录根，连报 3 处误红——相对路径永远不该命中。
// 前置 `(?<![\w.~/\\-])` 排除前面紧贴路径字符的情形（`a/home/x`、`.home/x`、`../home/x`）。
const HOME_PATH_RE = /(?<![\w.~/\\-])\/(?:Users|home)\/[A-Za-z0-9][A-Za-z0-9._-]*\//g
const MACOS_ONLY_RE_A = /\bsed -i\b|\bstat -f\b|\bdate -j\b|\bxargs -r\b|\bgrep -P\b|\brealpath \b/
const MACOS_ONLY_RE_B = /\bopen -a\b|\bpbcopy\b|\bpbpaste\b|security find-generic-password/
const hasMacosOnlyCmd = (line: string): boolean => MACOS_ONLY_RE_A.test(line) || MACOS_ONLY_RE_B.test(line)
const SELF = 'checks/gates/tracked-portability.ts'
const ALLOW_PREFIXES = inlineExemptionValues('trackedPortabilityAllowPrefixes')
/** 合成 fixture 里允许的占位用户名（不是真实机器）。 */
const ALLOW_PATH_RE = /^\/Users\/someone\//

function isPortabilityScript(rel: string): boolean {
  return rel.endsWith('.sh') || (/\.(?:mjs|ts)$/.test(rel) && !rel.endsWith('.d.ts') && /^(run|tools|checks)\//.test(rel))
}

export function run({ root, ok, fail }: GateContext): void {
  const problems: string[] = []
  const gitattributes = join(root, '.gitattributes')
  if (!existsSync(gitattributes)) {
    problems.push('.gitattributes 缺失——跨环境行尾/二进制标记没有唯一家')
  } else if (!/^\* text=auto eol=lf$/m.test(readFileSync(gitattributes, 'utf8'))) {
    problems.push('.gitattributes 缺 `* text=auto eol=lf`（跨环境 LF 基线）')
  }

  const files = worktreeFiles(root)
  const tracked = new Set(indexFiles(root))
  const lower = new Map<string, string>()
  for (const rel of files) {
    const key = rel.toLowerCase()
    const existing = lower.get(key)
    if (existing !== undefined) problems.push(`大小写冲突（macOS 不敏感 / Linux 敏感）：${existing} ↔ ${rel}`)
    else lower.set(key, rel)
  }

  const eol = execFileSync('git', ['ls-files', '--eol'], { cwd: root, encoding: 'utf8' })
  for (const line of eol.split('\n')) {
    if (/\bi\/crlf\b|\bw\/crlf\b/.test(line)) problems.push(`CRLF 入库：${line.slice(line.indexOf('\t') + 1)}`)
  }

  let scanned = 0
  for (const rel of files) {
    if (rel === SELF) continue // 本文件头注必须写出被禁形状（负例留证）；否则自己判自己
    if (rel.startsWith('vendor/') || ALLOW_PREFIXES.some(prefix => rel.startsWith(prefix))) continue
    const abs = join(root, rel)
    let stat: Stats
    try { stat = statSync(abs) } catch { continue }
    if (!stat.isFile() || stat.size > MAX_BYTES) continue
    const buffer = readFileSync(abs)
    if (buffer.includes(0)) continue
    scanned++
    const text = buffer.toString('utf8')
    if (!tracked.has(rel) && text.includes('\r\n')) problems.push(`${rel} CRLF（untracked 也应 LF）`)
    const lines = text.split('\n')
    for (let index = 0; index < lines.length; index++) {
      const line = lines[index] ?? ''
      for (const match of line.matchAll(HOME_PATH_RE)) {
        if (rel.startsWith('tests/') && ALLOW_PATH_RE.test(match[0])) continue
        problems.push(`${rel}:${String(index + 1)} 绝对 home 路径（活动面应使用相对路径/环境变量）`)
      }
      if (isPortabilityScript(rel) && hasMacosOnlyCmd(line)) {
        problems.push(`${rel}:${String(index + 1)} macOS 专属命令（用 Node API 或 POSIX 等价写法）`)
      }
    }
  }

  if (scanned === 0 && problems.length === 0) {
    problems.push('tracked-portability 扫描文本文件数为 0（空集不得假绿）')
  }
  if (problems.length === 0) {
    ok(`tracked-portability ×${String(scanned)}（working-tree tracked + untracked 非 ignored；LF/无 home 路径/无大小写冲突/无 macOS 专属命令）`)
  } else {
    fail('tracked-portability', problems.slice(0, 12).join('；') + (problems.length > 12 ? '；…' : ''))
  }
}
