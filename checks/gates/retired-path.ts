// 状态：常驻（门禁模块，由 run-gates.ts 装配；跑法 = pnpm verify）
import { existsSync, lstatSync, readFileSync, readdirSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { NOW_FILES, RETIRED_PATHS } from './bare-path.ts'
import { parseNameStatus, retiredDirectoryPrefixes } from '../lib/retired-paths.ts'
import type { GateContext } from './lib/worktree-files.ts'

// ── 2d-ter. 退役路径门禁（retired-path，2026-10-10 立；2026-11-17 加自动推导）─────────────
// 规则：
//   A. **手工表**（`RETIRED_PATH_PREFIXES`，唯一家 = 本文件）：活跃 Markdown 的反引号内容 + 脚本注释行命中退役前缀 → 红。
//   B. **自动推导**（2026-11-17 BUG-207）：`git log -n 300 --diff-filter=RD -M --name-status`
//      取近期 rename/delete 的旧路径，扫**脚本注释行**的路径 token。
// 负例留证 2026-10-10 / 2026-11-17 / 2026-12-04：
//   向活文档或脚本注释注入退役路径 → FAIL retired-path；还原 → PASS。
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
  'checks/gates/retired-claims.ts\0docs/design/architecture.md',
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
  for (const oldPath of [...map.keys()]) {
    if (existsSync(join(root, oldPath))) map.delete(oldPath)
  }
  const dirs = retiredDirectoryPrefixes(map, dir => existsSync(join(root, dir)))
  return { map, dirs, shallow: false, error: undefined }
}

export function run({ root, ok, fail }: GateContext): void {
  const walkMd3 = (dir: string): string[] => (!existsSync(dir) || !lstatSync(dir).isDirectory()
    ? []
    : readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const p = join(dir, entry.name)
      if (entry.isDirectory()) return ['node_modules', '.git', 'lib'].includes(entry.name) ? [] : walkMd3(p)
      return entry.name.endsWith('.md') ? [p.slice(root.length + 1)] : []
    }))
  const retiredScanFiles = [...new Set([
    ...NOW_FILES, ...walkMd3(join(root, '.agents/skills')), 'checks/README.md', 'tools/README.md',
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
      if (line.includes('FAIL ')) return
      for (const m of line.matchAll(/`([^`\n]+)`/g)) {
        const code = m[1] ?? ''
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

  if (problems.length > 0) {
    fail(
      'retired-path',
      `${String(problems.length)} 处（退役表自检 + 活跃 Markdown + 脚本注释自动面）：`
      + `${problems.slice(0, 20).join('；')}${problems.length > 20 ? ` …共 ${String(problems.length)} 处` : ''}`,
    )
    return
  }
  const autoNote = auto.shallow
    ? '浅克隆：git 自动退役面跳过（只查手工表）'
    : `git 自动推导 ${String(auto.map.size)} 条旧路径 / ${String(auto.dirs.size)} 个退役目录（最近 300 个含 rename/delete 的提交）`
  ok(
    `retired-path ×${String(retiredScanFiles.length)} 文件 + ${String(retiredScriptCount)} 脚本注释面`
    + `（手工前缀 ${String(RETIRED_PATH_PREFIXES.length)} 条；${autoNote}；活跃面零残留）`,
  )
}
