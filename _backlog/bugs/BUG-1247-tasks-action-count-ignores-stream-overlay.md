---
status: 调查中
severity: P2
opened: 2026-12-27
---

# BUG-1247：TasksAction 头的「任务板 (N)」只读 agentTeam 投影，不含 follow 流 overlay → 与看板数不一致

> 严重级别：P2（计数分裂：投影滞后时 header N 与看板任务数不同）｜发现：2026-12-27｜状态：调查中
>
> 来源：[用户故事第三轮](../research/user-story-e2e-round3/README.md) · 缺陷总表 [2026-12-27-defect-tally](../research/user-story-e2e-round3/2026-12-27-defect-tally.md)

## 症状

`TasksAction` 的 live 计数只读 `teamViewFromSessions(state, lead)`（agentTeam 投影），不看 follow 流 `teamWithEventTasks` overlay；live desk 的 board/DAG 用 overlay。team_task_update 后投影快照滞后（BUG-103 的著名场景）时角标数 ≠ 看板数。

## 运行面

client 会话头 TasksAction 计数。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)"
sed -n '166,180p' packages/company-pack/src/client/tabs/TasksPanel.tsx
grep -n "teamWithEventTasks" packages/company-pack/src/client/contract/use-company-data.ts
```

## 根因与证据

- `packages/company-pack/src/client/tabs/TasksPanel.tsx:168-178`（只投影计数）。
- `packages/company-pack/src/client/contract/use-company-data.ts:178`：`teamWithEventTasks(team, stream ? events : [])`。

## 失败类与同类排查

失败类 9（两处读模型判据分裂）。去重：无。

## 最低层下沉

client 纯函数/组件。载体：`tests/client/tabs/*.spec.tsx`。

## 修复方案与范围

让 TasksAction 也消费同一 overlay（或改 label 说明只看投影）。

## 已修判定

流 overlay 新增任务后 header 计数与看板一致。
