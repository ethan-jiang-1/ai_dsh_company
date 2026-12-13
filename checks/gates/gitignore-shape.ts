// 状态：常驻（门禁模块，由 run-gates.ts 装配；跑法 = pnpm verify）
// 何时跑：pnpm verify（每次）；改动 .gitignore 的 runtime/_dist 规则、白名单或 .rgignore 后。
// 为什么：`no-tracked-ignored` 只看索引，证明不了「新目录默认被忽略」这条合同；同时 `notes/archived/` 与
// `_backlog/_archive/` 存有冻结历史快照与 L1 冷账 JSON，仓根 `.rgignore` 须默认屏蔽两者以防常规 rg 检索被历史噪声淹没。
// 本门禁同时断言 `.gitignore` 的整树忽略形状（并用 `git check-ignore --no-index` 验证真实匹配结果）
// 与仓根 `.rgignore` 含 `/notes/archived/` 及 `/_backlog/_archive/` 规则。
// 负例留证 2026-10-25：删掉 `.gitignore` 的 `runtime/*` 行
//   → `FAIL gitignore-shape: runtime/ops/shots/window-boot.png 应 ignored 实为 not-ignored；…`；
//   还原 → 绿。删 `runtime/*` 之外的白名单行同理（2026-11-03 起一次性探针不再入仓：probe-drill.mjs 应 ignored）。
// 2026-11-03：加 `coverage/`——vitest.config.ts 教 `npx vitest run --coverage`，此前生成物未忽略，
//   跑一次覆盖率就让工作树变脏并让 `release --check` 报“工作树不干净”。负例 = 删该行 → 本门红。
// 2026-12-03：runtime/ 合同上收至 docs/contracts/runtime.md 后，runtime/ 整树完全忽略（零白名单例外）。
// 负例留证 2026-12-04：未建 `.rgignore` 或删除 `/notes/archived/` 行 → 本门报 `.rgignore` 缺失或缺 `/notes/archived/` 规则；补全 → 绿。
// 负例留证 2026-12-13：`.rgignore` 缺 `/_backlog/_archive/`、含 `!/_backlog/_archive/` 或 `!/_backlog/**`、或误屏蔽 `/_backlog/` →
//   tests/checks/gates-negative.test.ts 稳定捕红；补全双规则后 → 绿。
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { errorMessage } from '../../tools/lib/core/window-contract.ts'
import type { GateContext } from './lib/worktree-files.ts'

const RGIGNORE_RULES: ReadonlyArray<{ readonly rule: RegExp; readonly hint: string }> = [
  { rule: /^\/notes\/archived\/$/m, hint: '须默认屏蔽冻结 notes/archived/，历史考古显式查该目录' },
  {
    rule: /^\/_backlog\/_archive\/$/m,
    hint: '须默认屏蔽冻结 _backlog/_archive/ 及 L1 冷账，历史考古显式查该目录或走 pnpm backlog:history',
  },
]
const RGIGNORE_FORBIDDEN: ReadonlyArray<{ readonly rule: RegExp; readonly hint: string }> = [
  { rule: /^!\/?notes\/archived(?:\/|\b)/m, hint: '不得用 ! 取消屏蔽冻结 notes/archived/' },
  { rule: /^!\/?_backlog\/_archive(?:\/|\b)/m, hint: '不得用 ! 取消屏蔽冻结 _backlog/_archive/' },
]
const RGIGNORE_PROBES: ReadonlyArray<readonly [string, boolean]> = [
  ['notes/archived/', true],
  ['notes/archived/process/2026-09-22-sample.md', true],
  ['notes/implemented/process/2026-12-04-sample.md', false],
  ['notes/rejected/process/2026-10-04-sample.md', false],
  ['notes/proposed/AGENTS.md', false],
  ['docs/AGENTS.md', false],
  ['_backlog/_archive/', true],
  ['_backlog/_archive/ledger.json', true],
  ['_backlog/_archive/escape-stats.json', true],
  ['_backlog/_archive/fixed_bugs/BUG-668-sample.md', true],
  ['_backlog/bugs/README.md', false],
  ['_backlog/issues/README.md', false],
  ['_backlog/research/README.md', false],
]

const REQUIRED_RULES = [
  /^runtime\/$/m,
  /^coverage\/$/m,
  /^company-workspace\/$/m,
  /^_dist\/\*$/m,
  /^!_dist\/安装手册\.md$/m,
]

const EXPECTED: ReadonlyArray<readonly [string, boolean]> = [
  ['runtime/ops/shots/window-boot.png', true],
  ['runtime/e2e/assembly-e2e-driver.mjs', true],
  ['runtime/web-logs/web-20261019-105001.log', true],
  ['runtime/harness-home/.credentials.yaml', true],
  ['runtime/harness-home/sessions/session.jsonl', true],
  ['runtime/README.md', true],
  ['runtime/probe-drill.mjs', true],
  ['runtime/harness-home/README.md', true],
  ['_dist/dsh-company-pack-0.3.1.tgz', true],
  ['_dist/安装手册.md', false],
  ['coverage/coverage-summary.json', true],
  ['company-workspace/.dsh-company/kb/x.md', true],
]

function statusFor(root: string, path: string): number | null {
  return spawnSync('git', ['check-ignore', '-q', '--no-index', path], { cwd: root }).status
}

export function run({ root, ok, fail }: GateContext): void {
  const file = join(root, '.gitignore')
  let text: string
  try {
    text = readFileSync(file, 'utf8')
  } catch (error: unknown) {
    fail('gitignore-shape', `.gitignore 不在盘上或不可读：${errorMessage(error)}`)
    return
  }

  const problems: string[] = []
  for (const rule of REQUIRED_RULES) {
    if (!rule.test(text)) problems.push(`缺规则 ${String(rule)}`)
  }
  if (/^!runtime\//m.test(text)) {
    problems.push('不允许再在 .gitignore 为 runtime/ 开 `!` 白名单例外（合同住 docs/contracts/runtime.md）')
  }
  let checked = 0
  for (const [path, shouldIgnore] of EXPECTED) {
    const status = statusFor(root, path)
    if (status !== 0 && status !== 1) {
      problems.push(`${path} check-ignore 状态 ${String(status)}（0=ignored / 1=not-ignored 之外）`)
      continue
    }
    const actual = status === 0
    checked++
    if (actual !== shouldIgnore) {
      problems.push(`${path} 应 ${shouldIgnore ? 'ignored' : 'not-ignored'} 实为 ${actual ? 'ignored' : 'not-ignored'}`)
    }
  }

  const rgignoreFile = join(root, '.rgignore')
  try {
    const rgText = readFileSync(rgignoreFile, 'utf8').replaceAll('\r\n', '\n')
    for (const { rule, hint } of RGIGNORE_RULES) {
      if (!rule.test(rgText)) {
        problems.push(`.rgignore 缺规则 ${String(rule)}（${hint}）`)
      }
    }
    for (const { rule, hint } of RGIGNORE_FORBIDDEN) {
      if (rule.test(rgText)) {
        problems.push(`.rgignore 命中禁止规则 ${String(rule)}（${hint}）`)
      }
    }
    // 实测匹配（防通配取消 `!/notes/**`、`!**/archived/` 或过度屏蔽 `/notes/` 绕过纯文本正则）
    for (const [sample, expectIgnored] of RGIGNORE_PROBES) {
      const check = spawnSync('git', ['-c', `core.excludesFile=${rgignoreFile}`, 'check-ignore', '-q', '--no-index', sample], { cwd: root })
      if (check.error || (check.status !== 0 && check.status !== 1)) {
        const detail = check.error?.message ?? (typeof check.stderr === 'string' ? check.stderr : '')
        problems.push(`git check-ignore (.rgignore) 异常退出（status=${String(check.status)}）：${detail.trim()}`)
        break
      }
      const actualIgnored = check.status === 0
      if (actualIgnored !== expectIgnored) {
        problems.push(`.rgignore 匹配失效：${sample} 应 ${expectIgnored ? 'ignored' : 'not-ignored'} 实为 ${actualIgnored ? 'ignored' : 'not-ignored'}`)
      }
    }
  } catch (error: unknown) {
    problems.push(`.rgignore 不在盘上或不可读：${errorMessage(error)}`)
  }

  if (problems.length === 0) {
    ok(
      'gitignore-shape（runtime 整树忽略 + _dist/coverage + .rgignore 屏蔽 /notes/archived/ 与 /_backlog/_archive/；'
      + `check-ignore ×${String(checked)}）`,
    )
  } else {
    fail('gitignore-shape', problems.join('；'))
  }
}
