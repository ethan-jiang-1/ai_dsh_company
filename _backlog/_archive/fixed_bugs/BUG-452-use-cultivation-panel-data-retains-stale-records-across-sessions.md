---
status: 已修
severity: P1
opened: 2026-12-04
---

# BUG-452：`useCultivationPanelData` 切换主会话或工作区时不清空旧记录，跨盘误点可把 A 盘记录操作发往 B 盘

> 严重级别：P1（重要）｜发现：2026-12-04｜状态：已修｜审查：agent — 0 阻断
>
> **留痕**：commit f0c9d520

## 症状

在 HQ「培养工坊」中查看工作区 A 的待审培养记录与日记行后，切到工作区 B 的公司会话并再次进入 HQ「培养工坊」：`workspaceLabel`、`viewerRole` 与操作派发器 `actions` 在第一帧同步切换为工作区 B，但左侧看板在长达 6 次日记目录列出 + 最多 18 份日记摘要读取 + 最多 120 份记录读取的整个异步窗口期间，依然渲染工作区 A 的 `records`、`journalRows` 与 `recordsProblem`。若此时点击「采纳 / 拒绝 / 验证」，会将工作区 A 的记录 ID 通过 `/cultivation` 指令发送到工作区 B 的会话。

## 运行面

`client`（`packages/company-pack/src/client/cultivation/cultivation-data.ts`、`packages/company-pack/src/client/ux/company-hq.tsx`）。

## 复现

```sh
git grep -n -C 8 "useCultivationPanelData" packages/company-pack/src/client/cultivation/cultivation-data.ts
```

1. 对照 `packages/company-pack/src/client/data/workspace-text.ts:165`（含 `syncedSessionId !== sessionId` 检查）与 `cultivation-data.ts:401`（`useCultivationFeedback` 入口调 `setFeedback(null)`）。
2. 检查 `packages/company-pack/src/client/cultivation/cultivation-data.ts:237-368`：hook 状态 `journalRows`、`records`、`recordsProblem`、`brokenRecords`、`unexpandedRecords` 在 `sessionId` 变化且触发 `load()` 时未复位也未记录 `syncedSessionId`；且第 292-293 行的 `setRecordsProblem(...)` 在第 340 行 `setRecords(nextRecords)` 之前提前提交。
3. 核对 `company-hq.tsx:321, 473, 485`：看板头部 `workspaceLabel` 同步随新 `cwd` 改变，与滞后的数据面板脱节。

## 根因与证据

`useCultivationPanelData` 缺乏 `sessionId` 对齐的陈旧快照门控（`syncedSessionId !== sessionId`）与切换复位逻辑，且异步读盘期间逐段 setState 导致新旧工作区状态混帧。

## 失败类与同类排查

- 失败类：**异步读盘状态机未按 `sessionId` 归零 / 跨工作区错位写风险**。
- 同类排查：`StartupStore`（`BUG-451`）同类问题；`useWorkspaceText` 与 `useCultivationFeedback` 已做正确清理。

## 修复方案与范围

- 在 `useCultivationPanelData` 中加入 `syncedSessionId` 状态或切换 `sessionId` 时同步清理旧工作区数据，在当前 `sessionId` 尚在加载期间返回明确加载态/空面板，确保 `records`/`journalRows`/`recordsProblem` 原子切换，且与 `actions(mainSessionId)` 同属一个 `sessionId`。
- 零改 `vendor/dsh/`。

## 已修判定

- `sessionId` 从工作区 A 切换到工作区 B 后，在新读盘完成前渲染返回值绝不携带 A 盘的 `records`、`journalRows` 或 `recordsProblem`；单测验证跨会话切换无旧数据滞留、红→绿通过。

## 修复证据

- 改动面：`packages/company-pack/src/client/cultivation/cultivation-data.ts`
- 红：切换 `sessionId` 且异步加载未完成期间 `useCultivationPanelData` 仍返回上一会话 `records`/`journalRows`/`recordsProblem`，运行 `npx vitest run tests/client/cultivation/cultivation-data.spec.ts` 中 `BUG-452` 用例红
- 绿：合并为按 `syncedSessionId` 键控的原子 `panelState`（失配或 `!enabled` 即返 `EMPTY_PANEL_SNAPSHOT`），同一命令 `npx vitest run tests/client/cultivation/cultivation-data.spec.ts` 全绿
- 提交：commit f0c9d520
