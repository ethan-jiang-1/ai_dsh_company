// 状态：常驻（门禁模块，由 run-gates.ts 装配；跑法 = pnpm verify）
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { splitGfmTableCells } from '../../tools/lib/core/repo-markdown.ts'
import type { GateContext } from './lib/worktree-files.ts'

// ── 文档命令引用门（command-refs，2026-11-03 第六轮 D4）────────────────────────────
// 为什么：文档里的 `pnpm <script>` 与 `node <仓内路径>` 此前与实现**零机械联系**。实测：
//   ① 往 `docs/guides/orient.md` 加「`pnpm nonexistent-script`」→ `verify` 全绿；
//   ② 把 `package.json` 的 `orient` 改名 → `verify` 仍全绿（命令表却还在教旧名）。
//   `bare-path` 不认命令、`md-links` 不认代码块——命令漂移是 D4 里最安静的一条（D4-2）。
// 规则：活跃文档的**反引号片段与代码围栏**里的
//   `pnpm <token>`：token 必须是 package.json scripts 或 pnpm 内建命令；`pnpm run <x>` 校验 x；
//   `node|tsx <tools|checks|probes 路径>`：路径必须存在。
// 不查：`vendor/` 路径（DSH 上游自己的命令；本仓不拥有）、`dsh`/`npx`/`npm` 等其他启动器、
//   纯散文里的 "pnpm exit 0"（不在反引号/围栏里，不是命令引用）。
// 不查 notes/（2026-11-16 取证）：notes 是决策记忆，正文允许过去时（"当时的 `pnpm standalone`"）
//   与负例（"改坏成 `pnpm bundle-init` → 红"）——实测扩扫得 27 命中，全部是历史/负例/`pnpm vitest`
//   这类合法二进制快捷，无一真 stale（唯一像的两条是被否方案与被禁形状的原文）。可执行事实的家 =
//   docs/ + README + .agents/（本门覆盖）；notes 的路径类引用由 bare-path 门守。
// 2026-11-27（16 文件标准骨架）：升级为双向校验——不仅检验活跃文档里的 `pnpm <script>` 在
//   package.json 存在，还要求根 package.json 的每条 script 均在 `docs/reference/commands.md`
//   有记录（新加脚本漏记命令表即红），并纳入 `packages/company-pack/AGENTS.md` 与 `checks/AGENTS.md`。
// 负例留证 2026-11-03（实地造红→还原→绿）：① 在 `docs/orient.md` 加围栏 `pnpm nonexistent-script`
//   → `FAIL command-refs: docs/orient.md:N → pnpm nonexistent-script 不是本仓脚本…`；② 加
//   `` `node tools/nonexistent-tool.mjs` `` → `… node tools/nonexistent-tool.mjs 指向不存在的文件`。
//   两例还原即绿；把 package.json 的 orient 改名后本门在「pnpm orient」处红（同轮已验）。
// 负例留证 2026-11-27：在 `docs/reference/commands.md` 删掉 `pnpm gen:catalog` 行 →
//   `FAIL command-refs: package.json 脚本未登记在 docs/reference/commands.md：gen:catalog`；还原即绿。
// 负例留证 2026-11-29：活跃文档写入裸 `pnpm setup`（与 pnpm v11 内建命令同名而被遮蔽，不执行 scripts.setup）→
//   `FAIL command-refs: ... → pnpm setup 被 pnpm 内建命令遮蔽，必须写 pnpm run setup`；改回 `pnpm run setup` → 绿。
const PNPM_BUILTIN = new Set([
  'install', 'i', 'add', 'remove', 'rm', 'uninstall', 'update', 'up', 'upgrade', 'link',
  'unlink', 'import', 'rebuild', 'prune', 'exec', 'dlx', 'create', 'init', 'publish', 'pack', 'deploy', 'list', 'ls',
  'll', 'la', 'outdated', 'why', 'licenses', 'audit', 'bin', 'root', 'store', 'config', 'setup', 'help', 'env', 'node',
  'patch', 'patch-commit', 'patch-remove', 'server', 'fetch', 'install-test', 'dedupe', 'doctor', 'self-update',
])
/** 本仓文档会引用 DSH 源码树自己的脚本（不属于本仓 package.json）；只放行这两个已知上游命令。 */
const UPSTREAM_SCRIPTS = new Set(['gen-client-catalog', 'build'])

function activeDocs(root: string): string[] {
  const files = [
    'AGENTS.md', 'README.md', 'tests/README.md', 'checks/README.md', 'checks/AGENTS.md',
    'probes/README.md', 'tools/README.md',
    'packages/company-pack/README.md', 'packages/company-pack/AGENTS.md',
    'packages/company-pack/src/README.md',
  ]
  const walk = (rel: string): void => {
    const dir = join(root, rel)
    if (!existsSync(dir)) return
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const child = `${rel}/${entry.name}`
      if (entry.isDirectory()) walk(child)
      else if (entry.name.endsWith('.md')) files.push(child)
    }
  }
  walk('docs')
  // 2026-11-15：skills 是 live 指令（模型会照做），工具面重排后 close-out-definition 里一条旧
  // 发布检查命令就是这么漏掉的（verify 全绿、照做即 MODULE_NOT_FOUND）。
  walk('.agents')
  return files.filter(rel => existsSync(join(root, rel)))
}

/** 抽出「被当作命令的文本」：代码围栏整行 + 行内反引号片段（带行号）。 */
function commandSpans(text: string): Array<{ text: string; line: number }> {
  const spans: Array<{ text: string; line: number }> = []
  let fenced = false
  text.split('\n').forEach((line, index) => {
    if (/^\s*```/.test(line)) { fenced = !fenced; return }
    if (fenced) spans.push({ text: line, line: index + 1 })
    else for (const match of line.matchAll(/`([^`]+)`/g)) spans.push({ text: match[1] ?? '', line: index + 1 })
  })
  return spans
}

const SCRIPT_CMD_RE = new RegExp(
  String.raw`(?:^|[\s$;&|(])(?:node(?:\s+--import\s+tsx(?:\/esm)?)?|(?:pnpm\s+exec\s+)?tsx)\s+`
  + String.raw`((?:tools|checks|probes)\/[\w./-]+\.(?:mjs|ts))`,
  'g',
)

export function run({ root, ok, fail }: GateContext): void {
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { scripts?: Record<string, string> }
  const scripts = new Set(Object.keys(pkg.scripts ?? {}))
  const problems: string[] = []
  let checked = 0
  const commandsDocScripts = new Set<string>()
  for (const rel of activeDocs(root)) {
    for (const span of commandSpans(readFileSync(join(root, rel), 'utf8'))) {
      for (const match of span.text.matchAll(/(?:^|[\s$;&|(])pnpm\s+([a-z][\w:-]*)/g)) {
        const token = match[1] ?? ''
        checked++
        if (token === 'run') {
          const inner = /pnpm\s+run\s+([\w:-]+)/.exec(span.text)?.[1]
          if (inner !== undefined && !scripts.has(inner) && !UPSTREAM_SCRIPTS.has(inner)) {
            problems.push(`${rel}:${String(span.line)} → pnpm run ${inner} 不是本仓脚本（scripts: ${[...scripts].join(', ')}）`)
          } else if (rel === 'docs/reference/commands.md' && inner !== undefined) {
            commandsDocScripts.add(inner)
          }
          continue
        }
        if (rel === 'docs/reference/commands.md') commandsDocScripts.add(token)
        // 2026-11-29：脚本名与 pnpm 内建命令撞名（如 setup）时，裸写 `pnpm <name>` 会执行 pnpm 内建命令而非
        // package.json scripts（pnpm@11.28.5 实测 `pnpm setup` 写 PNPM_HOME），活跃文档必须显式写 `pnpm run <name>`。
        if (scripts.has(token) && PNPM_BUILTIN.has(token)) {
          problems.push(`${rel}:${String(span.line)} → pnpm ${token} 被 pnpm 内建命令遮蔽（不执行 scripts.${token}），必须写 pnpm run ${token}`)
          continue
        }
        if (PNPM_BUILTIN.has(token) || scripts.has(token) || UPSTREAM_SCRIPTS.has(token)) continue
        problems.push(`${rel}:${String(span.line)} → pnpm ${token} 不是本仓脚本（改脚本名/删除命令，或加到 package.json scripts）`)
      }
      for (const match of span.text.matchAll(SCRIPT_CMD_RE)) {
        checked++
        const path = match[1] ?? ''
        if (!existsSync(join(root, path))) {
          problems.push(`${rel}:${String(span.line)} → 脚本命令 ${path} 指向不存在的文件`)
        }
      }
    }
  }
  const commandsDocPath = join(root, 'docs/reference/commands.md')
  if (!existsSync(commandsDocPath)) {
    problems.push('docs/reference/commands.md 缺失——根 package.json 脚本须在命令参考表双向登记')
  } else {
    // 对 commands.md 表格首列做严格双向相等校验（不走 PNPM_BUILTIN / UPSTREAM_SCRIPTS 豁免，
    // 防止误把 pnpm build / pnpm pack 或已删除的 pnpm setup 留在“根 package.json 脚本全集”表里）。
    const tableScripts = new Set<string>()
    const commandsText = readFileSync(commandsDocPath, 'utf8')
    const lines = commandsText.split('\n')
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i] ?? ''
      if (!line.trim().startsWith('|')) continue
      const firstCell = splitGfmTableCells(line)[0] ?? ''
      const m = /`pnpm\s+(?:run\s+)?([a-z][\w:-]*)`/.exec(firstCell)
      if (!m) continue
      const scriptName = m[1] ?? ''
      tableScripts.add(scriptName)
      if (!scripts.has(scriptName)) {
        problems.push(`docs/reference/commands.md:${String(i + 1)} → 表格登记了非本仓 package.json 脚本：pnpm ${scriptName}`)
      }
    }
    const registered = tableScripts.size > 0 ? tableScripts : commandsDocScripts
    const missing = [...scripts].filter(name => !registered.has(name)).sort()
    if (missing.length > 0) {
      problems.push(`package.json 脚本未登记在 docs/reference/commands.md：${missing.join('、')}`)
    }
  }
  if (problems.length === 0) {
    ok(`command-refs ×${String(checked)}（文档命令存在 + docs/reference/commands.md 与 package.json ${String(scripts.size)} 条脚本双向对齐）`)
  } else {
    fail('command-refs', problems.join('；'))
  }
}
