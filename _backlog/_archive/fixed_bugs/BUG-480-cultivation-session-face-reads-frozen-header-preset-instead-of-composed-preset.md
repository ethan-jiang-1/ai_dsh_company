---
status: 已修
severity: P1
opened: 2026-12-04
---

# BUG-480：`cultivation` `sessionFaceOf` 读取冻结创建头 `header.agentPreset` 与 `header.cwd`，切预设或 `cd` 后角色与权限校验错乱

> 严重级别：P1（重要）｜发现：2026-12-04｜状态：已修｜审查：agent（独立盲审）— 0 阻断
>
> **留痕**：commit 71f8ed42

## 症状

在空白会话创建后切换预设（如默认 `ceo` 切为 `vp-eng`/`cfo`，或 `standard` 切为 `ceo`）或者使用 `/preset` 切换后调用 `cultivate_propose` 与 `/cultivation adopt|reject|withdraw|verify` 时：
- 若以 `standard` 创建空白会话再选成 `ceo`，`header.agentPreset` 仍冻结为 `'standard'`，`!ROSTER.has('standard')` 导致所有 `/cultivation` 命令与 `cultivate_propose` 工具被全部拒绝；
- 若以默认 `ceo` 创建空白会话再选成 `vp-eng`/`cfo`，`sessionFaceOf` 依然误认为会话是 `ceo`，拒绝其采纳针对 `vp-eng`/`cfo` 的培养提案，同时越权允许其采纳 `ceo` 提案；
- 若以 `ceo` 创建再切回 `standard`，该非公司会话依然保留公司培养操作权限。

## 运行面

`host`（`packages/company-pack/src/host/cultivation/cultivation.ts`）。

## 复现

```sh
git grep -n -C 5 "function sessionFaceOf" packages/company-pack/src/host/cultivation/cultivation.ts
```

1. 核对 `packages/company-pack/src/host/cultivation/cultivation.ts:117-124`：
   ```ts
   function sessionFaceOf(agent: AgentLike | undefined): SessionFace | null {
     const header = agent?.session?.header
     const role = header?.agentPreset
     const cwd = header?.cwd
   ```
2. 核对 `vendor/dsh/packages/preset/agent-preset-registry/src/session.ts:4-13`：`header.agentPreset` 在会话创建时冻结，切预设通过 `'agent-preset/selected'` 事件更新运行时投影与 `composedPresetOf(agent.ctx)`。

## 根因与证据

`sessionFaceOf` 未复用本仓库已使用的 `composedPresetOf(agent.ctx)` 与 `workingDirectory` 当前状态，仍停留在旧版仅读静态创建头 `session.header` 的实现上。

## 失败类与同类排查

- 失败类：**读取创建期冻结 Header 替代动态会话/预设状态**（与 `BUG-475`/`BUG-476` 同根源，不同子系统）。
- 同类排查：`handbook.ts`、`tool-diet.ts`、`compliance-guards.ts`、`startup-prompt.ts` 已全部改用 `composedPresetOf(agent.ctx)` 读角色；唯 `cultivation.ts:119` 仍在读 `header.agentPreset`。

## 修复方案与范围

- `sessionFaceOf` 优先从 `composedPresetOf(agent.ctx)` 读取实时预设角色（仅当缺服务桩时回退 `header.agentPreset`），并在 `/cultivation` 与 `cultivate_propose` 中保持与最新 `workingDirectory` 一致的路径解析。
- 零改 `vendor/dsh/`。

## 已修判定

- 以 `standard` 或默认 `ceo` 空白会话经 `agent-preset/selected` 切至 `vp-eng` 后，`sessionFaceOf` 识别 `role === 'vp-eng'`，允许采纳 `vp-eng` 记录并正确拦截非本人角色与 `standard` 会话。

## 修复证据

- 改动面：`packages/company-pack/src/host/cultivation/cultivation.ts`
- 红：`sessionFaceOf` 仅读创建期冻结 `header.agentPreset`/`cwd` 导致切预设或 `cd` 后权限错位；运行 `npx vitest run tests/host/cultivation/cultivation-command.spec.ts` 中 `BUG-480` 相关断言红
- 绿：优先读取 `composedPresetOf` 与实时 `workingDirectory` 做权限与工作区解析；同一命令 `npx vitest run tests/host/cultivation/cultivation-command.spec.ts` 全绿
- 提交：commit 71f8ed42
