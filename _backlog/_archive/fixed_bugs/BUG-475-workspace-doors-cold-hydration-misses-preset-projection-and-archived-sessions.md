---
status: 已修
severity: P1
opened: 2026-12-04
---

# BUG-475：`workspace_doors` 冷水合漏读空白切 preset 的真实 `agentPreset` 投影，且永不排除已归档会话导致长期误报重复门

> 严重级别：P1（重要）｜发现：2026-12-04｜状态：已修｜审查：agent（独立盲审）— 0 阻断
>
> **留痕**：commit 71f8ed42

## 症状

尽管 `BUG-462` 修复已接入 `sessionQuery.listSessions()` 与热运行期的 `agent-preset/selected` 事件，但仍有两类常见场景导致 `workspace_doors` 报错/漏报：
1. **空白切换 preset 重启失效**：以默认 `ceo` 创建空白会话后在第一轮对话前切换成 `vp-eng`（触发 `agent-preset/selected`，未改冻结的 `header.agentPreset`），重启 Host 冷水合时 `hydrateColdSessions()` 只读 `record.header.agentPreset`（仍为 `'ceo'`），误报工作区有两个 `ceo` 且零个 `vp-eng`；
2. **已归档会话幽灵占位**：在客户端归档旧的 `ceo` 会话后再开新的 `ceo` 会话，由于 DSH 归档只把 ID 写入 `workspace.json` `archivedSessionIds` 而既不删会话文件也不发射 `api-session/removed`，`doorFacts` 永久保留已归档会话，持续对操作员/CEO 误报 `hasDuplicate: true`。

## 运行面

`host`（`packages/company-pack/src/host/workspace/workspace-doors.ts`）。

## 复现

```sh
git grep -n -C 8 "hydrateColdSessions\|doorFacts" packages/company-pack/src/host/workspace/workspace-doors.ts
```

1. 核对 `packages/company-pack/src/host/workspace/workspace-doors.ts:85-98`：`hydrateColdSessions()` 从 `sessionQuery.listSessions()` 的 `record.header` 直接取 `agentPreset`；对照 `vendor/dsh/packages/preset/agent-preset-registry/src/session.ts:4-13` 明文说明 `header.agentPreset` 在创建时深度冻结，运行时切预设只记录 `'agent-preset/selected'` 事件并反映在 `agentPreset` 投影中。
2. 核对 `workspace-doors.ts:143-146` 与 `vendor/dsh/packages/workspace/workspace/src/index.ts:340-341`：`execute()` 不过滤 `archivedSessionIds`，导致归档会话持续计入 `sessionCount` 与 `duplicateWarning`。

## 根因与证据

`workspace_doors` 假定 `header.agentPreset` 与进程内 `api-session/removed` 等价于会话最新预设与活跃集合，忽略了上游「空白切换预设靠 `agent-preset/selected` 投影」「归档靠 workspace registry `archivedSessionIds`」两大真实契约。

## 失败类与同类排查

- 失败类：**冷状态重建仅读冻结 Header + 漏滤工作区归档集合**。
- 同类排查：客户端 `AttentionTab` / `company-hq.tsx` / `attention-source.ts` 均已通过 `archivedSessionIds` 排除归档；`workspace_doors` 遗漏。

## 修复方案与范围

- `workspace_doors` 在冷水合或查询时，对齐最新 `agentPreset`（读最新 `'agent-preset/selected'` / 投影，必要时读持久化投影/末次事件）并结合 workspace 归档清单排除已归档会话（或监听归档变化）。
- 零改 `vendor/dsh/`。

## 已修判定

- 创建默认 `ceo` 空白会话切 `vp-eng` 重启后，`workspace_doors` 准确识别其为 `vp-eng` 而非重复 `ceo`；归档一个 `ceo` 会话后同工作区仅剩活跃 `ceo` 时 `hasDuplicate === false`。

## 修复证据

- 改动面：`packages/company-pack/src/host/workspace/workspace-doors.ts`
- 红：冷水合漏读空白会话选切投影且未过滤已归档会话；运行 `npx vitest run tests/host/workspace/workspace-doors.spec.ts` 中 `BUG-475` 相关断言红
- 绿：接入 `agent-preset/selected` 与 `archivedSessionIds` 排除已归档门；同一命令 `npx vitest run tests/host/workspace/workspace-doors.spec.ts` 全绿
- 提交：commit 71f8ed42
