---
status: 已修
severity: P1
opened: 2026-12-05
---

# BUG-557：`pendingQuestions` 未处理 `turn/end`，中断或异常结束的 `ask_user_question` 永久滞留在待办列表

> 严重级别：P1（重要）｜发现：2026-12-05｜状态：已修
>
> **留痕**：commit e9b51358
> 审查：agent — 独立只读盲审两轮（policy §P5 四问；阻断全部清零，见 `_backlog/bugs/README.md` 批次核验）

## 症状
若模型在回合中发起 `ask_user_question`，但该回合在产出 `tool/result` 前即因用户中断、取消或异常而写入 `turn/end`，`AttentionTab`（「作战室 → 待办」）与 HQ 总览（「需要你拍板」）的历史扫描会把这条已死问询**永久**显示在「等你处理」中（对比 `pendingApprovals` 已在 `turn/end` 清账）。

影响面：`client`（`AttentionTab`、`CompanyHqPage` 待办合并、`HeaderAttentionUtility`、`ComposerStatusPill`）。

## 运行面
`lib` + `client`（`packages/company-pack/src/lib/presence/attention.ts`）。

## 复现
```sh
node --input-type=module -e "
import { pendingApprovals, pendingQuestions } from './packages/company-pack/src/lib/presence/attention.ts';
const eventsQ = [
  { type: 'tool/call', time: 1000, data: { callId: 'q-1', name: 'ask_user_question', arguments: JSON.stringify({ questions: [{ question: 'Proceed?' }] }) } },
  { type: 'turn/end', time: 2000, data: { reason: { kind: 'interrupted' } } },
];
const eventsA = [
  { type: 'approval/asked', time: 1000, data: { id: 'a-1', toolName: 'bash' } },
  { type: 'turn/end', time: 2000, data: {} },
];
console.log('REPRO_3_STALE_Q:', pendingQuestions(eventsQ, 's1').length, 'APPROVALS:', pendingApprovals(eventsA, 's1').items.length);
"
```

关键输出：
```text
REPRO_3_STALE_Q: 1 APPROVALS: 0
```

## 根因与证据
1. `pendingApprovals`（`packages/company-pack/src/lib/presence/attention.ts:249-253`）已在 `turn/end` 时清除未决审批（`BUG-436`）。
2. `pendingQuestions`（同文件 `461-495` 行）仅在收到非 `pending` 的 `tool/result` 或 `user/message`（`user-question-reply`）时删除 `callId`，完全忽略了 `turn/end`。因此任何尚未产生 `tool/result`（`'open'` 态）却随 `turn/end` 终止的问询都会永久残留。

## 失败类与同类排查
- 失败类：#6 会话/事件契约 / #1 纯逻辑状态机（`tests/failure-classes.md`）。
- 同类排查：`AttentionTab.tsx`、`company-hq.tsx` 与 `attention-source.ts` 均共用 `readPendingAcrossSessions` → `pendingAsks` → `pendingQuestions`。

## 修复方案与范围
- 在 `pendingQuestions`（`packages/company-pack/src/lib/presence/attention.ts`）中区分 `'open'`（`tool/call` 后未见 `tool/result`）与 `'continued'`（已收到 `isPendingQuestionResult(data)` 的定时延迟问询）：遇到 `turn/end` 时只清除 `'open'` 状态的未决问询，同时保留合法的跨回合 `'continued'` 定时问询。
- 在 `tests/client/wiring/attention.spec.ts` 补 `turn/end` 清除 `'open'` 问询与保留 `'continued'` 问询的正反例。
- 不改 `vendor/dsh/`。

## 已修判定
`ask_user_question` 未出 `tool/result` 即 `turn/end` 中断后，待办列表自动清零该条目；而进入 `continued` 定时等待的问询跨 `turn/end` 仍按既有契约保活直至 `user-question-reply`。

## 修复证据

- 改动面：`packages/company-pack/src/lib/presence/attention.ts`
- 红：`pnpm test tests/client/wiring/attention.spec.ts`（回退到修复前源码后实跑：本批失败）
- 绿：`pnpm test tests/client/wiring/attention.spec.ts`（修复后同命令实跑通过）
- 提交：commit e9b51358
