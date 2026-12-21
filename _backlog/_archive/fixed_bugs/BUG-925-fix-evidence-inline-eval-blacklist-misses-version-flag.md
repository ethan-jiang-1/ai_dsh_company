---
status: 已修
severity: P1
opened: 2026-12-21
---
# BUG-925：fix-evidence 的 INLINE_EVAL_FLAG 黑名单漏 --version——pnpm exec tsx --version 被当「红/绿证据命令」放行

> 严重级别：P1（重要）｜发现：2026-12-21｜状态：已修｜授权：用户 2026-12-21「bug都得修啊……静默自主执行」
>
> **留痕**：commit 055aefea9dfc6d1069694faea126f5b939ad7769

## 症状
`checks/gates/fix-evidence.ts` 的 BUG-873 修复用**黑名单** `INLINE_EVAL_FLAG = /^(?:-e|--eval(?:=.*)?|-p|--print(?:=.*)?|--help|-h)$/` 拦「内联求值/帮助类」命令，但没覆盖 `--version`。`pnpm exec tsx --version` 走 `validateEvidenceArgs(args.slice(2))`——`args.slice(2)` 是空数组，循环一次都不跑 → 返回 undefined → 该命令被当合法「红/绿证据」。实测：临时 git 仓里一张已修卡的 `- 红：… \`pnpm exec tsx --version\` 红` / `- 绿：…` 过门禁，`problems: []`、`fix-evidence ×1 张新已修卡（改动面真实 + 红/绿齐 + 证据提交改到改动面）`。同族（BUG-873）已定为 P1。

## 运行面
`tooling`（`checks/gates/fix-evidence.ts:75` 的 `INLINE_EVAL_FLAG`；`:144-147` 的 `tokens.some(INLINE_EVAL_FLAG)` 判据与 `validateEvidenceArgs(args.slice(2))`）。

## 复现
```sh
node --import tsx/esm --input-type=module <<'EOF'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { run } from './checks/gates/fix-evidence.ts'

const dir = mkdtempSync(join(tmpdir(), 'lead-fixev-'))
const git = (args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8' }).trim()
try {
  git(['init', '-q', '--initial-branch', 'main'])
  git(['config', 'user.email', 't@t']); git(['config', 'user.name', 't']); git(['config', 'commit.gpgsign', 'false'])
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'fx', scripts: { test: 'vitest run' } }))
  mkdirSync(join(dir, 'node_modules/.bin'), { recursive: true })
  writeFileSync(join(dir, 'node_modules/.bin/tsx'), '#!/bin/sh\n')
  mkdirSync(join(dir, 'tests'), { recursive: true })
  writeFileSync(join(dir, 'tests/demo.spec.ts'), '// fixture\n')
  mkdirSync(join(dir, 'packages/company-pack/src'), { recursive: true })
  writeFileSync(join(dir, 'packages/company-pack/src/index.ts'), 'export const a = 1\n')
  git(['add', '-A']); git(['commit', '-q', '-m', 'feat: a'])
  const sha = git(['rev-parse', 'HEAD'])
  mkdirSync(join(dir, '_backlog/_archive/fixed_bugs'), { recursive: true })
  const cmd = 'pnpm exec tsx --version'
  writeFileSync(join(dir, '_backlog/_archive/fixed_bugs/BUG-900-fixture.md'), [
    '---', 'status: 已修', 'severity: P2', 'opened: 2026-11-14', '---', '', '# BUG-900：fixture', '',
    '## 修复证据', '',
    '- 改动面：`packages/company-pack/src/index.ts`',
    `- 红：拆掉守卫 → \`${cmd}\` 红`,
    `- 绿：接回守卫 → \`${cmd}\` 绿`,
    `- 提交：commit ${sha}`, '',
  ].join('\n'))
  const problems = []; let okLine = ''
  run({ root: dir, ok: (l) => { okLine = l }, fail: (_n, d) => problems.push(d), warn: () => {} })
  console.log('problems:', JSON.stringify(problems))
  console.log('okLine:', okLine)
} finally { rmSync(dir, { recursive: true, force: true }) }
EOF
```
实跑输出：
```text
problems: []
okLine: fix-evidence ×1 张新已修卡（改动面真实 + 红/绿齐 + 证据提交改到改动面）
```

## 根因与证据
- `checks/gates/fix-evidence.ts:75`：`const INLINE_EVAL_FLAG = /^(?:-e|--eval(?:=.*)?|-p|--print(?:=.*)?|--help|-h)$/` —— 黑名单不含 `--version`（也不含 `-v` 等）。
- `:144-147`：`if (tokens.some(token => INLINE_EVAL_FLAG.test(token))) return …` 只在命中黑名单时拒绝；没命中就 `return validateEvidenceArgs(args.slice(2))`。`pnpm exec tsx --version` 的 `args = ['tsx','--version']` → `args.slice(2) = []` → `validateEvidenceArgs([])` 空循环 → 通过。
- 对照 `validateEvidenceArgs` 的语义：只检查「带路径的参数」是否存在于 tests/checks/tools 面；无路径参数的 flag 命令天然绕开。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#12`（文档 / 生成物 / 契约）与 `#2`（门禁自身）。
- 同类排查：`INLINE_EVAL_FLAG` 是黑名单而非「必须有入口脚本」的白名单；同类无入口参数命令（`pnpm exec vitest --version` 等）一并放行。BUG-873 修的是 `-e`/`--eval` 等；本轮实测的是未覆盖的 `--version`。`tests/checks/fix-evidence.test.ts` 未见该形状的负例。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码）：把判据从黑名单改为「`pnpm exec <bin>` 后必须有一个 tests/checks/tools 面的脚本入口参数」；或把 `--version`/`-v` 等无入口 flag 纳入 INLINE_EVAL_FLAG。补「pnpm exec tsx --version 不得当红/绿证据」的负例。
- 材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（修复证据门禁假绿）。

## 已修判定
- 上述夹具（红/绿写成 `pnpm exec tsx --version`）不再通过（fail）；真正的 `pnpm test tests/demo.spec.ts` 仍绿。

## 修复证据

- 改动面：`checks/gates/fix-evidence.ts`、`tests/checks/fix-evidence.test.ts`
- 红：修复前 `pnpm test:checks tests/checks/fix-evidence.test.ts` 的 BUG-925 回归断言失败（原复现命令实跑红）。
- 绿：接回修复后同一 `pnpm test:checks tests/checks/fix-evidence.test.ts` 通过（绿）。
- 提交：commit 055aefea9dfc6d1069694faea126f5b939ad7769
