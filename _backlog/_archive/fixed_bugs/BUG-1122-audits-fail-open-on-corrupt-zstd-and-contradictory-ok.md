---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1122：authorship/quality-loop 审计在损坏 .jsonl.zstd/空目标下 fail-open 退出 0，且 3 门禁 fail 后仍打 ok

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（bba2fcc2）｜授权：用户 2026-12-23「按照这个repo修复bug的流程, 静默自主推进，遇到困难自行克服，直到所有bug全部解决」｜审查：16ba71a7 (7 BLOCKERs fixed: replay-scene-liveness skip narrowing, repo-closed corrupt .git & worktreeDirSet/FileSet fail-closed, company-root-carriers tools/ alias bypass, cordis-health lexical const scope + T*T + overflow, company-static-audit ({}) catch / mutable Map-Set / destructured header / globalThis.process.getBuiltinModule, pack-shape reference path, and full regression tests)
>
> **留痕**：commit bba2fcc2
> 来源：第七轮只报不修，详见 [研究题名页](../../research/bug-hunt-round7/README.md)

## 症状
`authorship-audit.ts` 与 `quality-loop-audit.ts` 解压失败返回 `''` 把真实违规降级为 `unknown`/warning 并 exit 0；`quality-loop-audit.ts` 0 目标打印「跳过（不是通过）」却 exit 0；`md-utf8`/`presets`/`preset-row-deps` 在 `fail()` 后仍无条件输出 `PASS` 行。

## 运行面
checks（审计与门禁输出）

## 复现
```sh
sed -n '138,148p' checks/audit/authorship-audit.ts && sed -n '52,66p;385,392p' checks/audit/quality-loop-audit.ts && sed -n '38,44p' checks/gates/md-utf8.ts
```

## 根因与证据
`checks/audit/authorship-audit.ts:140-146`、`checks/audit/quality-loop-audit.ts`（行 53-65,387-390）、`checks/gates/{md-utf8.ts:41,presets.ts:60,preset-row-deps.ts:173}`；同类 `journal-audit.ts:290` 全跳过时仍 `ALL PASS`。

## 失败类与同类排查
fail-open 异常吞没 + 矛盾打印输出（RE-51 Ch.05 / RE-31 Ch.07）。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
解压失败显式计入错误并退出非 0；0 目标显式按契约报错或标 `SKIP`；3 道门禁仅在 `problems.length === 0` 时调用 `ok()`。

## 已修判定
损坏 `.zstd` 使两审计非 0 退出；空目标不再假绿；门禁 `fail()` 时同次运行零 `PASS` 行。

## 修复证据

- 改动面：`checks/gates/md-utf8.ts`、`checks/gates/presets.ts`、`checks/audit/authorship-audit.ts`、`checks/audit/quality-loop-audit.ts`、`tests/checks/round7-gate-hardening.test.ts`
- 红：修复前 `pnpm exec vitest run --config vitest.checks.config.ts tests/checks/round7-gate-hardening.test.ts` 损坏 zstd 静默退出 0、零目标伪通过且门禁 fail 后仍印 PASS
- 绿：修复后 `pnpm exec vitest run --config vitest.checks.config.ts tests/checks/round7-gate-hardening.test.ts` 13/13 passed（损坏 zstd 退出 1、零目标退出 2、fail 后零 PASS 输出）
- 提交：commit bba2fcc2
