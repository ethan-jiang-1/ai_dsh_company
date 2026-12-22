// 状态：常驻（门禁模块，由 run-gates.ts 装配；跑法 = pnpm verify）
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, posix } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { sectionStructuralText } from '../../packages/company-pack/src/lib/docs/markdown-shape-core.ts'
import { parseFrontmatter } from '../../tools/lib/core/repo-markdown.ts'
import { unknownText } from '../../tools/lib/core/window-contract.ts'
import {
  hashSourceFiles,
  isCommitAncestorOfHead,
  readArchiveCache,
  readCleanArchiveSnapshot,
  sha256Text,
  writeArchiveCache,
} from './lib/archive-cache.ts'
import type { GateContext } from './lib/worktree-files.ts'

// ── 修复证据门（fix-evidence，2026-11-14 立）──────────────────────────────────────
// 触发事故（用户亲述）：让 agent 批修一批缺陷，它只把卡的状态翻了、`git mv` 进已修区，**仓库一行没变**。
// 这是「落地语义」同一类病（2026-11-13 Note）在缺陷轨的复发：`## 已修判定` 只写「修成什么算修好」，
// `guard-red-record` 只要求声称守卫事故的 spec 交出红配方——两者都不证明「真的修了、红绿真跑过」。
// 归档 = 缺陷卡最后一次可验证点，所以在这里把「修 = 系统面变更 + 红→绿 + 可对账的提交」变成机械判据。
//
// 判据（前向生效：`opened` ≥ 2026-11-14 的已修卡；存量不追补）：
//   ① 有非空 `## 修复证据` 节，含 `- 改动面：` / `- 红：` / `- 绿：` / `- 提交：commit <sha>`。
//   ② 浅克隆（`git rev-parse --is-shallow-repository` = true）且 sha 不可达时，跳过提交解析并走 `WARN fix-evidence-shallow`
//      进入 verify 汇总告警（宿主无 `warn` 时 fail-closed 拒当通过）。
// 负例留证 2026-12-09（A3）/ 2026-12-13（S2）：在 `_backlog/_archive/fixed_bugs/` 放一张无 `## 修复证据` 卡 →
//   `FAIL fix-evidence: … 缺「## 修复证据」（已修卡必须给改动面/红/绿/提交…）`；浅克隆无 `warn` 时 fail-closed、有 `warn` 时告警。
// 负例留证 2026-12-20（4 位编号）：`BUG-1000-four-digit.md` 此前被 `\d{3}` 静默跳过，改为 `\d{3,}` 后红/绿双证（`tests/checks/fix-evidence.test.ts`）。
const EFFECTIVE = '2026-11-14'
const CARD = /^BUG-\d{3,}-.*\.md$/
const EVIDENCE_HEADING = '修复证据'
/** 不允许充当「系统面」的路径前缀：卡、决策记忆、vendor 钉树。 */
const NOT_SURFACE = ['_backlog/', 'notes/', 'vendor/']

function frontmatter(text: string): Record<string, string> {
  const parsed = parseFrontmatter(text)
  if (!parsed.present || parsed.data === null) return {}
  const fields: Record<string, string> = {}
  for (const [key, value] of Object.entries(parsed.data)) {
    if (value === null || value === undefined) continue
    fields[key] = value instanceof Date ? value.toISOString().slice(0, 10) : unknownText(value).trim()
  }
  return fields
}

function section(text: string, heading: string): string | undefined {
  return sectionStructuralText(text, heading)
}

function field(text: string, label: string): string | undefined {
  const match = new RegExp(`^-\\s*${label}：\\s*(.*)$`, 'm').exec(text)
  return match?.[1]?.trim()
}

function commands(text: string | undefined): string[] {
  if (text === undefined) return []
  return [...text.matchAll(/`([^`]+)`/g)]
    .map(match => (match[1] ?? '').trim())
    .filter(token => /^(?:pnpm|node|npx|tsx|vitest|sh|git)\s/.test(token))
}

const VALUE_FLAGS = {
  pnpm: new Set(['--filter', '-F', '--dir', '-C', '--prefix']),
  node: new Set(['--import', '-r', '--require', '--loader', '--experimental-loader']),
  npx: new Set(['--package', '-p']),
  vitest: new Set(['--config', '-c', '--root', '--dir', '-t', '--testNamePattern']),
}
/** 证据命令允许的入口面：测试/门禁/工具/运行脚本；任意配置文件不算证据。 */
const EVIDENCE_SURFACE = /^(?:tests|checks|tools)\//
const SCRIPT_FILE = /\.(?:mjs|js|ts|tsx|sh)$/
/** BUG-873 / BUG-995：按可执行名分域拦截内联求值/打印/帮助类 flag（避免误伤 vitest -c / npx -p）。 */
const HELP_VERSION_FLAG = /^(?:--help|-h|--version|-v|-V)$/
const NODE_INLINE_FLAG = /^(?:-e.*|--eval(?:=.*)?|-p.*|--print(?:=.*)?|--check)$/
const SHELL_BINS = new Set(['sh', 'bash', 'zsh', 'dash'])

function hasDisallowedFlag(bin: string, restTokens: readonly string[]): string | undefined {
  for (const token of restTokens) {
    if (HELP_VERSION_FLAG.test(token)) return token
    if ((bin === 'node' || bin === 'tsx') && NODE_INLINE_FLAG.test(token)) return token
    if (SHELL_BINS.has(bin)) {
      if (token === '--command' || token.startsWith('--command=')) return token
      // BUG-1055: catch combined POSIX short flags containing `c` (e.g. -ec, -lc, -xc, -c).
      if (/^-[A-Za-z]*c[A-Za-z]*$/.test(token)) return token
    }
  }
  return undefined
}

function normalizeRelPath(raw: string): string {
  return posix.normalize(raw.replace(/\\/g, '/')).replace(/^\.\//, '')
}

/** 取出位置参数（跳过选项；带值选项连同值一起跳过）。 */
function positionals(tokens: readonly string[], valueFlags: ReadonlySet<string>): string[] {
  const out: string[] = []
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index] ?? ''
    if (token.startsWith('-')) {
      if (valueFlags.has(token)) index += 1
      continue
    }
    out.push(token)
  }
  return out
}

function commandProblem(
  root: string,
  command: string,
  scriptsCache: { scripts?: Record<string, string>; bins?: Set<string>; diskTargets?: Set<string> },
  historicalSha?: string,
  historicalUnreachable = false,
): string | undefined {
  const targetExists = (rel: string): boolean => {
    if (existsSync(join(root, rel))) {
      scriptsCache.diskTargets?.add(rel)
      return true
    }
    if (rel.endsWith('.mjs')) {
      const tsRel = `${rel.slice(0, -4)}.ts`
      if (existsSync(join(root, tsRel))) {
        scriptsCache.diskTargets?.add(tsRel)
        return true
      }
    }
    if (historicalSha !== undefined && git(root, ['cat-file', '-e', `${historicalSha}:${rel}`]) !== undefined) {
      return true
    }
    return historicalUnreachable
  }
  const tokens = command.split(/\s+/).filter(Boolean)
  const bin = tokens[0] ?? ''
  if (bin === 'pnpm') {
    const args = positionals(tokens.slice(1), VALUE_FLAGS.pnpm)
    let scripts = scriptsCache.scripts
    if (scripts === undefined) {
      try {
        const parsedPkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { scripts?: Record<string, string> }
        scripts = parsedPkg.scripts ?? {}
        scriptsCache.scripts = scripts
      } catch {
        return 'package.json 不可读'
      }
    }
    const validateEvidenceArgs = (rest: readonly string[]): string | undefined => {
      for (const rawTarget of rest) {
        const target = normalizeRelPath(rawTarget)
        if (!target.includes('/') && !SCRIPT_FILE.test(target)) continue
        if (!targetExists(target)) return `证据命令目标不存在：${rawTarget}`
        if (!SCRIPT_FILE.test(target)) return `证据命令目标须是脚本文件：${rawTarget}`
        if (!EVIDENCE_SURFACE.test(target)) return `证据命令目标须在 tests/checks/tools 面：${rawTarget}`
      }
      return undefined
    }
    if (args[0] === 'exec') {
      const name = args[1]
      if (name === undefined) return 'pnpm exec 缺可执行名'
      scriptsCache.bins?.add(name)
      if (!existsSync(join(root, 'node_modules/.bin', name))) return `本地没有可执行 ${name}`
      // BUG-873 / BUG-995 / BUG-1055：检查 exec 前后的 help/version 与内联求值参数。
      const nameIdx = tokens.indexOf(name)
      const badBefore = hasDisallowedFlag('pnpm', tokens.slice(1, nameIdx))
      const afterTokens = tokens.slice(nameIdx + 1)
      const badAfter = hasDisallowedFlag(name, afterTokens)
      const badFlag = badBefore ?? badAfter
      if (badFlag !== undefined) {
        return `pnpm exec 内联求值/帮助参数不算可复跑证据（${name} ${badFlag}）：写成脚本文件`
      }
      const execTargets = name === 'vitest'
        ? positionals(afterTokens, VALUE_FLAGS.vitest)
        : name === 'node' || name === 'tsx'
          ? positionals(afterTokens, VALUE_FLAGS.node)
          : args.slice(2)
      return validateEvidenceArgs(execTargets)
    }
    const script = args[0] === 'run' ? args[1] : args[0]
    if (script === undefined) return '缺脚本名'
    if (typeof scripts[script] !== 'string') return `pnpm 没有脚本 ${script}`
    const scriptBadFlag = hasDisallowedFlag('pnpm', tokens.slice(1))
    if (scriptBadFlag !== undefined) {
      return `pnpm 脚本带帮助/版本参数不算可复跑证据（${script} ${scriptBadFlag}）`
    }
    return validateEvidenceArgs(args.slice(args[0] === 'run' ? 2 : 1))
  }
  if (bin === 'node' || bin === 'tsx') {
    const badFlag = hasDisallowedFlag(bin, tokens.slice(1))
    if (badFlag !== undefined) {
      return `${bin} 内联求值/帮助参数不算可复跑证据（${badFlag}）：写成脚本文件`
    }
    const rawTarget = positionals(tokens.slice(1), VALUE_FLAGS.node)[0]
    if (rawTarget === undefined) return `${bin} 缺入口文件`
    const target = normalizeRelPath(rawTarget)
    if (!targetExists(target)) return `${bin} 目标不存在：${rawTarget}`
    if (!SCRIPT_FILE.test(target)) return `${bin} 目标须是脚本文件：${rawTarget}`
    if (!EVIDENCE_SURFACE.test(target)) return `${bin} 目标须在 tests/checks/tools 面：${rawTarget}（任意文件不算证据）`
    return undefined
  }
  if (bin === 'npx' || bin === 'vitest') {
    const args = bin === 'npx' ? positionals(tokens.slice(1), VALUE_FLAGS.npx) : positionals(tokens.slice(1), VALUE_FLAGS.vitest)
    const name = bin === 'npx' ? args[0] : 'vitest'
    if (name === undefined) return '缺可执行名'
    scriptsCache.bins?.add(name)
    if (!existsSync(join(root, 'node_modules/.bin', name))) return `本地没有可执行 ${name}`
    const badBefore = bin === 'npx' ? hasDisallowedFlag('npx', tokens.slice(1, tokens.indexOf(name))) : undefined
    const badAfter = hasDisallowedFlag(name, tokens.slice(bin === 'npx' ? tokens.indexOf(name) + 1 : 1))
    const badFlag = badBefore ?? badAfter
    if (badFlag !== undefined) {
      return `${bin} 内联求值/帮助参数不算可复跑证据（${name} ${badFlag}）：写成脚本文件`
    }
    for (const rawToken of bin === 'npx' ? args.slice(1) : args) {
      const token = normalizeRelPath(rawToken)
      const looksRepoPath = /^(?:tests|checks|tools|packages|probes|docs|snapshots)\//.test(rawToken)
        || /^(?:tests|checks|tools|packages|probes|docs|snapshots)\//.test(token)
        || rawToken.includes('/')
      if (looksRepoPath && (token === '..' || token.startsWith('../'))) {
        return `命令引用的路径越界：${rawToken}`
      }
      if (looksRepoPath) {
        if (!targetExists(token)) return `命令引用的路径不存在：${rawToken}`
        if ((bin === 'vitest' || name === 'vitest') && !EVIDENCE_SURFACE.test(token)) {
          return `vitest 命令目标须在 tests/checks/tools 面：${rawToken}`
        }
      }
    }
    return undefined
  }
  if (bin === 'sh') {
    const badFlag = hasDisallowedFlag('sh', tokens.slice(1))
    if (badFlag !== undefined) return `sh ${badFlag} 是内联脚本或帮助参数，不算可复跑证据（写成脚本文件）`
    const rawTarget = positionals(tokens.slice(1), new Set())[0]
    if (rawTarget === undefined) return 'sh 缺脚本'
    const target = normalizeRelPath(rawTarget)
    if (!targetExists(target)) return `sh 脚本不存在：${rawTarget}`
    if (!SCRIPT_FILE.test(target)) return `sh 脚本须是脚本文件：${rawTarget}`
    if (!EVIDENCE_SURFACE.test(target)) return `sh 脚本须在 tests/checks/tools 面：${rawTarget}`
    return undefined
  }
  if (bin === 'git') return 'git 子命令不产生红→绿（改用测试命令）'
  return `未知命令前缀：${bin}`
}

function git(root: string, args: readonly string[]): string | undefined {
  const result = spawnSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  return result.status === 0 ? result.stdout.trim() : undefined
}

const COMMIT_HEADER_MARKER = '__FIX_EV_COMMIT__'

interface AncestorCommit {
  fullSha: string
  date: string
  files: string[]
}

function buildAncestorIndex(root: string): Map<string, AncestorCommit[]> {
  const raw = git(root, ['-c', 'core.quotepath=false', 'log', `--format=${COMMIT_HEADER_MARKER}%H\t%cs`, '--name-only', 'HEAD'])
  if (raw === undefined) return new Map()
  const byPrefix = new Map<string, AncestorCommit[]>()
  let current: AncestorCommit | null = null
  for (const line of raw.split('\n')) {
    if (line.startsWith(COMMIT_HEADER_MARKER)) {
      const [fullSha = '', date = ''] = line.slice(COMMIT_HEADER_MARKER.length).split('\t')
      current = { fullSha, date, files: [] }
      const prefix = fullSha.slice(0, 7)
      let bucket = byPrefix.get(prefix)
      if (bucket === undefined) {
        bucket = []
        byPrefix.set(prefix, bucket)
      }
      bucket.push(current)
      continue
    }
    if (current !== null && line !== '') current.files.push(line)
  }
  return byPrefix
}

function lookupAncestor(index: Map<string, AncestorCommit[]>, sha: string): AncestorCommit | undefined {
  const bucket = index.get(sha.slice(0, 7))
  if (bucket === undefined) return undefined
  const matched = bucket.filter(entry => entry.fullSha.startsWith(sha))
  return matched.length === 1 ? matched[0] : undefined
}

interface EvidenceScanState {
  problems: string[]
  shallowSkipped: number
  gitAvailable: boolean
  isShallow: boolean
  ancestors: Map<string, AncestorCommit[]>
  scriptsCache: { scripts?: Record<string, string>; bins: Set<string>; diskTargets: Set<string> }
}

const FIX_EVIDENCE_CACHE_VERSION = 2
const FIX_EVIDENCE_WATCH_DIRS = ['_backlog/_archive/fixed_bugs'] as const
const FIX_EVIDENCE_CODE_FILES = [
  fileURLToPath(import.meta.url),
  fileURLToPath(new URL('./lib/archive-cache.ts', import.meta.url)),
  fileURLToPath(new URL('../../tools/lib/core/markdown-links.ts', import.meta.url)),
  fileURLToPath(new URL('../../tools/lib/core/repo-markdown.ts', import.meta.url)),
  fileURLToPath(new URL('../../tools/lib/core/repository-layout.ts', import.meta.url)),
  fileURLToPath(new URL('../../packages/company-pack/src/lib/docs/markdown-shape-core.ts', import.meta.url)),
  fileURLToPath(new URL('../../tools/lib/core/window-contract.ts', import.meta.url)),
] as const

interface FixEvidenceCacheEntry {
  readonly headSha: string
  readonly packageScriptsHash: string
  readonly checkedBins: readonly string[]
  readonly checkedTargets: readonly string[]
  readonly checkedCount: number
}

function parseFixEvidenceCache(raw: Record<string, unknown> | undefined): FixEvidenceCacheEntry | undefined {
  if (raw === undefined) return undefined
  if (typeof raw.headSha !== 'string' || typeof raw.packageScriptsHash !== 'string' || typeof raw.checkedCount !== 'number') {
    return undefined
  }
  if (!Array.isArray(raw.checkedBins) || !raw.checkedBins.every((b): b is string => typeof b === 'string')) {
    return undefined
  }
  if (!Array.isArray(raw.checkedTargets) || !raw.checkedTargets.every((t): t is string => typeof t === 'string')) {
    return undefined
  }
  return {
    headSha: raw.headSha,
    packageScriptsHash: raw.packageScriptsHash,
    checkedBins: raw.checkedBins,
    checkedTargets: raw.checkedTargets,
    checkedCount: raw.checkedCount,
  }
}

function readScriptsHash(root: string): string | undefined {
  try {
    const parsedPkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { scripts?: Record<string, string> }
    return sha256Text(JSON.stringify(parsedPkg.scripts ?? {}))
  } catch {
    return undefined
  }
}

function checkCard(root: string, rel: string, text: string, state: EvidenceScanState): void {
  const meta = frontmatter(text)
  const evidence = section(text, EVIDENCE_HEADING)
  if (evidence === undefined) {
    state.problems.push(`${rel} 缺「## 修复证据」（已修卡必须给改动面/红/绿/提交——翻状态 + git mv 不算修复）`)
    return
  }
  const surfaces = [...(field(evidence, '改动面') ?? '').matchAll(/`([^`]+)`/g)].map(match => match[1] ?? '')
  if (surfaces.length === 0) state.problems.push(`${rel} 的 \`- 改动面：\` 缺反引号路径`)
  for (const rawPath of surfaces) {
    const path = normalizeRelPath(rawPath)
    if (NOT_SURFACE.some(prefix => path.startsWith(prefix))) {
      state.problems.push(`${rel} 的改动面 ${rawPath} 只指向卡/笔记/vendor（不算系统面改动）`)
      continue
    }
  }
  const red = field(evidence, '红')
  const green = field(evidence, '绿')
  if (red === undefined || red === '') state.problems.push(`${rel} 缺 \`- 红：\`（还原什么 → 哪条断言红）`)
  if (green === undefined || green === '') state.problems.push(`${rel} 缺 \`- 绿：\`（接回什么 → 哪条断言绿）`)
  const redCommands = commands(red)
  const greenCommands = commands(green)
  if (red !== undefined && red !== '' && redCommands.length === 0) {
    state.problems.push(`${rel} 的 \`- 红：\` 必须点名一条可执行命令（反引号里的 pnpm/node/npx/tsx/vitest/sh/git）`)
  }
  if (green !== undefined && green !== '' && greenCommands.length === 0) {
    state.problems.push(`${rel} 的 \`- 绿：\` 必须点名一条可执行命令（反引号里的 pnpm/node/npx/tsx/vitest/sh/git）`)
  }
  if (redCommands.length > 0 && greenCommands.length > 0 && !redCommands.some(command => greenCommands.includes(command))) {
    state.problems.push(`${rel} 的红/绿没有同一条命令（红→绿必须用同一条命令复跑：红=${redCommands.join(' / ')}；绿=${greenCommands.join(' / ')}）`)
  }
  const commitField = field(evidence, '提交')
  const sha = commitField === undefined ? undefined : /^commit\s+([0-9a-f]{7,40})$/.exec(commitField)?.[1]
  let verifiedSha: string | undefined
  let cached: AncestorCommit | undefined
  let commitMissingInShallow = false
  if (sha !== undefined && state.gitAvailable) {
    cached = lookupAncestor(state.ancestors, sha)
    if (cached !== undefined) {
      verifiedSha = cached.fullSha
    } else if (git(root, ['cat-file', '-e', `${sha}^{commit}`]) === undefined) {
      commitMissingInShallow = state.isShallow
    } else if (git(root, ['merge-base', '--is-ancestor', sha, 'HEAD']) !== undefined) {
      verifiedSha = sha
    }
  }
  const historicalUnreachable = sha !== undefined && (!state.gitAvailable || commitMissingInShallow)
  for (const command of new Set([...redCommands, ...greenCommands])) {
    const problem = commandProblem(root, command, state.scriptsCache, verifiedSha, historicalUnreachable)
    if (problem !== undefined) state.problems.push(`${rel} 的红/绿命令不可执行（${command}）：${problem}`)
  }
  if (sha === undefined) {
    state.problems.push(`${rel} 缺 \`- 提交：commit <sha>\`（红→绿发生在哪次提交）`)
    return
  }
  if (!state.gitAvailable) { state.shallowSkipped += 1; return }
  let date: string | undefined
  let changed: string[]
  if (cached !== undefined) {
    date = cached.date
    // merge 提交在 git log --name-only 下 files 可能为空，按需回落一次 git show 保持严格等价。
    changed = cached.files.length > 0
      ? cached.files
      : (git(root, ['-c', 'core.quotepath=false', 'show', '--name-only', '--format=', sha]) ?? '').split('\n').filter(Boolean)
  } else {
    const exists = git(root, ['cat-file', '-e', `${sha}^{commit}`])
    if (exists === undefined) {
      if (git(root, ['rev-parse', '--is-shallow-repository']) === 'true') { state.shallowSkipped += 1; return }
      state.problems.push(`${rel} 的提交 ${sha} 不存在（证据必须对到真实提交）`)
      return
    }
    if (git(root, ['merge-base', '--is-ancestor', sha, 'HEAD']) === undefined) {
      state.problems.push(`${rel} 的提交 ${sha} 不在 HEAD 历史上（证据必须能在当前分支复算）`)
      return
    }
    date = git(root, ['show', '-s', '--format=%cs', sha])
    changed = (git(root, ['-c', 'core.quotepath=false', 'show', '--name-only', '--format=', sha]) ?? '').split('\n').filter(Boolean)
  }
  const opened = meta.opened ?? ''
  if (date !== undefined && opened !== '' && date < opened) {
    state.problems.push(`${rel} 的提交 ${sha}（${date}）早于发现日期 ${opened}（修复应在发现之后）`)
  }
  const hit = surfaces.some((rawPath) => {
    const norm = normalizeRelPath(rawPath).replace(/\/$/, '')
    return changed.some(file => file === norm || file.startsWith(`${norm}/`))
  })
  if (surfaces.length > 0 && !hit) {
    state.problems.push(`${rel} 的提交 ${sha} 没有改到改动面里的任何路径（卡上证据与提交对不上）`)
  }
}

export function run({ root, ok, fail, warn, noCache = false }: GateContext): void {
  const dir = join(root, '_backlog/_archive/fixed_bugs')
  if (!existsSync(dir)) {
    fail('fix-evidence', '缺失 _backlog/_archive/fixed_bugs/（已修卡的家；门禁没有对象 ≠ 通过）')
    return
  }
  const codeHash = noCache ? undefined : hashSourceFiles(FIX_EVIDENCE_CODE_FILES)
  const scriptsHash = noCache ? undefined : readScriptsHash(root)
  const snapshot = noCache || codeHash === undefined
    ? undefined
    : readCleanArchiveSnapshot(root, FIX_EVIDENCE_WATCH_DIRS)
  if (!noCache && snapshot !== undefined && codeHash !== undefined && scriptsHash !== undefined) {
    const cached = parseFixEvidenceCache(
      readArchiveCache(root, 'fix-evidence', FIX_EVIDENCE_CACHE_VERSION, snapshot, codeHash),
    )
    const binsOk = cached !== undefined
      && cached.checkedBins.every(bin => existsSync(join(root, 'node_modules/.bin', bin)))
    const targetsOk = cached !== undefined
      && cached.checkedTargets.every(rel => existsSync(join(root, rel)))
    const headOk = cached !== undefined
      && (cached.headSha === snapshot.headSha || isCommitAncestorOfHead(root, cached.headSha))
    if (cached !== undefined && cached.packageScriptsHash === scriptsHash && binsOk && targetsOk && headOk) {
      ok(`fix-evidence ×${String(cached.checkedCount)} 张新已修卡（改动面真实 + 红/绿齐 + 证据提交改到改动面）`)
      return
    }
  }

  const gitAvailable = git(root, ['rev-parse', '--is-inside-work-tree']) !== undefined
  const state: EvidenceScanState = {
    problems: [],
    shallowSkipped: 0,
    gitAvailable,
    isShallow: gitAvailable && git(root, ['rev-parse', '--is-shallow-repository']) === 'true',
    ancestors: gitAvailable ? buildAncestorIndex(root) : new Map<string, AncestorCommit[]>(),
    scriptsCache: { bins: new Set<string>(), diskTargets: new Set<string>() },
  }
  let checked = 0
  for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (!entry.isFile() || !CARD.test(entry.name)) continue
    const rel = `_backlog/_archive/fixed_bugs/${entry.name}`
    const text = readFileSync(join(dir, entry.name), 'utf8')
    const meta = frontmatter(text)
    if (meta.status !== '已修') continue
    if (meta.opened === undefined || meta.opened.trim() === '') {
      checked += 1
      state.problems.push(`${rel} 缺 opened 日期（无法判断是否豁免 fix-evidence）`)
      continue
    }
    if (meta.opened < EFFECTIVE) continue
    checked += 1
    checkCard(root, rel, text, state)
  }
  const skipped = state.shallowSkipped > 0 ? `；浅克隆/无 git：${String(state.shallowSkipped)} 张跳过提交解析` : ''
  if (state.problems.length === 0) {
    if (state.shallowSkipped > 0) {
      const detail = `浅克隆/无 git 跳过 ${String(state.shallowSkipped)} 张已修卡的提交解析（全历史覆盖请用 fetch-depth: 0）`
      if (warn === undefined) {
        fail('fix-evidence', `${detail}——当前宿主无 warn 通道，拒当通过`)
        return
      }
      warn('fix-evidence-shallow', detail)
    } else if (!noCache && snapshot !== undefined && codeHash !== undefined && scriptsHash !== undefined) {
      writeArchiveCache(root, 'fix-evidence', FIX_EVIDENCE_CACHE_VERSION, {
        version: FIX_EVIDENCE_CACHE_VERSION,
        rootReal: snapshot.rootReal,
        codeHash,
        trees: snapshot.trees,
        headSha: snapshot.headSha,
        packageScriptsHash: scriptsHash,
        checkedBins: [...state.scriptsCache.bins].sort(),
        checkedTargets: [...state.scriptsCache.diskTargets].sort(),
        checkedCount: checked,
      })
    }
    ok(`fix-evidence ×${String(checked)} 张新已修卡（改动面真实 + 红/绿齐 + 证据提交改到改动面${skipped}）`)
  } else {
    const suffix = state.problems.length > 6 ? ` …共 ${String(state.problems.length)} 处` : ''
    fail('fix-evidence', `${state.problems.slice(0, 6).join('；')}${suffix}`)
  }
}
