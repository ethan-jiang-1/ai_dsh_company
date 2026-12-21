---
status: 已修
severity: P1
opened: 2026-12-21
---

# BUG-873：`fix-evidence` 把 `pnpm exec tsx -e 'console.log(1)'` 这类内联求值当「可复跑红/绿证据」放行

> 严重级别：P1（重要）｜发现：2026-12-21｜状态：已修｜授权：用户 2026-12-21「bug都得修啊……静默自主执行」
>
> **留痕**：commit 8701c927008d22b43b4580c12f5053dc6dc45bf4

## 症状
`fix-evidence` 门禁要求已修卡的 `- 红：` / `- 绿：` 是「同一条可执行、可解析、非空操作」的命令。但 `pnpm exec <bin> -e '<code>'`（如 `pnpm exec tsx -e 'console.log(1)'`，无任何测试语义）在本地有该 bin 时照样 PASS——`validateEvidenceArgs` 对不含 `/` 也不是脚本后缀的 token 直接 `continue`，`pnpm exec` 分支只校验 bin 存在、不识别 `-e`。这与同文件 `:170` 把 `sh -c` 内联判为「不算可复跑证据」的规则自相矛盾：门禁可被一句 `console.log(1)` 满足。

## 运行面
`tooling`（`checks/gates/fix-evidence.ts`）。

## 复现
```sh
node --import tsx/esm --input-type=module <<'EOF'
import { mkdtempSync, mkdirSync, writeFileSync, chmodSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { run } from './checks/gates/fix-evidence.ts'
const d = mkdtempSync(join(tmpdir(), 'fixev-')); const g = (...a) => execFileSync('git', a, { cwd: d, encoding: 'utf8' })
mkdirSync(join(d, 'checks')); mkdirSync(join(d, 'node_modules/.bin'), { recursive: true }); mkdirSync(join(d, '_backlog/_archive/fixed_bugs'), { recursive: true })
writeFileSync(join(d, 'package.json'), '{"scripts":{"x":"true"}}\n')
writeFileSync(join(d, 'checks/dummy.ts'), 'export const x = 1\n')
writeFileSync(join(d, 'node_modules/.bin/tsx'), ''); chmodSync(join(d, 'node_modules/.bin/tsx'), 0o755)
g('init','-q'); g('config','user.email','a@b.c'); g('config','user.name','t'); g('add','.'); g('commit','-qm','fix')
const sha = g('rev-parse','HEAD').trim()
writeFileSync(join(d, '_backlog/_archive/fixed_bugs/BUG-500-x.md'), `---\nstatus: 已修\nseverity: P1\nopened: 2026-12-01\n---\n\n# BUG-500 x\n\n## 修复证据\n\n- 改动面：\`checks/dummy.ts\`\n- 红：\`pnpm exec tsx -e 'console.log(1)'\`\n- 绿：\`pnpm exec tsx -e 'console.log(1)'\`\n- 提交：commit ${sha}\n`)
run({ root: d, noCache: true, ok: m => console.log('OK', m), fail: (n, m) => console.log('FAIL', n, m) })
EOF
```
实跑输出：
```text
OK fix-evidence ×1 张新已修卡（改动面真实 + 红/绿齐 + 证据提交改到改动面）
```

## 根因与证据
- `checks/gates/fix-evidence.ts:127-135`：`validateEvidenceArgs` 的 `if (!target.includes('/') && !SCRIPT_FILE.test(target)) continue` 把 `-e` 与后面的代码串都跳过。
- `:136-142`：`pnpm exec` 分支只校验 `node_modules/.bin/<name>` 存在，不识别 `-e` / `--eval` / `--help` 等无入口的内联参数。
- 同文件 `:170` 已明确把 `sh -c` 内联判为「不算可复跑证据（写成脚本文件）」——同一判据对 `pnpm exec tsx -e` 没落地。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#12`（文档 / 生成物 / 契约门禁）。
- 同类排查：`pnpm exec node -e`、`pnpm exec tsx --eval`、`pnpm exec <bin> --help` 等无路径参数命令同样放行。`BUG-867` 修了 `fix-evidence` 的 `pnpm exec` 目标路径校验，`BUG-831` 是 pre-push 面，两者都没覆盖 `-e` 内联。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码；不改 `vendor/dsh/`）：`pnpm exec` 分支拒绝内联求值参数（`-e`/`--eval`/`--help`/`-p` 等），要求真正带 tests/checks 或 tools 面脚本入口；或统一「无入口参数即不合格」判据；补负例。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（修复证据门禁可被无意义命令满足 → 假绿）。

## 已修判定
- 上面 fixture 的 `fix-evidence` 输出 FAIL（拒绝内联 `-e` 命令）；真正的 `pnpm exec vitest run tests/...` 等带入口的写法仍 PASS；
- `sh -c` 既有拒绝不回归。

## 修复证据

- 改动面：`checks/gates/fix-evidence.ts`、`tests/checks/fix-evidence.test.ts`
- 红：修复前 `pnpm test:checks tests/checks/fix-evidence.test.ts` 新增的 BUG 回归断言失败（实跑红）。
- 绿：接回修复后同一 `pnpm test:checks tests/checks/fix-evidence.test.ts` 通过（绿）。
- 提交：commit 8701c927008d22b43b4580c12f5053dc6dc45bf4
