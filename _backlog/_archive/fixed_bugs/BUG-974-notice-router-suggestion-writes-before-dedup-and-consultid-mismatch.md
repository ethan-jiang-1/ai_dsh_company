---
status: 已修
severity: P1
opened: 2026-12-22
---

# BUG-974：notice-router 先写培养记录再写去重水位，且空白 consultId 不回退 parentId 丢答复

> 严重级别：P1（重要）｜发现：2026-12-22｜状态：已修（f63c6380）｜授权：用户 2026-12-22「set up goal 静默自主推进，直到所有bug全部修复」｜审查：research subagents bc2f5a8d (B6) & d679ca98 (B7) — 盲审抓出 pendingOwnerAnswers 1MB 反压、run.finally 提前删键、pollSignal 死重试与 parentId trim 残留，全部修复复核；140/140 + typecheck 绿
>
> **留痕**：commit f63c6380

## 症状
1) `suggestion` 在 `updateCollaborationInbox` 前就调用 `writeRecord`，写 inbox 失败重试或超 50 驱逐后每次都会重复写新记录；2) `owner-answer` 的 `payload.consultId` 为 `"   "` 时 `??` 不回退 `message.parentId`，导致有效答复被丢弃且水位前进。

## 运行面
host（``（L）；`duty-host.ts:371-380`）

## 复现
```sh
pnpm exec tsx runtime/tmp/round5/verify-batch4.ts
# 输出：D10 whitespace consultId dropped: { delivered: false, lastNoticeSeq: 7, pendingLen: 0 }
```

## 根因与证据
1) 副作用先于幂等状态落盘，且不扫 `recordsDir` 中 `source: hub-notice:${id}`；2) `(payload.consultId ?? message.parentId)?.trim()` 在空串/全空白时未回退，且 `correlatedMsg.parentId` 与授权 `consultId` 可不一致。

## 失败类与同类排查
side-effect loophole / 双解析器分裂（RE-31 Ch.02 & Ch.07）。

## 修复方案与范围
写记录前校验磁盘已有同 `source` 记录并确保去重可恢复；统一规范化 `consultId` 后同时用于校验和下游传参。

## 已修判定
空白 `payload.consultId` 正确回退到 `parentId`；inbox 瞬时写失败重试不产生重复记录。

## 修复证据

- 改动面：`packages/company-pack/src/host/company-node/notice-router.ts`
- 红：修复前 `pnpm exec vitest run tests/host/company-node/collaboration-inbox-store.spec.ts` BUG-974 空白 consultId 丢答复且 suggestion 重复落盘
- 绿：统一归一化 consultId 并按 source 查重后再写记录后 `pnpm exec vitest run tests/host/company-node/collaboration-inbox-store.spec.ts` 绿
- 提交：commit f63c6380
