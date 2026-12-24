---
status: 已修
severity: P0
opened: 2026-12-24
---

# BUG-1135：`gate-wiring` 只查 import 接线、不查 `GATE_MODULES` 调用表 → 门禁可被静默摘掉仍报「零静默哑弹」

> 严重级别：P0（阻断）｜发现：2026-12-24｜状态：已修（63de1b9461b7b124e2be5127430eff9ef0a11354）｜授权：用户 2026-12-24（先提交并授权分批修复全部第八轮缺陷卡，静默自主推进直至全部修复）｜审查：agent（独立盲审 63de1b94）— PASS（blocker 0；首轮 2 个 blocker 已修复复验清零）
>
> **留痕**：commit 63de1b9461b7b124e2be5127430eff9ef0a11354
> 来源：第八轮（先只报不修后授权全修），详见 [研究题名页](../../research/bug-hunt-round8/README.md)

## 症状
把任一门禁从 `checks/run-gates.ts` 的 `GATE_MODULES` 调用表里删掉（保留 `import` 与解构），`gate-wiring` 仍然 PASS 并打印「接线一致，零静默哑弹」，而该门禁在 `pnpm verify` 全量跑里永不执行。门禁存在的唯一目的就是防这种静默哑弹。

## 运行面
checks/gates（gate-wiring）＋ checks/run-gates.ts

## 复现
```sh
node --import tsx/esm -e "
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
const root = process.cwd()
const runner = readFileSync(join(root, 'checks/run-gates.ts'), 'utf8')
const wired = (t) => new Set([...t.matchAll(/(?:from\s+|import\()\s*'\.\/gates\/([\w.-]+)\.(?:mjs|ts)'/g)].map(m => m[1] ?? ''))
const files = readdirSync(join(root, 'checks/gates'), { withFileTypes: true })
  .filter(e => e.isFile() && /\.(?:mjs|ts)\$/.test(e.name) && !e.name.endsWith('.d.ts')).map(e => e.name)
const orphans = (t) => files.filter(n => !wired(t).has(n.replace(/\.(?:mjs|ts)\$/, '')))
console.log('baseline orphans:', orphans(runner).length)
const mutated = runner.replace(/^\s*\['cordis-health', cordisHealth\],\$/m, '')
console.log('call-table entry removed:', mutated !== runner)
console.log('orphans after removal:', orphans(mutated).length, orphans(mutated))
console.log('cordis-health still in --only id set:', [...mutated.matchAll(/^\s*\['([a-z0-9-]+)',/gm)].map(m => m[1]).includes('cordis-health'))"
# 实测输出：
# baseline orphans: 0
# call-table entry removed: true
# orphans after removal: 0 []
# cordis-health still in --only id set: false
```

## 根因与证据
`checks/gates/gate-wiring.ts:36-46` 的 `wired` 集合只来自 `(?:from\s+|import\()\s*'\.\/gates\/…'` 字面量；`checks/run-gates.ts:308-367` 的 `GATE_MODULES` 是独立的手写调用表，注释自陈「静态 import 块仍是 gate-wiring 门禁的唯一接线证据」。门禁与调用表之间没有任何机械对拍。

整轮实跑（临时 clone，只从 `GATE_MODULES` 删掉 `['security-scan', securityScan]`）：`--list` 输出 57 门、`security-scan` 出现 0 次；同一棵树在 `packages/company-pack/content/` 落一份合成 OPENSSH 私钥后跑整轮 `verify`，输出里 `security-scan` 依然 0 次（未摘除时该门禁会 `FAIL security-scan: 拦提交：a2=2`），而 `gate-wiring` 仍打印 `PASS gate-wiring ×58/58（接线一致，零静默哑弹，未超封顶，留证 58/58）`。定级依据：与已修 BUG-1113（同族门禁失明）同级——安全门被静默摘掉而自检报「零静默哑弹」。

## 失败类与同类排查
门禁失明 / 判据与执行面分裂（[failure classes](../../../tests/failure-classes.md)）。同类排查：其它「声明 ≠ 被执行」的注册表——`tools/lib/core/asset-lanes.ts` 的 `lanes` 声明与 `SURFACE_LANE_ASSETS` 派生、`checks/INDEX.generated.md` 与真实入口。

## 修复方案与范围

实际落地（commit 63de1b9461b7b124e2be5127430eff9ef0a11354）：gate-wiring 除 import 接线外，增查 GATE_MODULES 调用表与门禁文件双向相等、id 不重复，以及变量与 Promise.all 动态 import 位置绑定一致。


## 已修判定
从 `GATE_MODULES` 删掉任一项（保留 import）后 `pnpm verify` 的 `gate-wiring` 必须 FAIL，并点名被摘掉的门禁。

## 修复证据

- 改动面：`checks/gates/gate-wiring.ts`、`tests/checks/gates-negative.test.ts`
- 红：修复前（未修改产品代码、仅加入带 BUG-1135 的回归测试）运行 `pnpm exec vitest run --config vitest.checks.config.ts tests/checks/gates-negative.test.ts` 实测非零退出（从 GATE_MODULES 删掉 cordis-health 后 gate-wiring 仍 OK）
- 绿：修复后运行同一条 `pnpm exec vitest run --config vitest.checks.config.ts tests/checks/gates-negative.test.ts` 实测通过（40/40 passed（含删行、错绑、重复 id 三负例）；盲审复验通过）
- 提交：commit 63de1b9461b7b124e2be5127430eff9ef0a11354
