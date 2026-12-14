// 状态：常驻（门禁模块，由 run-gates.ts 装配；跑法 = pnpm verify）
// 何时跑：pnpm verify（每次）；改动 .gitignore 的 runtime/_dist/company-workspace 规则、.rgignore 或索引大件后。
// 为什么：`no-tracked-ignored` 只看索引，`gitignore-shape` 证明新目录默认被忽略且 `.rgignore` 屏蔽归档区；
// `run-bundle-clean` 守住 run bundle（company-workspace/、runtime/）不进索引；`tracked-file-size` 兜底 2MB 大件。
// 负例留证 2026-10-25：删掉 `.gitignore` 的 `runtime/*` 行 → `FAIL gitignore-shape`；还原 → 绿。
// 负例留证 2026-12-04：未建 `.rgignore` 或删除 `/notes/archived/` 行 → `.rgignore` 缺失或缺规则；补全 → 绿。
// 负例留证 2026-12-13：`.rgignore` 缺 `/_backlog/_archive/`、含 `!/_backlog/_archive/` 或 `!/_backlog/**`、或误屏蔽 `/_backlog/` → 红。
// 负例留证（实跑，run-bundle-clean）：`git add -f company-workspace/.dsh-company/README.md` ⇒ 红；`git rm --cached` ⇒ 绿。
// 负例留证 2026-10-25（no-tracked-ignored）：`git add -f runtime/ops/shots/window-boot.png` → 红；`git rm --cached` → 绿。
// 负例留证 2026-10-25（tracked-file-size）：`dd if=/dev/zero of=notes/zz-size-test.bin bs=1m count=3` + `git add` → 红；删后 → 绿。
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, lstatSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { errorMessage } from '../../tools/lib/core/window-contract.ts'
import { indexFiles, type GateContext } from './lib/worktree-files.ts'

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

const MAX_BYTES = 2 * 1024 * 1024

interface SizedFile {
  rel: string
  size: number
}

function statusFor(root: string, path: string): number | null {
  return spawnSync('git', ['check-ignore', '-q', '--no-index', path], { cwd: root }).status
}

function checkRunBundleClean(root: string, gitignoreText: string, ok: GateContext['ok'], fail: GateContext['fail']): void {
  const offenders = execFileSync('git', ['-C', root, 'ls-files', '--', 'company-workspace', 'runtime'], { encoding: 'utf8' })
    .split('\n').filter(Boolean)
  const rule = /^company-workspace\/$/m.test(gitignoreText)
  const problems: string[] = []
  if (!rule) problems.push('.gitignore 缺 `company-workspace/` 整树规则——git add 会重新把部署数据带进来')
  if (offenders.length > 0) {
    problems.push(
      `index 里有 ${String(offenders.length)} 件 bundle 数据（run bundle 不进 git）：`
      + offenders.slice(0, 5).join(', ') + (offenders.length > 5 ? ' …' : ''),
    )
  }
  if (problems.length === 0) {
    ok('run-bundle-clean 公司盘与 dev home 零 tracked（bundle 只住 git 外）')
  } else {
    fail('run-bundle-clean', problems.join('；'))
  }
}

function checkNoTrackedIgnored(root: string, ok: GateContext['ok'], fail: GateContext['fail']): void {
  let output: string
  try {
    output = execFileSync('git', ['ls-files', '-ci', '--exclude-standard', '-z'], {
      cwd: root,
      encoding: 'utf8',
      maxBuffer: 10 * 1024 * 1024,
    })
  } catch (error: unknown) {
    fail('no-tracked-ignored', `git ls-files -ci 失败，无法判定索引面：${errorMessage(error)}`)
    return
  }
  const offenders = output.split('\0').filter(Boolean)
  if (offenders.length === 0) {
    ok('no-tracked-ignored（索引零命中；没有 `git add -f` 绕过的 ignored 文件）')
    return
  }
  const sample = offenders.slice(0, 10).join('；')
  fail(
    'no-tracked-ignored',
    `index 里有 ${String(offenders.length)} 件命中 ignore 规则（git add -f 绕过）：${sample}`
      + (offenders.length > 10 ? '；…' : ''),
  )
}

function checkTrackedFileSize(root: string, ok: GateContext['ok'], fail: GateContext['fail']): void {
  let files: string[]
  try {
    files = indexFiles(root)
  } catch (error) {
    fail('tracked-file-size', `git ls-files 失败，无法判定索引面：${errorMessage(error)}`)
    return
  }
  const sizes: SizedFile[] = []
  for (const rel of files) {
    try {
      const stat = lstatSync(join(root, rel))
      if (stat.isFile()) sizes.push({ rel, size: stat.size })
    } catch {
      // 盘上缺失不在这里判红
    }
  }
  const offenders = sizes.filter(item => item.size > MAX_BYTES).sort((a, b) => b.size - a.size)
  const max = sizes.reduce<SizedFile>((top, item) => (item.size > top.size ? item : top), { rel: '（无）', size: 0 })
  if (offenders.length === 0) {
    const maxMb = (max.size / 1024 / 1024).toFixed(2)
    ok(`tracked-file-size ×${String(sizes.length)}（索引面 tracked + staged；最大 ${max.rel} ${maxMb}MB / 上限 2.00MB）`)
    return
  }
  const sample = offenders.slice(0, 5)
    .map(item => `${item.rel} (${(item.size / 1024 / 1024).toFixed(1)}MB)`)
    .join('；')
  fail(
    'tracked-file-size',
    `${String(offenders.length)} 件超过 2MB：${sample}` + (offenders.length > 5 ? '；…' : ''),
  )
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
      if (!rule.test(rgText)) problems.push(`.rgignore 缺规则 ${String(rule)}（${hint}）`)
    }
    for (const { rule, hint } of RGIGNORE_FORBIDDEN) {
      if (rule.test(rgText)) problems.push(`.rgignore 命中禁止规则 ${String(rule)}（${hint}）`)
    }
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

  if (existsSync(join(root, '.git'))) {
    checkRunBundleClean(root, text, ok, fail)
    checkNoTrackedIgnored(root, ok, fail)
    checkTrackedFileSize(root, ok, fail)
  }
}
