---
status: 调查中
severity: P0
opened: 2026-12-24
---

# BUG-1169：`coverage-ratchet --summary <任意 json>` 零测试执行即 PASS——棘轮可被一个 flag 静默关闭

> 严重级别：P0（阻断）｜发现：2026-12-24｜状态：调查中
>
> 来源：第八轮只报不修，详见 [研究题名页](../research/bug-hunt-round8/README.md)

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
度量出处无校验 / 棘轮只判数值不判来源（[failure classes](../../tests/failure-classes.md)）。同族：BUG-1133 / BUG-1134（`runtime/cache/verify/` 归档缓存可伪造）、BUG-1170（`--bootstrap` 旁路）。同类排查：其它吃外部产物的判据（`checks/audit/flake-audit.ts --summarize`、`checks/audit/refactor-drift-audit.ts --hashes`、`checks/lanes/replay.e2e.ts` 的 sidecar）。

## 修复方案与范围
`--summary` 必须校验出处（绑定 `cache-meta.json` 的 headSha + summary sha256 + 生成时间），或只允许 `--from-existing` 走受校验缓存；CI 不得传 `--summary`。

## 已修判定
伪造的覆盖率摘要在 `coverage-ratchet` 下必须 FAIL（或被拒收），且带 `--summary` 时不会跳过测试执行。
