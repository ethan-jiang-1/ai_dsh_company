---
status: 已修
severity: P0
opened: 2026-12-24
---

# BUG-1169：`coverage-ratchet --summary <任意 json>` 零测试执行即 PASS——棘轮可被一个 flag 静默关闭

> 严重级别：P0（阻断）｜发现：2026-12-24｜状态：已修（63de1b9461b7b124e2be5127430eff9ef0a11354）｜授权：用户 2026-12-24（先提交并授权分批修复全部第八轮缺陷卡，静默自主推进直至全部修复）｜审查：agent（独立盲审 63de1b94）— PASS（blocker 0；首轮 2 个 blocker 已修复复验清零）
>
> **留痕**：commit 63de1b9461b7b124e2be5127430eff9ef0a11354
> 来源：第八轮（先只报不修后授权全修），详见 [研究题名页](../../research/bug-hunt-round8/README.md)

## 症状
`--summary <path>` 走 `valueOf` 接受任意路径，没有任何「这份摘要来自真实覆盖率运行」的校验（无 HEAD / tree 绑定、无签名、无 `generatedAt` 检查）；而 `!has('--summary')` 才跑测试，所以带 `--summary` 就**完全不跑测试**。实测：按 `checks/lib/coverage-baseline.json` 的 302 个键生成一份「每个文件都等于基线值」的假摘要，`coverage-ratchet` 0.24 秒 `PASS`、exit 0；把其中一个文件改成 99% 立刻 `FAIL [regressed]`（证明判据本身没坏，被绕过的是「数值从哪来」）。同族：`canReuseCoverageCache` 的 `cache-meta.json` 与 `coverage-summary.json` 都在 gitignored 的 `runtime/cache/coverage-ratchet/`，互相绑定但都无出处绑定，同样可伪造「复用同 HEAD 覆盖率缓存」的假绿。

## 运行面
checks/audit（coverage-ratchet）＋ checks/lib（coverage-baseline）

## 复现
```sh
node --import tsx/esm -e "
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
const root = process.cwd()
const b = JSON.parse(readFileSync('checks/lib/coverage-baseline.json','utf8'))
const s = { total: { statements: { pct: 100 }, branches: { pct: 100 } } }
for (const [f, m] of Object.entries(b.files ?? {})) s[root + '/' + f] = { statements: { pct: m.statements }, branches: { pct: m.branches } }
mkdirSync('runtime/tmp/r8-repro', { recursive: true })
writeFileSync('runtime/tmp/r8-repro/fake-summary-equal.json', JSON.stringify(s))
console.log('baseline files:', Object.keys(b.files ?? {}).length)"
node --import tsx/esm checks/audit/coverage-ratchet.ts --summary runtime/tmp/r8-repro/fake-summary-equal.json; echo "exit=$?"
# 实测输出：
# baseline files: 302
# coverage-ratchet: PASS（302 文件；基线 2026-12-08；豁免 4 条）
# exit=0        ← 零测试执行，0.24s
```

## 根因与证据
`checks/audit/coverage-ratchet.ts:90`（`const summaryPath = valueOf('--summary') ?? defaultSummary`）、`:119`（`if (!has('--summary') && !has('--from-existing'))` 才跑覆盖率）、`:213-219`（直接把 `summaryPath` 当实测读进 `indexCoverage` 再 `compareCoverage`）；`checks/lib/coverage-baseline.ts:229-241` 的 `canReuseCoverageCache` 只比对 `cache-meta.json` 的 headSha 与 summary sha256，而两者都在 gitignored `runtime/`。

## 失败类与同类排查
度量出处无校验 / 棘轮只判数值不判来源（[failure classes](../../../tests/failure-classes.md)）。同族：BUG-1133 / BUG-1134（`runtime/cache/verify/` 归档缓存可伪造）、BUG-1170（`--bootstrap` 旁路）。同类排查：其它吃外部产物的判据（`checks/audit/flake-audit.ts --summarize`、`checks/audit/refactor-drift-audit.ts --hashes`、`checks/lanes/replay.e2e.ts` 的 sidecar）。

## 修复方案与范围

实际落地（commit 63de1b9461b7b124e2be5127430eff9ef0a11354）：彻底废除 runtime/cache 下 cache-meta/summary 复用跳过测试的路径（默认也每次真跑全量覆盖率）；--summary（含 = 形态）与 --from-existing 一律 exit 2 拒收；空摘要 fileCount 0 拒收。


## 已修判定
伪造的覆盖率摘要在 `coverage-ratchet` 下必须 FAIL（或被拒收），且带 `--summary` 时不会跳过测试执行。

## 修复证据

- 改动面：`checks/audit/coverage-ratchet.ts`、`tests/checks/audit-scripts.test.ts`
- 红：修复前（未修改产品代码、仅加入带 BUG-1169 的回归测试）运行 `pnpm exec vitest run --config vitest.checks.config.ts tests/checks/audit-scripts.test.ts` 实测非零退出（--summary 假摘要 0 测试返回 PASS、--summary= 内联绕过进真跑分支并误读假摘要）
- 绿：修复后运行同一条 `pnpm exec vitest run --config vitest.checks.config.ts tests/checks/audit-scripts.test.ts` 实测通过（5/5 passed；盲审用假 pnpm shim 验证 --summary/--summary=/ --from-existing 均 exit 2 且 0 次真跑）
- 提交：commit 63de1b9461b7b124e2be5127430eff9ef0a11354
