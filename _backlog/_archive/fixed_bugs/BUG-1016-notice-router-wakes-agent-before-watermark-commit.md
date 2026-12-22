---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1016：routeIncomingHubNotice 先调 deliverOwnerAnswer 唤醒 agent，再落盘收件箱水位

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（a3379f81）｜授权：用户 2026-12-23「一口气全部修完，静默自主推进，遇到困难自行克服」｜审查：research subagent 327a6954 — 盲审通过（初始写失败不再唤醒）
>
> **留痕**：commit a3379f81
> 来源：第六轮只报不修，详见 [研究题名页](../../research/bug-hunt-round6/README.md)

## 症状
`deliverOwnerAnswer()` 触发不可逆的 `agent.followup()` 在 `updateCollaborationInbox()` 之前执行；一旦写盘失败（满盘/`EACCES`/损坏），cursor 不推进，后续每轮轮询都会重复唤醒活体 agent。

## 运行面
host（协作路由）

## 复现
```sh
sed -n '100,135p;268,284p' packages/company-pack/src/host/company-node/notice-router.ts
# deliverOwnerAnswer() 先于 updateCollaborationInbox() 执行
```

## 根因与证据
`packages/company-pack/src/host/company-node/notice-router.ts`（L103-131,270-281） 副作用先于幂等状态落盘。

## 失败类与同类排查
副作用先于幂等提交（RE-31 Ch.05/07）。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
先将 notice/dedup 写入持久状态（或标记 pending-delivery 并使用稳定去重），确认落盘后再触发 `agent.followup`（失败保留待投递由重投路径处理）。

## 已修判定
注入收件箱写失败时，`agent.followup` 不发生重复无限唤醒。

## 修复证据

- 改动面：`packages/company-pack/src/host/company-node/notice-router.ts`
- 红：修复前 `pnpm exec vitest run tests/host/company-node/collaboration-inbox-store.spec.ts` BUG-1016 收件箱写盘抛错穿透且先唤醒风险未闭
- 绿：改为先落盘 pendingOwnerAnswers 与水位再唤醒 agent，写失败返回 false 后 `pnpm exec vitest run tests/host/company-node/collaboration-inbox-store.spec.ts` 绿
- 提交：commit a3379f81
