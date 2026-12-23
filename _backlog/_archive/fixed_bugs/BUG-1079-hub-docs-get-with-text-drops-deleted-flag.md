---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1079：hub-docs.ts getHubDocWithText 丢弃 doc.deleted 并硬编码 deleted: false（BUG-967 遗漏）

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（5f20993d）｜授权：用户 2026-12-23「按照这个repo修复bug的流程, 静默自主推进，遇到困难自行克服，直到所有bug全部解决」｜审查：agent（独立盲审 30f51018）— 修复全部 2 处 blocker（consult-http 读体前同步挂断连监听消除竞态、duty-shell/duty-agent 补超时中止与 watchOwnerAnswer TTL/上限淘汰及 toolNames 回收/上限断言）及高价值 NIT 后复验通过
>
> **留痕**：commit 5f20993d
> 来源：第七轮只报不修，详见 [研究题名页](../../research/bug-hunt-round7/README.md)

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
`BUG-967` 不完整修复（RE-31 Ch.05/07）。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
`getHubDocWithText` 返回并传播 `deleted: boolean`；为 `true` 时走本地 tombstone/删除分支而非写入空文件。

## 已修判定
`listHubDocs` 后 `GET /docs/:path` 返回 `deleted: true` 时不写空文件、不记录 `deleted: false` 基线。

## 修复证据

- 改动面：`packages/company-pack/src/host/company-node/hub-docs.ts`
- 红：修复前 `pnpm exec vitest run tests/host/company-node/hub-docs.spec.ts` BUG-1079 GET /docs/:path 返回 deleted:true 时被写空文件并记 deleted:false
- 绿：修复后 `pnpm exec vitest run tests/host/company-node/hub-docs.spec.ts` getHubDocWithText 透传 deleted，复用 applyTombstone 走删除分支
- 提交：commit 5f20993d
