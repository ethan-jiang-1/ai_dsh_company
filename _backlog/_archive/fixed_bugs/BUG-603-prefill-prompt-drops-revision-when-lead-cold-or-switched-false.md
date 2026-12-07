---
status: 已修
severity: P1
opened: 2026-12-07
---

# BUG-603：`prefillPromptToMain` 与 `relayMentionToMain` 在目标主会话未挂载或处于 HQ 时静默丢弃修订/催办草稿

> 严重级别：P1（重要）｜发现：2026-12-07｜状态：已修｜审查：agent（`4b344850` 三轮独立只读盲审 APPROVE，0 blocker）
>
> **留痕**：commit `01319ad8`（DSH 0.2.2 升级后 UI/UX 探索二轮缺陷修复）

## 症状

在 `MotionDossierTab`（动议卷宗）中查看某个非当前活跃会话（或处于 Dream Team HQ 全局视图时查看卷宗）并点击「要求修订」/「补充本地资料继续」/「按保守假设继续」时，页面虽然切回目标 Lead 会话，但输入框完全空白且无任何提示——整段修订/恢复指令被静默丢弃。类似地，从子会话或冷切换点击「去主对话 @ 催办」（`relayMentionToMain`）时，仅依赖一次 50ms `setTimeout`，冷会话挂载稍慢即静默丢稿。

## 运行面

`packages/company-pack/src/client/tabs/live-matter-desk.tsx`、`packages/company-pack/src/client/index.ts`。零改动 `vendor/dsh/`。

## 复现

```sh
npx vitest run tests/client/tabs/live-matter-desk.spec.ts
```

调用 `prefillPromptToMain({ sessionId: 'lead-1', leadOf: id => id, openLead, composerFor, prompt: '请修订...' })`，其中 `openLead('lead-1')` 异步挂载 composer（首次同步调 `composerFor('lead-1')` 返回 `undefined`，20ms 后可用）→ `prefillPromptToMain` 因 `switched === false` 跳过延迟分支直接返回 `false`，prompt 永不写入输入框。

## 根因与证据

1. `packages/company-pack/src/client/tabs/live-matter-desk.tsx:184-198`：
   ```ts
   const leadId = deps.leadOf(deps.sessionId)
   const switched = deps.sessionId !== leadId
   deps.openLead?.(leadId)
   const immediate = deps.composerFor(leadId)
   if (immediate) { ... return true }
   if (switched && typeof setTimeout === 'function') { setTimeout(..., 50) }
   return false
   ```
   当调用方传入的 `sessionId` 本身就是目标 Lead 会话 ID（如 `MotionDossierTab` 的 `data.sessionId`），而当前浏览器正停在 HQ 或另一个会话时，`switched` 为 `false`。`deps.openLead(leadId)` 触发异步切会话，紧接着同步读 `composerFor(leadId)` 必然得到 `undefined`，因 `switched === false` 直接放弃重试；
2. `relayMentionToMain`（`live-matter-desk.tsx:131-155`）与 `prefillPromptToMain` 的延迟分支都只做单次 50ms 盲等，冷会话经 `remote.session.open` + React 挂载超过 50ms 就会丢失草稿，且并发二次触发无取消上一轮的守卫。

## 失败类与同类排查

- 失败类：#9 client UI / 跨视图异步导航与状态交接（[failure classes](../../../tests/failure-classes.md)）。
- 同类排查：检查 `live-matter-desk.tsx` 与 `index.ts` 所有写入主会话 composer 的 helper，确认 `prefillPromptToMain` 与 `relayMentionToMain` 是唯二入口，可共享同一套有界重试交付机制。

## 修复方案与范围

- 在 `live-matter-desk.tsx` 抽取共享有界异步交付助手 `deliverToLeadComposer(leadId, composerFor, apply, options)`：
  - 先同步尝试 `composerFor(leadId)`；命中即执行并返回 `true`；
  - 未命中时，无论 `switched` 真假，只要 `openLead !== undefined`（或调用方显式允许延迟），按短间隔有界轮询重试（如 40ms 步进，最多重试至 ~1.5s，且新交付可取消旧挂起定时防止乱序串写），一旦 `composerFor(leadId)` 挂载即写入草稿并聚焦；
- `prefillPromptToMain` 与 `relayMentionToMain` 共用该助手，消除 `switched === false` 丢稿与 50ms 竞态；
- 补充 `BUG-603` 单测（含 `switched === false` 异步挂载、> 50ms 冷挂载多次重试成功、以及未提供 `openLead` 时不空转；先红后绿）。
- 明确不改：`vendor/dsh/` 零字节改动。

## 已修判定

- 新增 `BUG-603` 用例验证：① `sessionId === leadId`（`switched === false`）且 `composerFor` 异步挂载时，`prefillPromptToMain` 重试成功写入并聚焦；② 超过 50ms（如 120ms）挂载的冷会话在 `prefillPromptToMain` 与 `relayMentionToMain` 下均成功落入 composer；先红后绿；
- `npx vitest run tests/client/tabs/live-matter-desk.spec.ts` 全绿。

## 修复证据

- 改动面：`packages/company-pack/src/client/tabs/live-matter-desk.tsx`、`packages/company-pack/src/client/index.ts`、`tests/client/ux/company-hub-tabs.spec.ts`
- 红：`switched === false` 或冷挂载超过 50ms 丢弃修订/催办草稿且快速连点串写（1 failed），实跑 `npx vitest run tests/client/ux/company-hub-tabs.spec.ts` 失败
- 绿：抽取 `deliverToLeadComposer` + `cancelKey`（含 `client/index.ts` `leadComposerDeliveryScope` + `cancelPendingLeadDelivery` HMR 清理）覆盖跨视图与冷挂载重试（10/10 PASS），实跑 `npx vitest run tests/client/ux/company-hub-tabs.spec.ts` 全绿
- 提交：commit 01319ad8
