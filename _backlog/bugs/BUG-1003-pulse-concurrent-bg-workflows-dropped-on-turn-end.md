---
status: 调查中
severity: P1
opened: 2026-12-23
---

# BUG-1003：BUG-981 回归 × DSH seam 不匹配：≥2 并发工作流在 turn/end 被全量清除

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：调查中
> 来源：第六轮只报不修，详见 [研究题名页](../research/bug-hunt-round6/README.md)

## 症状
真实 DSH 会话同回合启动 ≥2 个工作流（如 1 前台 + 1 后台，或 2 后台）时，`turn/end` 会清掉所有 `wf:*`、删除 `workflowChildren` 并把仍在跑的后台子席位翻成 `done`/`failed`。

## 运行面
host（委派脉冲）

## 复现
```sh
sed -n '14,17p' vendor/dsh/packages/workflow/tool-workflow/src/types.ts
# ToolWorkflowRunStartData 仅含 { runId, name }（无 callId）；配合 company-session-pulse.ts:235-248,712-721
```

## 根因与证据
`vendor/dsh/packages/workflow/tool-workflow/src/types.ts:14-17` 无 `callId`，`tool-workflow/src/index.ts:409` 渲染文本不含 `runId`；`company-session-pulse.ts:719-720`（BUG-981）永远把新工作流记为 `wf:<runId>`，且 `:238-240` 在 `wfEntries.length !== 1` 时拒绝提升为 `bgwf:`。

## 失败类与同类排查
DSH 上游契约不匹配 / 第五轮回归（`13ace731`）。（[failure classes](../../tests/failure-classes.md)）。

## 修复方案与范围
按真实 DSH 事件流（`jobId`/`tool/call`/`run-start` 顺序与未结算 `agent-end` 状态）关联后台工作流；必要时保留运行中 `wf:*` 直到 `run-end`。严禁改 vendor。

## 已修判定
同回合 1 前台 + 1 后台及 2 并发后台工作流场景下，`turn/end` 不清除未结束的后台工作流与子席位。
