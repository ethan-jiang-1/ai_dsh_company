// 状态：常驻（门禁模块，由 run-gates.ts 装配；跑法 = pnpm verify）
import { existsSync, readFileSync, statSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { expectedSha, expectedTag } from '../../tools/lib/core/pin.ts'
import type { GateContext } from './lib/worktree-files.ts'

// ── 5. vendor/dsh：submodule 钉在簿记 SHA，工作树零改动，且 P0 宪章与入口指针齐全 ──
// 负例留证 2026-09-27：submodule HEAD 移到 HEAD~1 → vendor-pin 红；vendor 内 tracked 文件加一字节 → vendor-clean 红；.gitmodules URL 破坏 → gitmodules 红。
// 负例留证 2026-12-05：临时摘掉 checks/AGENTS.md 的 policy.md#p0- 锚点后跑 node --import tsx/esm checks/run-gates.ts →
//   `FAIL vendor-charter: checks/AGENTS.md 未声明 vendor/dsh 铁律或未链接 policy §P0`；还原 → 绿。
// 铁律的允许面（见 AGENTS.md §vendor 铁律）：**只读** + 在 vendor 内产生 **gitignore 覆盖的
// 构建产物**（lib/、dist/、node_modules/——"从源码跑"要求构建，构建必须在树内）。
// 任何 tracked 文件的改动、或未被 gitignore 的新文件，都判 FAIL。
// 为什么用 SHA 而不是 tag：tag 可被移动/别名，SHA 才是钉住的合同。
// （expectedTag / expectedSha 的唯一事实家 = tools/lib/core/pin.ts；此处不再重复声明。）
const CHARTER_POLICY = 'docs/policy.md'
const CHARTER_HOOK = '.githooks/pre-commit'
const CHARTER_SYNC = 'tools/repo/sync-dsh.mjs'
const CHARTER_ENTRIES = [
  'AGENTS.md',
  'packages/company-pack/AGENTS.md',
  '_backlog/AGENTS.md',
  'checks/AGENTS.md',
  'docs/contracts/release.md',
  '.agents/skills/close-out-definition/SKILL.md',
]
const P0_LINK = /\]\([^)\n]*policy\.md#p0-/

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
    for (const marker of ['## P0 绝对铁律', 'vendor/dsh', '人类', 'sync-dsh.mjs']) {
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

export function run({ root, ok, fail }: GateContext): void {
  const vendorDir = join(root, 'vendor/dsh')
  const gmPath = join(root, '.gitmodules')
  if (!existsSync(gmPath)) {
    fail('gitmodules', '.gitmodules 缺失')
  } else {
    const gm = readFileSync(gmPath, 'utf8')
    if (!gm.includes('vendor/dsh') || !gm.includes('deepseek-ai/deepseek-harness')) fail('gitmodules', 'URL/路径不符')
    else {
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
    }
  }

  const charterProblems = vendorCharterProblems(root)
  if (charterProblems.length === 0) {
    ok(`vendor-charter (P0 宪章 + pre-commit + sync-dsh + ${String(CHARTER_ENTRIES.length)} 入口齐全)`)
  } else {
    fail('vendor-charter', charterProblems.join('；'))
  }
}
