---
status: 调查中
severity: P1
opened: 2026-12-23
---

# BUG-1079：hub-docs.ts getHubDocWithText 丢弃 doc.deleted 并硬编码 deleted: false（BUG-967 遗漏）

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：调查中
>
> 来源：第七轮只报不修，详见 [研究题名页](../research/bug-hunt-round7/README.md)

## 症状
`listHubDocs` 返回 `deleted: false` 后，若在 `GET /docs/:path` 前文件被删除（返回 `deleted: true, text: ''`），`getHubDocWithText` 丢弃 `deleted` 标志，本地被空字符串覆写且同步基线被记成 `deleted: false`。

## 运行面
host（company-node / hub-docs）

## 复现
```sh
sed -n '372,390p;440,456p' packages/company-pack/src/host/company-node/hub-docs.ts
# 定位：getHubDocWithText 丢弃 doc.deleted；:388 硬编码 deleted: false
```

## 根因与证据
`packages/company-pack/src/host/company-node/hub-docs.ts`（行 372-388,441-455） 未将 `fetched.deleted` 传入删除分支与基线记录。

## 失败类与同类排查
`BUG-967` 不完整修复（RE-31 Ch.05/07）。（[failure classes](../../tests/failure-classes.md)）。

## 修复方案与范围
`getHubDocWithText` 返回并传播 `deleted: boolean`；为 `true` 时走本地 tombstone/删除分支而非写入空文件。

## 已修判定
`listHubDocs` 后 `GET /docs/:path` 返回 `deleted: true` 时不写空文件、不记录 `deleted: false` 基线。
