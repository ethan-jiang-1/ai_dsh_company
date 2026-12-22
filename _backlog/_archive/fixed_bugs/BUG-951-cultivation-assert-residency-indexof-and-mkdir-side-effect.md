---
status: 已修
severity: P2
opened: 2026-12-22
---

# BUG-951：assertCompanyResidency 用 indexOf 误截根且在空盘 purgeArchive 等无操作路径建目录

> 严重级别：P2（次要）｜发现：2026-12-22｜状态：已修（788941a1）｜授权：用户 2026-12-22「set up goal 静默自主推进，直到所有bug全部修复」｜审查：agent — 自查 + 全量 cultivation 152 passed 与 typecheck 绿
>
> **留痕**：commit 788941a1

## 症状
若工作区祖先路径含 `.dsh-company`，`indexOf` 截到外层目录；且 `purgeArchive`/`updateRecordFile`/`archiveRecordFile` 在目标不存在前就调用 `create=true`，在全新空盘上执行 `purgeArchive` 会创建 `.dsh-company/cultivation/`。

## 运行面
host（``（L））

## 复现
```sh
pnpm exec tsx runtime/tmp/round5/verify-batch5.ts
# 输出：A6 purgeArchive created dirs on empty ws?: { purged: { removed: 0, failed: 0 }, created: true }
```

## 根因与证据
`cultivation-storage.ts:95` 使用 `path.indexOf(marker)` 而非 `lastIndexOf`；且第 391、436、475 行在存在性检查前即以 `create=true` 调用 `ensureCompanyDir`。

## 失败类与同类排查
ParseGap / side-effect loophole（只读/空操作产生磁盘副作用）。

## 修复方案与范围
改用 `lastIndexOf(marker)`，并将 `create=true` 推迟到实际写入前（`purgeArchive`、`updateRecordFile`、`archiveRecordFile` 目标缺失时直接返回）。

## 已修判定
空工作区调用 `purgeArchive` 不创建 `.dsh-company/cultivation/`；嵌套 `.dsh-company` 路径解析到最内层工作区。

## 修复证据

- 改动面：`packages/company-pack/src/host/cultivation/cultivation-storage.ts`
- 红：修复前 `pnpm exec vitest run tests/host/cultivation/revoke-journal.spec.ts` BUG-951 空盘 purgeArchive 建目录
- 绿：改 lastIndexOf 与延迟 create=true 后 `pnpm exec vitest run tests/host/cultivation/revoke-journal.spec.ts` 绿
- 提交：commit 788941a1
