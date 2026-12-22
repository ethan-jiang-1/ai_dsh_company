---
status: 已修
severity: P0
opened: 2026-12-23
---

# BUG-1001：BUG-975 不完整修复：非 !delivered 写入路径仍静默驱逐未投递 pendingOwnerAnswers

> 严重级别：P0（阻断）｜发现：2026-12-23｜状态：已修（a3379f81）｜授权：用户 2026-12-23「一口气全部修完，静默自主推进，遇到困难自行克服」｜审查：research subagent 327a6954 — 盲审通过（0 blocker）
>
> **留痕**：commit a3379f81
> 来源：第六轮只报不修，详见 [研究题名页](../../research/bug-hunt-round6/README.md)

## 症状
当 `collaboration-inbox.json` 超过 1MB 且 `pendingOwnerAnswers` 为最大字节桶时，任何非 `!delivered` 写入（`suggestion`/`signoff`/`duty-correction`/`delivered:true` `owner-answer`）都会直接调 `boundCollaborationInbox()`，删掉未投递的 `pendingOwnerAnswers[0]` 且照常推进 `lastNoticeSeq`，永久丢失人类答复。

## 运行面
lib/host（协作收件箱）

## 复现
```sh
node --import tsx/esm -e "import { boundCollaborationInbox } from './packages/company-pack/src/lib/company/collaboration-inbox.ts'; const t='x'.repeat(3000); const p=Array.from({length:200},(_,i)=>({noticeId:'n-'+i,consultId:'c-'+i,toSeat:'ceo',requesterSessionId:'s1',answer:t,receivedAt:'2026-12-22T00:00:00Z',correlationId:'r-'+i})); const s=Array.from({length:180},(_,i)=>({id:'s-'+i,fromSeat:'cmo',role:'ceo',slug:'s-'+i,summary:t,status:'adopted',receivedAt:'2026-12-22T00:00:00Z'})); const b=boundCollaborationInbox({schema:1,lastNoticeSeq:50,seenNoticeIds:[],outboundConsults:[],suggestions:s,corrections:[],signoffRequests:[],dutyAnswered:[],pendingOwnerAnswers:p}); console.log(p.length, '->', b.pendingOwnerAnswers.length, 'sug:', b.suggestions.length)"
# 输出：200 -> 158 sug: 160（丢弃 42 条未投递人类答复）
```

## 根因与证据
`packages/company-pack/src/lib/company/collaboration-inbox.ts:422-444` 按最大字节桶选目标，无视 `EVICTION_BUCKET_PRIORITY` 与条目是否已结（`isSettledInboxEntry`），找不到已结项就设 `dropIdx = 0`；`host/company-node/collaboration-inbox-store.ts:40-46` 无条件走 `boundCollaborationInbox`，`notice-router.ts:119-134` 仅在 `if (!delivered)` 做反压。

## 失败类与同类排查
容量驱逐不变量违背 / 静默丢数据（RE-31 Ch.03）。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
`boundCollaborationInbox` 改为先在所有桶中驱逐已结条目（按优先级），仅当全桶均无已结条目时才按优先级兜底，并对 `pendingOwnerAnswers` 实施全局反压/拒推进水位。

## 已修判定
上述 200 条未投递 + 180 条已结复现中，`pendingOwnerAnswers` 保持 200 条，优先驱逐已结 `suggestions`。

## 修复证据

- 改动面：`packages/company-pack/src/lib/company/collaboration-inbox.ts`
- 红：修复前 `pnpm exec vitest run tests/lib/company/collaboration-inbox.spec.ts` BUG-1001 驱逐 41 条未投递 pendingOwnerAnswers
- 绿：改为两阶段驱逐（全局按优先级先清已结条目，再避开 pendingOwnerAnswers 清最大桶）后 `pnpm exec vitest run tests/lib/company/collaboration-inbox.spec.ts` 绿
- 提交：commit a3379f81
