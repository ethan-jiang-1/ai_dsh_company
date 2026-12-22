---
status: 调查中
severity: P1
opened: 2026-12-23
---

# BUG-1026：appendUpgradeLog 绕过全局写闸与 targetWorkspaceWriteBlockReason

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：调查中
> 来源：第六轮只报不修，详见 [研究题名页](../research/bug-hunt-round6/README.md)

## 症状
调用 `appendUpgradeLog(workspace, msg)` 时未校验写闸或目标盘 manifest 冻结状态，会在 v99/损坏盘创建 `.dsh-company/logs/` 并追加日志。

## 运行面
host（run-bundle）

## 复现
```sh
sed -n '56,63p' packages/company-pack/src/host/run-bundle/bundle-manifest.ts
# 仅检查 companyFileProblem === 'unsafe'
```

## 根因与证据
`packages/company-pack/src/host/run-bundle/bundle-manifest.ts:58-61` 与 `host/logging/rotating-log.ts:23`。

## 失败类与同类排查
只读冻结绕过 / 未授权副作用（RE-31 Ch.07）。（[failure classes](../../tests/failure-classes.md)）。

## 修复方案与范围
写入前检查 `companyWriteBlockReason() === null && targetWorkspaceWriteBlockReason(workspace) === null`。

## 已修判定
写闸开启或目标盘为 v99/损坏时 `appendUpgradeLog` 为零磁盘副作用。
