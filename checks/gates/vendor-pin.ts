// 状态：常驻（门禁模块，由 run-gates.ts 装配；跑法 = pnpm verify）
import { existsSync, readFileSync, statSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { expectedSha, expectedTag } from '../../tools/lib/core/pin.ts'
import { errorMessage, unknownText } from '../../tools/lib/core/window-contract.ts'
import { collectNowFiles } from './bare-path.ts'
import type { GateContext } from './lib/worktree-files.ts'

// ── 5. vendor/dsh 钉版、工作树、宪章与同钉一致门禁（合并 vendor-pin + pin-currency + package-manager-parity）──
// 负例留证 2026-09-27：submodule HEAD 移到 HEAD~1 → vendor-pin 红；vendor 内 tracked 文件加一字节 → vendor-clean 红；.gitmodules URL 破坏 → gitmodules 红。
// 负例留证 2026-12-05：临时摘掉 checks/AGENTS.md 的 policy.md#p0- 锚点 → `FAIL vendor-charter`；还原 → 绿。
// 负例留证 2026-09-27（pin-currency）：簿记 SHA 漂一字 → pin-bookkeeping 红；README 现在时行过期 pin 字面量 → pin-currency 红。
// 负例留证 2026-11-11（package-manager-parity）：root 11.7.0 / vendor 11.28.5 → 红；root 对齐 11.28.5 → 绿。
const CHARTER_POLICY = 'docs/policy.md'
const CHARTER_HOOK = '.githooks/pre-commit'
const CHARTER_SYNC = 'tools/repo/sync-dsh.ts'
const CHARTER_ENTRIES = [
  'AGENTS.md',
  'packages/company-pack/AGENTS.md',
  '_backlog/AGENTS.md',
  'checks/AGENTS.md',
  'docs/contracts/release.md',
  '.agents/skills/close-out-definition/SKILL.md',
]
const P0_LINK = /\]\([^)\n]*policy\.md#p0-/
const EXTERNAL_PINS = new Set(['dsh-v0.1.7-rc.1'])
const PIN_HISTORY_MARKERS = /历史|旧|曾|原|当时|已退役|矩阵|compat|legacy/i

function vendorCharterProblems(root: string): string[] {
  const problems: string[] = []
  const hookPath = join(root, CHARTER_HOOK)
  if (!existsSync(hookPath)) {
    problems.push(`${CHARTER_HOOK} 缺失`)
  } else {
    if ((statSync(hookPath).mode & 0o111) === 0) problems.push(`${CHARTER_HOOK} 缺少可执行权限`)
    const hookText = readFileSync(hookPath, 'utf8')
    for (const marker of ['vendor/dsh', 'DSH_ALLOW_VENDOR_PIN_BUMP', 'expectedSha', 'status --porcelain', 'unset GIT_DIR GIT_INDEX_FILE']) {
      if (!hookText.includes(marker)) problems.push(`${CHARTER_HOOK} 缺守卫关键条款「${marker}」`)
    }
  }

  const policyPath = join(root, CHARTER_POLICY)
  if (!existsSync(policyPath)) {
    problems.push(`${CHARTER_POLICY} 缺失`)
  } else {
    const policyText = readFileSync(policyPath, 'utf8')
    for (const marker of ['## P0 绝对铁律', 'vendor/dsh', '人类', 'sync-dsh.ts']) {
      if (!policyText.includes(marker)) problems.push(`${CHARTER_POLICY} 缺 P0 宪章条款「${marker}」`)
    }
  }

  const syncPath = join(root, CHARTER_SYNC)
  if (!existsSync(syncPath)) {
    problems.push(`${CHARTER_SYNC} 缺失`)
  } else {
    const syncText = readFileSync(syncPath, 'utf8')
    if (!syncText.includes('PIN_CHANNEL_PATTERN.test(pin)') || !syncText.includes('assertProcessReview(review,')) {
      problems.push(`${CHARTER_SYNC} 缺渠道或人审校验`)
    }
  }

  for (const rel of CHARTER_ENTRIES) {
    const abs = join(root, rel)
    if (!existsSync(abs)) {
      problems.push(`${rel} 缺失（vendor 铁律入口）`)
      continue
    }
    const text = readFileSync(abs, 'utf8')
    if (!text.includes('vendor/dsh') || !P0_LINK.test(text)) {
      problems.push(`${rel} 未声明 vendor/dsh 铁律或未链接 policy §P0`)
    }
  }
  return problems
}

function checkPinCurrency(root: string, ok: GateContext['ok'], fail: GateContext['fail']): void {
  const agentsPath = join(root, 'AGENTS.md')
  if (existsSync(agentsPath)) {
    const agentsText = readFileSync(agentsPath, 'utf8')
    const bookkeepingOk = agentsText.includes(`tag \`${expectedTag}\``) && agentsText.includes(`= \`${expectedSha}\``)
    if (bookkeepingOk) {
      ok(`pin-bookkeeping (AGENTS.md §vendor 簿记 = ${expectedTag} @ ${expectedSha.slice(0, 8)})`)
    } else if (existsSync(join(root, 'vendor/dsh'))) {
      fail('pin-bookkeeping', `AGENTS.md §vendor 簿记没有逐字声明 tag \`${expectedTag}\` / SHA \`${expectedSha}\`（簿记是唯一人读事实家）`)
    }
  }
  let pinCount = 0
  const pinFailures: string[] = []
  for (const rel of collectNowFiles(root)) {
    const abs = join(root, rel)
    if (!existsSync(abs)) continue
    readFileSync(abs, 'utf8').split('\n').forEach((line, i) => {
      for (const m of line.matchAll(/dsh-v\d+\.\d+\.\d+(?:-rc\.\d+)?/g)) {
        if (m[0] === expectedTag || EXTERNAL_PINS.has(m[0])) continue
        if (PIN_HISTORY_MARKERS.test(line)) continue
        const msg = `${rel}:${String(i + 1)} → \`${m[0]}\` ≠ 当前钉住 ${expectedTag}（现在时文件里的过期 pin：改指针到 AGENTS.md 簿记，或标历史）`
        pinFailures.push(msg)
        fail('pin-currency', msg)
      }
      pinCount += [...line.matchAll(/dsh-v\d+\.\d+\.\d+(?:-rc\.\d+)?/g)].length
    })
  }
  if (pinFailures.length === 0) ok(`pin-currency ×${String(pinCount)}（现在时文件的 dsh-v 字面量 = ${expectedTag}）`)
}

function checkPackageManagerParity(root: string, ok: GateContext['ok'], fail: GateContext['fail']): void {
  if (!existsSync(join(root, 'package.json')) && !existsSync(join(root, 'vendor/dsh/package.json'))) return
  const readPm = (rel: string): unknown => (JSON.parse(readFileSync(join(root, rel), 'utf8')) as { packageManager?: unknown }).packageManager
  let rootPm: unknown
  let vendorPm: unknown
  try {
    rootPm = readPm('package.json')
    vendorPm = readPm('vendor/dsh/package.json')
  } catch (error: unknown) {
    fail('package-manager-parity', `读不到 package.json / vendor/dsh/package.json（vendor 未初始化？）：${errorMessage(error)}`)
    return
  }
  const valid = (value: unknown): value is string => typeof value === 'string' && /^pnpm@\d+\.\d+\.\d+(?:[-+].+)?$/.test(value)
  const problems: string[] = []
  if (!valid(rootPm)) problems.push(`root packageManager 缺失或不是 pnpm@x.y.z：${unknownText(rootPm)}`)
  if (!valid(vendorPm)) problems.push(`vendor packageManager 缺失或不是 pnpm@x.y.z：${unknownText(vendorPm)}`)
  if (rootPm !== vendorPm) problems.push(`root ${unknownText(rootPm)} ≠ vendor ${unknownText(vendorPm)}（同钉；改 root 后重跑 pnpm install）`)
  if (problems.length === 0) {
    ok(`package-manager-parity (${unknownText(rootPm)})`)
  } else {
    fail('package-manager-parity', problems.join('；'))
  }
}

export function run({ root, ok, fail }: GateContext): void {
  const vendorDir = join(root, 'vendor/dsh')
  const gmPath = join(root, '.gitmodules')
  if (!existsSync(gmPath)) {
    fail('gitmodules', '.gitmodules 缺失')
  } else {
    // BUG-1062: delegate .gitmodules parsing to git config itself (handles duplicate keys/sections,
    // case-insensitive headers/keys, quotes, indentation, and trailing slashes identically to git).
    let gmValid = false
    try {
      const rawCfg = execFileSync('git', ['config', '-f', gmPath, '--get-regexp', '^submodule\\..*\\.(path|url)$'], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
      }).trim()
      const byName = new Map<string, { paths: string[]; urls: string[] }>()
      for (const line of rawCfg.split('\n')) {
        if (!line) continue
        const sp = line.indexOf(' ')
        if (sp === -1) continue
        const key = line.slice(0, sp)
        const value = line.slice(sp + 1).trim()
        const m = /^submodule\.(.+)\.(path|url)$/i.exec(key)
        if (!m?.[1] || !m[2]) continue
        const entry = byName.get(m[1]) ?? { paths: [], urls: [] }
        if (m[2].toLowerCase() === 'path') entry.paths.push(value.replace(/\/+$/, ''))
        else entry.urls.push(value)
        byName.set(m[1], entry)
      }
      const matching = [...byName.values()].filter(entry => entry.paths.includes('vendor/dsh'))
      gmValid = matching.length > 0 && matching.every(entry => (
        entry.urls.length > 0
        && entry.urls.every(u => /^https:\/\/github\.com\/deepseek-ai\/deepseek-harness(?:\.git)?$/.test(u))
      ))
    } catch {
      gmValid = false
    }
    if (!gmValid) {
      fail('gitmodules', '.gitmodules 缺少 path=vendor/dsh 且 URL 精确指向 deepseek-ai/deepseek-harness 的 submodule 段')
    } else {
      const git = (args: readonly string[]): string => execFileSync('git', ['-C', vendorDir, ...args], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
      }).trim()
      try {
        const sha = git(['rev-parse', 'HEAD'])
        if (sha === expectedSha) ok(`vendor-pin (${expectedTag} @ ${sha.slice(0, 8)})`)
        else fail('vendor-pin', `HEAD 是 ${sha}，簿记为 ${expectedSha}（${expectedTag}）`)
        const dirty = git(['status', '--porcelain'])
        if (dirty === '') ok('vendor-clean (工作树零改动)')
        else fail('vendor-clean', `vendor/dsh 被改动（铁律：只读；改动应走 upstream 升 pin 或本仓覆盖）→ ${dirty.split('\n').slice(0, 5).join(' | ')}`)
      } catch { fail('vendor-pin', 'vendor/dsh 未初始化（git submodule update --init）') }
      // BUG-867：只读 vendor 内 HEAD 不够，父仓 gitlink（HEAD 与索引）也必须钉在同一 SHA。
      try {
        const rootGit = (args: readonly string[]): string => execFileSync('git', ['-C', root, ...args], {
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'pipe'],
        }).trim()
        const headTree = rootGit(['ls-tree', 'HEAD', '--', 'vendor/dsh'])
        const headTokens = headTree.split(/\s+/)
        const indexLine = rootGit(['ls-files', '-s', '--', 'vendor/dsh'])
        const indexTokens = indexLine.split(/\s+/)
        if (headTokens[0] !== '160000' || headTokens[2] !== expectedSha) {
          fail('vendor-pin-gitlink', `父仓 HEAD gitlink 不是 160000 ${expectedSha}（实际：${headTree || '无'}）`)
        }
        if (indexTokens[0] !== '160000' || indexTokens[1] !== expectedSha) {
          fail('vendor-pin-gitlink', `父仓索引 gitlink 不是 160000 ${expectedSha}（实际：${indexLine || '无'}）`)
        }
        if (headTokens[0] === '160000' && headTokens[2] === expectedSha && indexTokens[0] === '160000' && indexTokens[1] === expectedSha) {
          ok(`vendor-pin-gitlink (HEAD 与索引 = ${expectedSha.slice(0, 8)})`)
        }
      } catch (error: unknown) {
        fail('vendor-pin-gitlink', `无法读取父仓 vendor/dsh gitlink：${errorMessage(error)}`)
      }
    }
  }

  const charterProblems = vendorCharterProblems(root)
  if (charterProblems.length === 0) {
    ok(`vendor-charter (P0 宪章 + pre-commit + sync-dsh + ${String(CHARTER_ENTRIES.length)} 入口齐全)`)
  } else {
    fail('vendor-charter', charterProblems.join('；'))
  }

  checkPinCurrency(root, ok, fail)
  checkPackageManagerParity(root, ok, fail)
}
