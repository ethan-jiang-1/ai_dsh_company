// 状态：常驻（门禁模块，由 run-gates.ts 装配；跑法 = pnpm verify）
import { existsSync, lstatSync, readFileSync, readdirSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { collectNowFiles, RETIRED_PATHS } from './bare-path.ts'
import { parseNameStatus, retiredDirectoryPrefixes } from '../lib/retired-paths.ts'
import { gitIgnoredRelPaths, isActiveRuntimePath, normalizeRelPath, worktreeDirSet, worktreeFileSet } from './lib/repo-closed.ts'
import { derivePrunedIds, isPrunedArchiveRelPath, readBacklogArchiveLedger } from '../../tools/lib/repo/backlog-ledger.ts'
import type { GateContext } from './lib/worktree-files.ts'

// ── 2d-ter. 退役路径门禁（retired-path，2026-10-10 立；2026-11-17 加自动推导；2026-12-08 加配置面）──
// 规则：
//   A. **手工表**（`RETIRED_PATH_PREFIXES`，唯一家 = 本文件）：活跃 Markdown 的反引号内容 + 脚本注释行命中退役前缀 → 红。
//   B. **自动推导**（2026-11-17 BUG-207）：`git log -n 300 --diff-filter=RD -M --name-status`
//      取近期 rename/delete 的旧路径，扫**脚本注释行**的路径 token。
//   C. **配置/入口面死指针**（2026-12-08 立）：`.yml`/`.yaml`/`.githooks/*`/`*.sh` 的**任意行**
//      不得引用盘上不存在的仓内路径；命中自动推导表时报「已退役 → 现家」，否则报「不存在」。
//      为什么必须按文本行扫而不能解析 YAML：YAML 解析器丢弃注释，而失效指针常常正住在注释与
//      命令行里（2026-12-08 卡 3 迁移实证三处：`.github/workflows/ci.yml` 的 `node .../setup.mjs`、
//      `presets/ceo/agent.cordis.yml` 的 `delegation.entry.mjs`、`cordis.patch.yml` 的已退役探针，
//      三处全部逃过了当时所有门禁——没有门禁扫配置面）。判据是**存在性**，不是结构，故不违「禁裸解析」。
// 负例留证 2026-10-10 / 2026-11-17 / 2026-12-04 / 2026-12-08 / 2026-12-13：
//   向活文档或脚本注释注入退役路径、或把 `ci.yml` 的命令行改回 `node tools/dev/setup.mjs`
//   → FAIL retired-path；配置面引用 gitignored 路径或删去活跃旧目录后留 gitignored 残留 → 双态同步判红；
//   浅克隆走 `WARN retired-path-shallow`（无 warn 通道时 fail-closed，`tests/checks/gates-negative.test.ts`）。
const RETIRED_PATH_PREFIXES: ReadonlyArray<readonly [string, string]> = [
  ['_backlog/_done', '_backlog/_archive'],
  ['_backlog/plans/', '_backlog/issues/'],
  ['packages/company-pack/workspace', 'packages/company-pack/content'],
  ['tools/standalone.mjs', 'checks/lanes/ui-scene.entry.ts（产品入口 = dsh --profile company）'],
  ['tools/observe/', 'probes/analyze/'],
  ['tools/repo/refactor-drift.mjs', 'checks/audit/refactor-drift-audit.ts'],
  ['checks/lib/delegation-model.mjs', 'tools/lib/company/delegation-model.ts'],
  ['checks/lib/candidate-scan.mjs', 'tools/lib/company/candidate-scan.ts'],
  ['checks/gates/lib/pin.mjs', 'tools/lib/core/pin.ts'],
  ['checks/lanes/lib/mutation.mjs', 'tests/support/mutation.ts'],
  ['tests/support/coverage-baseline.json', 'checks/lib/coverage-baseline.json'],
  ['tools/lib/coverage-baseline.mjs', 'checks/lib/coverage-baseline.ts'],
  ['tools/lib/coverage-baseline.json', 'checks/lib/coverage-baseline.json'],
  ['run/', 'tools/'],
  ['runtime/README.md', 'docs/contracts/runtime.md'],
  ['runtime/harness-home/README.md', 'docs/contracts/runtime.md'],
  ['docs/decisions.md', 'docs/contracts/（现行语义）与 notes/（唯一 ADR 正本，pnpm notes:for <path>）'],
]

// 自动推导面的显式豁免：历史引文/事故原话，不是活指针。键 = `${脚本相对路径}\0${旧路径 token}`。
const AUTO_ALLOW = new Set([
  'checks/gates/preset-required-config.ts\0scripts/verify.mjs',
  'checks/gates/nav-count-claims.ts\0docs/design/architecture.md',
  'checks/gates/spec-duplicates.ts\0tests/company/dag.spec.ts',
  'checks/gates/bare-path.ts\0docs/design',
  'checks/gates/bare-path.ts\0notes/research',
  'checks/gates/bare-path.ts\0notes/postmortem',
  'checks/gates/doc-taxonomy.ts\0docs/design',
])

const FROZEN_MD = /^(?:_backlog\/|notes\/archived\/|snapshots\/)/
const TOKEN = /[A-Za-z0-9_.@+-]+(?:\/[A-Za-z0-9_.@+-]+)+/g
const COMMENT_LINE = /^\s*(\/\/|\*|\/\*)/
const NEGATIVE_START = /^\s*(?:\/\/|\*|\/\*)\s*负例留证/

// 规则 C 的扫描面：配置/入口面（YAML 的注释与 shell/hook 的命令行都是「活指针」，改路径必须跟着改）。
const CONFIG_FACE_SKIP = ['vendor/', 'node_modules/', 'runtime/', '_dist/', '_backlog/_archive/', 'notes/archived/']
// 只认「仓根顶层面开头」的路径 token。左边界用零宽否定回看（2026-12-08 盲审修正）：不消费边界字符，
// 因此同一行相邻的多个指针都能采到；同时避免把 `xtools/…` 这类词内子串误当路径。
// ⚠ 已知边界（不谎报）：散文里的 `vendor packages/AGENTS.md` 仍会命中 `packages/AGENTS.md`（前置是空格）；
// 而 shell 里的 `"$_repo_root/tools/dev/x.ts"` 因前置是 `/` 不会被采——两者都登记在 Note 的未覆盖轴。
const CONFIG_FACE_TOPS = ['tools', 'checks', 'probes', 'tests', 'packages', 'docs', 'notes', '_backlog', 'snapshots']
const CONFIG_FACE_EXTS = ['mjs', 'js', 'cjs', 'mts', 'cts', 'ts', 'tsx', 'md', 'json', 'sh', 'ya?ml']
const CONFIG_PATH_BODY = `[A-Za-z0-9._/-]*[A-Za-z0-9_-]\\.(?:${CONFIG_FACE_EXTS.join('|')})`
const CONFIG_PATH_TOKEN = new RegExp(
  `(?<![A-Za-z0-9._/-])((?:${CONFIG_FACE_TOPS.join('|')})/${CONFIG_PATH_BODY})(?![A-Za-z0-9])`,
  'g',
)

/** 配置/入口面文件（tracked + untracked 非 ignored，按 git pathspec 递归匹配；BUG-1121）。 */
function configFaceFiles(root: string): string[] {
  const listed = spawnSync('git', ['ls-files', '-co', '--exclude-standard', '-z', '--', '*.yml', '*.yaml', '*.sh', '.githooks'], {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 8 * 1024 * 1024,
  })
  if (listed.status !== 0) return []
  return listed.stdout.split('\0').filter(rel => rel !== '' && !CONFIG_FACE_SKIP.some(prefix => rel.startsWith(prefix)))
}

function autoRetired(root: string): {
  map: Map<string, string>
  dirs: Map<string, string>
  shallow: boolean
  error: string | undefined
} {
  const shallow = spawnSync('git', ['rev-parse', '--is-shallow-repository'], { cwd: root, encoding: 'utf8' })
  if (shallow.status !== 0) return { map: new Map(), dirs: new Map(), shallow: false, error: 'git 不可用' }
  if (shallow.stdout.trim() === 'true') return { map: new Map(), dirs: new Map(), shallow: true, error: undefined }
  const log = spawnSync('git', ['log', '-n', '300', '--diff-filter=RD', '-M', '--name-status', '--format=COMMIT-%h'], {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
  })
  if (log.status !== 0) {
    return { map: new Map(), dirs: new Map(), shallow: false, error: (log.stderr || '').trim().split('\n')[0] || 'git log 失败' }
  }
  const map = parseNameStatus(log.stdout)
  const liveFiles = worktreeFileSet(root)
  const liveDirs = worktreeDirSet(root)
  const ledgerResult = readBacklogArchiveLedger(root)
  const derivedPruned = ledgerResult.ledger !== null ? derivePrunedIds(ledgerResult.ledger) : null
  for (const oldPath of [...map.keys()]) {
    const isLive = liveFiles !== null ? liveFiles.has(oldPath) : existsSync(join(root, oldPath))
    if (isLive || (derivedPruned !== null && isPrunedArchiveRelPath(oldPath, derivedPruned))) {
      map.delete(oldPath)
    }
  }
  const dirs = retiredDirectoryPrefixes(
    map,
    dir => isActiveRuntimePath(dir) || (liveDirs !== null ? liveDirs.has(dir) : existsSync(join(root, dir))),
  )
  return { map, dirs, shallow: false, error: undefined }
}

export function run({ root, ok, fail, warn }: GateContext): void {
  const walkMd3 = (dir: string): string[] => (!existsSync(dir) || !lstatSync(dir).isDirectory()
    ? []
    : readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const p = join(dir, entry.name)
      if (entry.isDirectory()) return ['node_modules', '.git', 'lib'].includes(entry.name) ? [] : walkMd3(p)
      return entry.name.endsWith('.md') ? [p.slice(root.length + 1)] : []
    }))
  const retiredScanFiles = [...new Set([
    ...collectNowFiles(root), ...walkMd3(join(root, '.agents/skills')), 'checks/README.md', 'tools/README.md',
  ])].filter(f => existsSync(join(root, f)) && !FROZEN_MD.test(f))
  const problems: string[] = []
  const report = (message: string): void => {
    problems.push(message)
  }

  for (const [retired, current] of RETIRED_PATH_PREFIXES) {
    if (existsSync(join(root, retired))) {
      report(`退役表登记了仍然存在的路径 ${retired}——它不是退役家；删掉这条或改认真正的旧路径`)
      continue
    }
    const currentPath = (current.split('（')[0] ?? '').trim()
    if (currentPath !== '' && !existsSync(join(root, currentPath))) {
      report(`退役表指向的现行家不存在：${retired} → ${currentPath}（改到盘上真实路径）`)
    }
  }

  for (const rel of retiredScanFiles) {
    const lines = readFileSync(join(root, rel), 'utf8').split('\n')
    lines.forEach((line, i) => {
      for (const m of line.matchAll(/`([^`\n]+)`/g)) {
        const code = m[1] ?? ''
        // BUG-1121：仅豁免明确的 `FAIL <gate>:` 负例留证代码片，禁止整行包含 'FAIL ' 就跳过。
        if (/^FAIL\s+[a-z0-9-]+:/u.test(code.trim())) continue
        for (const [retired, current] of RETIRED_PATH_PREFIXES) {
          if (code.includes(retired)) report(`retired-path ${rel}:${String(i + 1)} → \`${code}\` 用了退役路径——改指现行家 \`${current}\``)
        }
      }
    })
  }

  const auto = autoRetired(root)
  if (auto.error !== undefined) report(`自动退役面没有对象：${auto.error}——判据失败，不许当成无残留`)
  if (!auto.shallow && auto.map.size === 0 && auto.error === undefined) {
    report('git 近期历史没有推导出任何 rename/delete——判据没有对象，不许当成通过')
  }

  // ── 规则 C：配置/入口面死指针（2026-12-08）──
  const configFiles = configFaceFiles(root)
  if (configFiles.length === 0) {
    report('配置/入口面没有对象：`.yml`/`.yaml`/`.githooks`/`*.sh` 一个都没扫到——判据失败，不许当成通过')
  }
  let configTokenCount = 0
  const configOccurrences: Array<{ readonly rel: string; readonly lineNo: number; readonly token: string }> = []
  for (const rel of configFiles) {
    // `git ls-files` 读的是 index：`git mv`/`rm` 后尚未 `git add`/`git rm` 的中间态会列出一条盘上已消失的路径。
    // 必须像规则 A 那样跳过并显式报「不在盘上」，绝不让 readFileSync 抛 ENOENT 打断整轮 run（2026-12-08 盲审 BLOCKER）。
    if (!existsSync(join(root, rel))) {
      report(`retired-path ${rel} → 配置/入口面文件在 index 里但工作树不存在（先 git add / git rm 同步 index）`)
      continue
    }
    readFileSync(join(root, rel), 'utf8').split('\n').forEach((line, i) => {
      CONFIG_PATH_TOKEN.lastIndex = 0
      let match: RegExpExecArray | null
      while ((match = CONFIG_PATH_TOKEN.exec(line)) !== null) {
        const token = match[1] ?? ''
        if (token === '') continue
        configTokenCount += 1
        configOccurrences.push({ rel, lineNo: i + 1, token })
      }
    })
  }
  const ignoredConfigTokens = gitIgnoredRelPaths(root, configOccurrences.map(entry => entry.token))
  for (const { rel, lineNo, token } of configOccurrences) {
    if (ignoredConfigTokens.has(normalizeRelPath(token))) {
      report(`retired-path ${rel}:${String(lineNo)} → 配置/入口面引用 gitignored 路径 \`${token}\`（本机有、干净 clone 无——改指 tracked 路径或移除）`)
      continue
    }
    if (existsSync(join(root, token))) continue
    const next = auto.map.get(token)
    report(next === undefined
      ? `retired-path ${rel}:${String(lineNo)} → 配置/入口面引用不存在的路径 \`${token}\`（改指实物，或删掉这条指针）`
      : `retired-path ${rel}:${String(lineNo)} → 配置/入口面引用近期已退役路径 \`${token}\`（git 记为 ${next === '' ? '删除；无现家' : `→ ${next}`}）`)
  }

  const walkScripts = (dir: string): string[] => (!existsSync(dir) || !lstatSync(dir).isDirectory()
    ? []
    : readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const p = join(dir, entry.name)
      if (entry.isDirectory()) return ['node_modules', '.git'].includes(entry.name) ? [] : walkScripts(p)
      return /\.(mjs|ts)$/.test(entry.name) ? [p.slice(root.length + 1)] : []
    }))
  let retiredScriptCount = 0
  for (const dir of ['checks', 'probes', 'tools', 'tests']) {
    for (const rel of walkScripts(join(root, dir))) {
      if (rel === 'checks/gates/retired-path.ts') continue
      const lines = readFileSync(join(root, rel), 'utf8').split('\n')
      let negativeBlock = false
      lines.forEach((line, i) => {
        if (!COMMENT_LINE.test(line)) {
          negativeBlock = false
          return
        }
        if (NEGATIVE_START.test(line)) negativeBlock = true
        if (negativeBlock) return
        let manualHit = false
        for (const [retired, current] of RETIRED_PATH_PREFIXES) {
          if (line.includes(retired)) {
            manualHit = true
            report(`retired-path ${rel}:${String(i + 1)} → 注释引用退役路径 \`${retired}\`——改指现行家 \`${current}\``)
          }
        }
        if (manualHit) return
        for (const match of line.matchAll(TOKEN)) {
          const token = match[0].replace(/[.,;:]+$/, '')
          if (RETIRED_PATHS.has(token)) continue
          if (AUTO_ALLOW.has(`${rel}\0${token}`)) continue
          const next = auto.map.get(token)
          if (next !== undefined) {
            report(`retired-path ${rel}:${String(i + 1)} → 注释引用近期已退役路径 \`${token}\`（git 记为 ${next === '' ? '删除；无现家' : `→ ${next}`}）`)
            continue
          }
          for (const [dirPrefix, dirNext] of auto.dirs) {
            if (token === dirPrefix.slice(0, -1) || token.startsWith(dirPrefix)) {
              report(
                `retired-path ${rel}:${String(i + 1)} → 注释引用近期已退役目录 \`${dirPrefix}\``
                + `（${dirNext === '' ? 'git 记为删除' : `现家示例 ${dirNext}`}）`,
              )
              break
            }
          }
        }
      })
      retiredScriptCount++
    }
  }

  if (auto.shallow) {
    const shallowDetail = '浅克隆跳过 git 自动退役面（只查手工表/活跃文档/配置面；全历史覆盖请用 fetch-depth: 0）'
    if (warn === undefined) report(`${shallowDetail}——当前宿主无 warn 通道，拒当通过`)
    else warn('retired-path-shallow', shallowDetail)
  }

  if (problems.length > 0) {
    fail(
      'retired-path',
      `${String(problems.length)} 处（退役表自检 + 活跃 Markdown + 脚本注释自动面 + 配置/入口面）：`
      + `${problems.slice(0, 20).join('；')}${problems.length > 20 ? ` …共 ${String(problems.length)} 处` : ''}`,
    )
    return
  }
  const autoNote = auto.shallow
    ? '浅克隆：git 自动退役面跳过（只查手工表）'
    : `git 自动推导 ${String(auto.map.size)} 条旧路径 / ${String(auto.dirs.size)} 个退役目录（最近 300 个含 rename/delete 的提交）`
  ok(
    `retired-path ×${String(retiredScanFiles.length)} 文件 + ${String(retiredScriptCount)} 脚本注释面`
    + ` + ${String(configFiles.length)} 配置/入口面文件（${String(configTokenCount)} 个路径 token）`
    + `（手工前缀 ${String(RETIRED_PATH_PREFIXES.length)} 条；${autoNote}；活跃面零残留）`,
  )
}
