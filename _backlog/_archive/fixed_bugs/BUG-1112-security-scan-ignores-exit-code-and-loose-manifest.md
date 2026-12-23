---
status: 已修
severity: P0
opened: 2026-12-23
---

# BUG-1112：security-scan.ts 无视 realRest 退出码且 MANIFEST 允许空对象与未登记额外文件

> 严重级别：P0（阻断）｜发现：2026-12-23｜状态：已修（bba2fcc2）｜授权：用户 2026-12-23「按照这个repo修复bug的流程, 静默自主推进，遇到困难自行克服，直到所有bug全部解决」｜审查：16ba71a7 (7 BLOCKERs fixed: replay-scene-liveness skip narrowing, repo-closed corrupt .git & worktreeDirSet/FileSet fail-closed, company-root-carriers tools/ alias bypass, cordis-health lexical const scope + T*T + overflow, company-static-audit ({}) catch / mutable Map-Set / destructured header / globalThis.process.getBuiltinModule, pack-shape reference path, and full regression tests)
>
> **留痕**：commit bba2fcc2
> 来源：第七轮只报不修，详见 [研究题名页](../../research/bug-hunt-round7/README.md)

## 症状
`security-scan.ts` 仅从 `realRest.stdout` 正则提取 `SUMMARY ... per_gate=...`，从不检查 `rest.status`（崩溃/exit 1 只要印过 SUMMARY 仍 PASS）；且指纹核验不拒 `MANIFEST.files = {}` 也不检未登记的私货文件。

## 运行面
checks（安全门禁）

## 复现
```sh
sed -n '220,256p' checks/gates/security-scan.ts
# 定位：:223-233 从不检查 rest.status；:242-253 仅遍历 manifest.files，不拒空表与额外文件
```

## 根因与证据
`checks/gates/security-scan.ts`（行 222-233,242-253）（单测 `ci-security-gates-round2.test.ts` 未覆盖外层 wrapper）。

## 失败类与同类排查
Runner/门禁次级作弊面（RE-51 Ch.05）。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
强制检查 `rest.status !== null` 且退出码与逐门汇总一致；断言 `Object.keys(manifestFiles).length > 0` 并校验目录与清单严格双向集合相等。

## 已修判定
`run-gates.ts` 打印 SUMMARY 后 exit 1 或添加未登记文件/清空清单均导致 `security-scan` 红灯。

## 修复证据

- 改动面：`checks/gates/security-scan.ts`、`tests/checks/round7-gate-hardening.test.ts`
- 红：修复前 `pnpm exec vitest run --config vitest.checks.config.ts tests/checks/round7-gate-hardening.test.ts` 忽略 realRest 非零退出码且放行空/私货 MANIFEST
- 绿：修复后 `pnpm exec vitest run --config vitest.checks.config.ts tests/checks/round7-gate-hardening.test.ts` 13/13 passed（核验退出码期望及磁盘↔MANIFEST 双向一致）
- 提交：commit bba2fcc2
