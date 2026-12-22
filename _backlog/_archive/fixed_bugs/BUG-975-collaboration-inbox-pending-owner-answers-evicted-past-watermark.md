---
status: 已修
severity: P1
opened: 2026-12-22
---

# BUG-975：pendingOwnerAnswers 满 50 被静默驱逐，而 lastNoticeSeq 已越过造成答复永久丢失

> 严重级别：P1（重要）｜发现：2026-12-22｜状态：已修（f63c6380）｜授权：用户 2026-12-22「set up goal 静默自主推进，直到所有bug全部修复」｜审查：research subagents bc2f5a8d (B6) & d679ca98 (B7) — 盲审抓出 pendingOwnerAnswers 1MB 反压、run.finally 提前删键、pollSignal 死重试与 parentId trim 残留，全部修复复核；140/140 + typecheck 绿
>
> **留痕**：commit f63c6380

## 症状
请求方会话离线期间累计 51 条 `owner-answer` 通知后，第 1 条未投递答复被 `capRecent`（50）静默丢弃，但 `lastNoticeSeq` 已推进到 51，Hub 永不再重投。

## 运行面
lib / host（``（L）；`notice-router.ts:95-107`）

## 复现
```sh
pnpm exec tsx runtime/tmp/round5/verify-batch4.ts
# 输出：D7 pendingOwnerAnswers dropped #1 while seq=51: { len: 50, has1: false, has51: true, lastNoticeSeq: 51 }
```

## 根因与证据
`queuePendingOwnerAnswer` 对未投递关键答复套用 `capRecent`（50），而 `routeIncomingHubNotice` 仍推进 `lastNoticeSeq` 与 `seenNoticeIds`。

## 失败类与同类排查
边界截断 / 永久丢数据。

## 修复方案与范围
队列满时实施反压（暂不推进水位）或对未投递 `owner-answer` 免除 `capRecent` 驱逐。

## 已修判定
51 条离线 `owner-answer` 后第 1 条不丢失，或水位未越过未入队条目。

## 修复证据

- 改动面：`packages/company-pack/src/lib/company/collaboration-inbox.ts`、`packages/company-pack/src/host/company-node/notice-router.ts`
- 红：修复前 `pnpm exec vitest run tests/lib/company/collaboration-inbox.spec.ts tests/host/company-node/collaboration-inbox-store.spec.ts` BUG-975 pendingOwnerAnswers 满 50 或 1MB 被驱逐且推进水位
- 绿：读写路径取消 capRecent(50) 并在 1MB 边界反压水位后 `pnpm exec vitest run tests/lib/company/collaboration-inbox.spec.ts tests/host/company-node/collaboration-inbox-store.spec.ts` 绿
- 提交：commit f63c6380
