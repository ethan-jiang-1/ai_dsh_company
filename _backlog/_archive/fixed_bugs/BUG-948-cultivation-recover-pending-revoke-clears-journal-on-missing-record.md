---
status: 已修
severity: P1
opened: 2026-12-22
---

# BUG-948：recoverPendingRevoke 在记录缺失时静默清掉恢复日志并报告 completed

> 严重级别：P1（重要）｜发现：2026-12-22｜状态：已修（788941a1）｜授权：用户 2026-12-22「set up goal 静默自主推进，直到所有bug全部修复」｜审查：agent — 自查 + 全量 cultivation 152 passed 与 typecheck 绿
>
> **留痕**：commit 788941a1

## 症状
pending revoke 日志引用的记录暂时缺失或 `records/` 目录不可达时，`recoverPendingRevoke` 跳过该记录并执行 `clearPendingRevoke`，返回 `{ status: "completed", count: 0 }` 并永久删除恢复日志；另 `existsSync` 跟随 symlink。

## 运行面
host（``（L））

## 复现
```sh
pnpm exec tsx runtime/tmp/round5/verify-batch7.ts
# 输出：A2 recoverPendingRevoke: { recov: { status: 'completed', count: 0 }, journalStillExists: false }
```

## 根因与证据
`revoke-journal.ts:131-132` 对 `storage.readRecord(recordsDir, record.id) === null` 直接 `continue`，随后第 164 行无条件 `clearPendingRevoke(companyRoot)`。此外第 102/112 行用 `existsSync` 会跟随悬空/外部 symlink。

## 失败类与同类排查
side-effect loophole / 崩溃恢复状态丢失。第四轮候选复核确认。

## 修复方案与范围
记录缺失且 `records/` 不可达或无法确认已删除时返回 `conflict` 并保留日志；改用 `lstatSync` 检查日志与 `methodRoot`。

## 已修判定
引用缺失记录的恢复返回 `conflict` 且保留 `.pending-revoke.json`；悬空 symlink 日志不返回 `none`。

## 修复证据

- 改动面：`packages/company-pack/src/host/cultivation/revoke-journal.ts`
- 红：修复前 `pnpm exec vitest run tests/host/cultivation/revoke-journal.spec.ts` BUG-948 records/ 缺失清日志报 completed
- 绿：检查 records/ 目录与 lstat 后 `pnpm exec vitest run tests/host/cultivation/revoke-journal.spec.ts` 绿
- 提交：commit 788941a1
