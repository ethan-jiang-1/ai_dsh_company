---
status: 已修
severity: P2
opened: 2026-12-04
---

# BUG-515：`TeamToolCard` 的 `interrupt_agent` 误读 `args.name` 而非真实参数 `args.target`，且 `team_task_update` 漏译 `release`/`edit`/`set_dependencies`

> 严重级别：P2（中等）｜发现：2026-12-04｜状态：已修｜审查：agent（独立盲审）— 0 阻断
>
> **留痕**：commit 7235e2b6

## 症状

1. 对照 [tool-agent-team/src/index.ts:285-290](../../../vendor/dsh/packages/experimental/tool-agent-team/src/index.ts#L285-L290)，`interrupt_agent` 的唯一必填参数名为 **`target`**，从不传 `name`；但 [TeamToolCard.tsx:116-117, 144-146](../../../packages/company-pack/src/client/ui/TeamToolCard.tsx#L144-L146) 在 `case 'interrupt_agent'` 中检查并渲染 `name` 而非 `target`，导致每张打断卡片永远命中 `name === ''` 退路，仅笼统显示「打断成员」/「Interrupt member」而隐藏被打断的具体成员名。
2. 同工具包 `team_task_update` 第 378 行定义了 8 个 `action`：`claim | release | edit | set_dependencies | complete | reopen | reassign | delete`，但 `TeamToolCard.tsx:92-98` 的 `TASK_ACTION_KEYS` 仅覆盖了其中 5 个，导致执行 `release`、`edit` 或 `set_dependencies` 时直接退回英文原词（例如中文 UI 下出现 `更新任务 #t1 release` / `set_dependencies`），且 `edit` 操作不展示修改的 `subject`/`description` 摘要。

## 运行面

`client`（`packages/company-pack/src/client/ui/TeamToolCard.tsx`、`packages/company-pack/src/client/locales.ts`）。

## 复现

```sh
sed -n '92,150p' packages/company-pack/src/client/ui/TeamToolCard.tsx
```

1. 核对 `interrupt_agent`（第 144-146 行）：`send_message` 第 135 行读 `target`，紧随其后的 `interrupt_agent` 误读 `name`。
2. 核对 `TASK_ACTION_KEYS`（第 92-98 行）：对照 `vendor/dsh/packages/experimental/tool-agent-team/src/index.ts:378` 的 8 个 enum，缺少 `release`、`edit`、`set_dependencies`。

## 根因与证据

客户端卡片仅对齐了旧参数名 `name` 与常见 5 种任务动作，未随 `vendor/dsh` `tool-agent-team` 最新工具参数 Schema 同步校验。

## 失败类与同类排查

- 失败类：**UI 卡片参数解构/枚举映射与 `vendor/dsh` 工具真实入参 Schema 漂移**。
- 同类排查：`TeamToolCard` 其余分支（`spawn_teammate`、`send_message`、`team_task_create`）参数名与 schema 对齐，唯独上述两处脱节。

## 修复方案与范围

- `case 'interrupt_agent'` 改为读取 `target || name`；在 `TASK_ACTION_KEYS` 与 `locales.ts` 中成对补齐 `release`/`edit`/`set_dependencies` 的双语词条，并按需补充 `edit` 详情提示。
- 零改 `vendor/dsh/`。

## 修复证据

- 改动面：`packages/company-pack/src/client/ui/TeamToolCard.tsx`、`packages/company-pack/src/client/locales.ts`
- 红：`interrupt_agent` 误读不存在的 `args.name` 隐藏目标角色，`team_task_update` 漏译 `release`/`edit`/`set_dependencies`；运行 `npx vitest run tests/client/ui/team-tool-card.spec.ts` 中 `BUG-515` 相关断言红
- 绿：读取 schema 的 `args.target` 并补齐 `release`/`edit`/`set_dependencies` 双语词条及 `edit` 详情；同一命令 `npx vitest run tests/client/ui/team-tool-card.spec.ts` 全绿
- 提交：commit 7235e2b6
