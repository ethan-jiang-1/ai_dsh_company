---
status: 已结
severity: P2
opened: 2026-12-27
---

# BUG-1247：TasksAction 头的「任务板 (N)」只读 agentTeam 投影，不含 follow 流 overlay → 与看板数不一致

> 严重级别：P2（计数分裂：投影滞后时 header N 与看板任务数不同）｜发现：2026-12-27｜状态：已结（非缺陷 / 撤回：原症状无生产可达路径）｜授权：用户 2026-12-27｜审查：agent（独立盲审 85ef86c4 复核）— PASS（确认无生产注册；按撤回先例）
>
> 来源：[用户故事第三轮](../../research/user-story-e2e-round3/README.md) · 缺陷总表 [2026-12-27-defect-tally](../../research/user-story-e2e-round3/2026-12-27-defect-tally.md)
>
> **留痕**：commit c0a425864948d4673a38e092d4a34c4eb96ea471（非缺陷撤回，无系统面改动）

> **复核结论（2026-12-27）**：**非缺陷 / 撤回**——`TasksAction` 自 W1 IA cleanup 后没有生产注册，原症状没有用户可达路径。

## 复核（2026-12-27，非缺陷 / 撤回）

- `grep -rn "TasksAction" packages/company-pack/src/client` → 只有 `TasksPanel.tsx` 的 type/function 定义；无任何生产 import 或注册处。
- `git show 9992eabf -- packages/company-pack/src/client/index.ts` → 删除了 `import { TasksAction } from './tabs/TasksPanel.tsx'` 与 `... }, TasksAction))` 的 header slot 注册（W1 IA cleanup）。`tests/client/tabs/company-panels.spec.ts` 只单独渲染组件。
- 因此「client 会话头 TasksAction 计数」当前不存在；看板 / DAG 走 `useCompanyData` 的 `teamWithEventTasks`（已含 overlay）。让它可见需要新增注册（新功能），不在本卡范围。按 [bug-fix §0](../../methods/bug-fix.md) 与 [2026-11-22 撤回先例](../../../notes/implemented/process/2026-11-22-retracted-bugs-in-fixed-bugs.md) 改 `已结`（非缺陷）。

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
