---
status: 已修
severity: P0
opened: 2026-12-23
---

# BUG-1111：repo-closed.ts safeGitlinks 与 runCheckIgnore 吞掉 git 错误返回空集，致 4 道门禁假绿

> 严重级别：P0（阻断）｜发现：2026-12-23｜状态：已修（bba2fcc2）｜授权：用户 2026-12-23「按照这个repo修复bug的流程, 静默自主推进，遇到困难自行克服，直到所有bug全部解决」｜审查：16ba71a7 (7 BLOCKERs fixed: replay-scene-liveness skip narrowing, repo-closed corrupt .git & worktreeDirSet/FileSet fail-closed, company-root-carriers tools/ alias bypass, cordis-health lexical const scope + T*T + overflow, company-static-audit ({}) catch / mutable Map-Set / destructured header / globalThis.process.getBuiltinModule, pack-shape reference path, and full regression tests)
>
> **留痕**：commit bba2fcc2
> 来源：第七轮只报不修，详见 [研究题名页](../../research/bug-hunt-round7/README.md)

## 症状
当 `git check-ignore` 非 0/1 退出（锁文件/损坏索引/`ENOBUFS`）或 `indexGitlinks` 抛错时，`repo-closed.ts` 静默返回 `new Set()` / `[]`，让 `md-links`、`bare-path`、`retired-path` 与 `layout-block` 把被 gitignore 的本地文件全部放行假绿。

## 运行面
checks（门禁底座）

## 复现
```sh
sed -n '50,62p;90,104p;168,194p' checks/gates/lib/repo-closed.ts
# 定位：safeGitlinks catch 返回 []；runCheckIgnore 出错/status∉{0,1} 返回 new Set()
```

## 根因与证据
`checks/gates/lib/repo-closed.ts`（行 51-59,92-101,170-191） 子进程失败一律 fail-open。

## 失败类与同类排查
门禁底座 fail-open 假绿（RE-51 Ch.05 / RE-31 Ch.07）。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
对 `result.error` / 异常退出码与 `indexGitlinks` 异常显式抛错或返回失败判据，交由门禁 `fail()`。

## 已修判定
模拟 `git check-ignore` 返回 exit 128 时 4 道门禁全部红灯阻断。

## 修复证据

- 改动面：`checks/gates/lib/repo-closed.ts`、`tests/checks/round7-gate-hardening.test.ts`
- 红：修复前 `pnpm exec vitest run --config vitest.checks.config.ts tests/checks/round7-gate-hardening.test.ts` git check-ignore / rev-parse 失败被静默吞成空集或 null
- 绿：修复后 `pnpm exec vitest run --config vitest.checks.config.ts tests/checks/round7-gate-hardening.test.ts` 13/13 passed（fail-closed 显式抛错）
- 提交：commit bba2fcc2
