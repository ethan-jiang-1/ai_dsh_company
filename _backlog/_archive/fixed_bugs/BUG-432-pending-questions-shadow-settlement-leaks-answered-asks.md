---
status: 已修
severity: P0
opened: 2026-12-04
---

# BUG-432：`pendingQuestions()` 读不存在的 `tool/result.data.callId` 与影子事件 `user-questions/answered`，所有已答问询永久滞留待办

> 严重级别：P0（阻断）｜发现：2026-12-04｜状态：已修｜审查：agent — 0 阻断

> **留痕**：Note notes/implemented/bug-fix/2026-12-04-session-event-contract-and-ux-alignment.md

## 症状

在真实 DSH v4 会话日志上，任何曾调用 `ask_user_question` 的会话——即便用户早已回答、终稿已发布且会话结束多日——仍被 `pendingQuestions()` 永久判为「待答问询」。该缺陷直接破坏 `679701f5` 的静默常态设计：
- 顶栏 `HeaderAttentionUtility` 永久常亮 `待办 N`（无法回到 `null`）；
- 底部 `ComposerStatusPill` 永久显示 `待批 N`；
- 侧栏 `SessionRowPulseHover` 永久显示 `待拍板 N`（即便普通 CEO 纯对话也无法静默）；
- 总部 HQ「需要你拍板」永久堆积已答历史问询，并把 Day-0 示例强制折叠。

真机观察窗实证（`rehearsal-workspace` 会话「智能电力监控产品立项 MRD PRD」，已 `present` 终稿 5 天）：点击加载后，顶栏即跳出 `待办 2`、悬停卡显示 `已出成品 · 任务 0/4 · 待拍板 2`、HQ「需要你拍板」永久列出 2 条早已作答的 `待答问询`。

## 运行面

`client`（共享纯读模型 `packages/company-pack/src/lib/presence/attention.ts`，被 HQ、顶栏、底部胶囊、侧栏悬停、待办页签共用）。

## 复现

```sh
node --input-type=module -e "
import { pendingQuestions } from './packages/company-pack/src/lib/presence/attention.ts'
const out = pendingQuestions([
  { type: 'tool/call', data: { callId: 'q1', name: 'ask_user_question', input: { questions: [{ question: '确认范围？' }] } } },
  { type: 'tool/result', data: { turn: 1, step: 1, message: { role: 'tool', toolCallId: 'q1', source: { kind: 'tool', callId: 'q1' }, content: [{ type: 'text', text: '已确认' }] } } },
], 's1')
console.log(out)
"
```

预期返回 `[]`；实际返回 1 条未结 `question` 记录。

## 根因与证据

1. `packages/company-pack/src/lib/presence/attention.ts:460-465` 结算条件写死了两个在真实 DSH v4 事件流里**不存在**的形状：`event.type === 'tool/result' && typeof data.callId === 'string'` 与 `event.type === 'user-questions/answered' && typeof data.id === 'string'`。
2. 核对 `vendor/dsh/packages/core/session/src/types.ts:376-386` 与 `vendor/dsh/packages/llm/llm/src/message.ts:173-180`：真实 `tool/result` 的 `data` 仅有 `{ turn, step, message, error?, meta? }`，无顶层 `data.callId`，真实键位于 `data.message.toolCallId`（及 `data.message.source.callId`）。
3. 核对 `vendor/dsh/packages/interaction/user-questions/src/projection.ts:260-300`：上游零处发射 `'user-questions/answered'`；即时回答在非 `pending` 的 `tool/result` 结算，定时超时后的延迟回答在 `user/message`（`data.source.kind === 'user-question-reply'` + `data.source.callId`）结算。
4. 既有单测 `tests/client/wiring/attention.spec.ts:379-475` 仅用合成影子夹具测试，导致假绿逃逸。

## 失败类与同类排查

- 失败类：**上游事件契约影子化 / 假夹具盲区**（见 [failure-classes.md](../../tests/failure-classes.md)）。
- 同类排查：对照 `packages/company-pack/src/host/delegation/company-session-pulse.ts:158-202` 已读 `data.message.toolCallId` 与 `user-question-reply`（但存在定时超时提前清零的关联问题，另见 `BUG-433`）；`pendingApprovals` 在 `attention.ts:231-256` 也缺 `turn/end` 清算（见 `BUG-436`）。

## 修复方案与范围

- 修改 `packages/company-pack/src/lib/presence/attention.ts` `pendingQuestions()`：对齐上游 `user-questions/src/projection.ts`，从 `data.message.toolCallId`（排除 `{ pending: true }` 与 `TOOL_OUTCOME_UNKNOWN` 超时中间态）及 `user/message`（`source.kind === 'user-question-reply'`）结算问询；
- 升级 `tests/client/wiring/attention.spec.ts` 使用真实 DSH v4 事件结构并保留对 `pending: true` 超时中间态的回归。
- 零改 `vendor/dsh/`。

## 已修判定

- 上述复现命令返回 `[]`；
- 定时超时 `tool/result({ pending: true })` 后问询保持挂起，直至 `user/message(user-question-reply)` 到达才消账；
- 真机观察窗加载已完成历史会话后，已答问询不再出现在 HQ「需要你拍板」、顶栏 `待办` 或侧栏悬停卡。

## 修复证据

- 改动面：`packages/company-pack/src/lib/presence/attention.ts`
- 红：若 `pendingQuestions` 回退读取 `data.callId` 或影子事件 `user-questions/answered`，运行 `npx vitest run tests/client/wiring/attention.spec.ts` 中 `BUG-432` 用例红（已答问询滞留待办）
- 绿：复用 `session-events.ts` 解析 `message.toolCallId`（排除 `pending: true`/`TOOL_OUTCOME_UNKNOWN`）与 `user-question-reply` 后，同一命令 `npx vitest run tests/client/wiring/attention.spec.ts` 全绿
- 提交：commit 690ef1c1
