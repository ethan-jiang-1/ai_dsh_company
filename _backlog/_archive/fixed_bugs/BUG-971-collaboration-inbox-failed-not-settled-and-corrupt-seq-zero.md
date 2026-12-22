---
status: 已修
severity: P1
opened: 2026-12-22
---

# BUG-971：collaboration-inbox 驱逐逻辑漏判 failed 为终态，且坏 lastNoticeSeq 静默折 0

> 严重级别：P1（重要）｜发现：2026-12-22｜状态：已修（f63c6380）｜授权：用户 2026-12-22「set up goal 静默自主推进，直到所有bug全部修复」｜审查：research subagents bc2f5a8d (B6) & d679ca98 (B7) — 盲审抓出 pendingOwnerAnswers 1MB 反压、run.finally 提前删键、pollSignal 死重试与 parentId trim 残留，全部修复复核；140/140 + typecheck 绿
>
> **留痕**：commit f63c6380

## 症状
1) BUG-893 新增 `status: "failed"` 后 `isSettledInboxEntry` 未同步，超 1MB 时 `boundCollaborationInbox` 先删活 `"needs-owner"` 保留死 `"failed"`；2) `parseCollaborationInboxResult` 对 `"lastNoticeSeq": "10"` 返回 `{ ok: true, snapshot: { lastNoticeSeq: 0 } }` 破坏水位单调。

## 运行面
lib（``（L））

## 复现
```sh
pnpm exec tsx runtime/tmp/round5/verify-batch1.ts
# 输出：
# C-bonus parseInbox corrupt lastNoticeSeq: { ok: true, snapshot: { ..., lastNoticeSeq: 0 } }
# C12 live needs-owner kept?: false remaining failed: 248 bytes before: 1205986 max: 1000000
```

## 根因与证据
枚举扩展未同步驱逐分类；解析器将非法水位静默兜底为 `0`。另 `deriveFourBuckets` 内 `colleagueSuggestions.sort`（第 1052-1056 行）不反对称；`clipInboxStrings`（第 333-342 行）会截断 ID 与劈裂代理对。

## 失败类与同类排查
Lossy Projection / 不变量破损。第四轮候选复核确认。

## 修复方案与范围
`isSettledInboxEntry` 将 `"failed"` 归入终态；非法 `lastNoticeSeq` 返回损坏错误（fail-closed）。

## 已修判定
1MB 压测优先驱逐 `"failed"` 而保留 `"needs-owner"`；非非负整数水位返回 `{ ok: false }`。

## 修复证据

- 改动面：`packages/company-pack/src/lib/company/collaboration-inbox.ts`
- 红：修复前 `pnpm exec vitest run tests/lib/company/collaboration-inbox.spec.ts` BUG-971 failed 漏归终态且坏水位折 0
- 绿：补 failed 终态、坏 lastNoticeSeq 返 ok:false 并修复 sort 反对称后 `pnpm exec vitest run tests/lib/company/collaboration-inbox.spec.ts` 绿
- 提交：commit f63c6380
