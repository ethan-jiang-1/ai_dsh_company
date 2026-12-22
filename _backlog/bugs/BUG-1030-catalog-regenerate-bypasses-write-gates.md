---
status: 调查中
severity: P1
opened: 2026-12-23
---

# BUG-1030：regenerateCatalog 备份损坏索引前未检查全局与目标盘写闸

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：调查中
> 来源：第六轮只报不修，详见 [研究题名页](../research/bug-hunt-round6/README.md)

## 症状
全局写闸阻塞或目标盘 `bundle.json` 为 v99/损坏时，调 `regenerateCatalog` 仍执行 `backupUnreadableCatalog` 的 `copyFileSync`/`renameSync`，违反冻结保护。

## 运行面
host（成品目录）

## 复现
```sh
sed -n '180,215p' packages/company-pack/src/host/ledger/catalog.ts
# 函数入口未调 assertCompanyWritesAllowed / targetWorkspaceWriteBlockReason
```

## 根因与证据
`packages/company-pack/src/host/ledger/catalog.ts:182-235`（对比同文件 `:281`）。

## 失败类与同类排查
未授权副作用 / 冻结绕过。（[failure classes](../../tests/failure-classes.md)）。

## 修复方案与范围
在执行任何备份或建目录前统一检查全局写闸与 `targetWorkspaceWriteBlockReason`。

## 已修判定
冻结/v99 盘上 `regenerateCatalog` 不创建或重命名 `deliverables-index.json.bak`。
