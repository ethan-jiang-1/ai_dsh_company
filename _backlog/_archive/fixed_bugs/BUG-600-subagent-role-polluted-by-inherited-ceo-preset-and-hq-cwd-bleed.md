---
status: 已修
severity: P1
opened: 2026-12-07
---

# BUG-600：子会话身份在 `AssistantCultivateAction`、`HuddleRibbon`、`CuratedPresetHeaderLabel` 与 HQ `roleStatusMap` 中仍被继承 `agentPreset: 'ceo'` 污染（且 `roleStatusMap` 漏 `cwd` 隔离）

> 严重级别：P1（重要）｜发现：2026-12-07｜状态：已修｜审查：agent（`4b344850` 三轮独立只读盲审 APPROVE，0 blocker）
>
> **留痕**：commit `01319ad8`（DSH 0.2.2 升级后 UI/UX 探索二轮缺陷修复）

## 症状

1. **真浏览器实测数据写错角色**：在多高管动议会话中点击 CMO 子代理「推门直聊 ↗」进入 CMO 子会话窗格，点击 CMO 回复下的「记成规矩」（`AssistantCultivateAction`），弹出的 `InlineCoachingOverlay` 默认选中 **`CEO`**（`aria-pressed="true"`）而非 **`CMO`**（`aria-pressed="false"`），用户直接确认会把给 CMO 立的规矩静默写到 CEO 档案；
2. 子会话窗格 `[data-conversation-content]` 的 `data-company-role` 与顶栏预设标签 `CuratedPresetHeaderLabel` 均被继承的 `agentPreset: 'ceo'` 覆盖为 `'ceo'` 而非真实子代理角色（如 `cmo`/`vp-eng`）；
3. Dream Team HQ 高管班子状态表 `roleStatusMap` 在运行中子代理继承 `agentPreset: 'ceo'` 时误将 `CEO` 标为「运行中」而把真实干活的 `CMO`/`VP-Eng` 标为「待命」；且当运行中子代理 `item.cwd === undefined` 时（跨工作区子代理常见），`item.cwd !== undefined && item.cwd !== primaryCwd` 放行其状态串台污染当前工作区 HQ。

## 运行面

`packages/company-pack/src/lib/delegation/delegation-tree.ts`（或共享解析助手）、`packages/company-pack/src/client/ux/contextual-actions.tsx`、`packages/company-pack/src/client/ux/huddle-ribbon.tsx`、`packages/company-pack/src/client/preset-picker/CuratedPresetHeaderLabel.tsx`、`packages/company-pack/src/client/ux/company-hq.tsx`。零改动 `vendor/dsh/`。

## 复现

```sh
npx vitest run tests/client/ux/contextual-actions.spec.ts tests/client/preset-picker/curated-preset-header-label.spec.ts tests/client/ux/huddle-ribbon.spec.ts tests/client/ux/company-hq.spec.ts
```

构造父会话 `lead-1`（`agentPreset: 'ceo'`，其 `subagentCatalog` 含 `{ id: 'sub-cmo', name: 'cmo' }`）与子会话 `sub-cmo`（`origin: 'subagent'`, `parentId: 'lead-1'`, 继承 `agentPreset: 'ceo'`）：
- 渲染 `AssistantCultivateAction(sessionId='sub-cmo')` 并点击 → 传出目标角色 `'ceo'` 而非 `'cmo'`；
- 渲染 `CuratedPresetHeaderLabel` / `HuddleRibbon` → 将 `data-company-role` 写为 `'ceo'`；
- 计算 HQ `roleStatusMap`（`sub-cmo.running = true`）→ `ceo` 变 `'running'` 而 `cmo` 仍 `'ready'`。

## 根因与证据

1. Round 1 `BUG-584` 仅在 `delegation-tree.ts:180-184` 修复了 `depth > 0` 子代理优先读 `agentTeam` / `subagentCatalog` 角色的顺序，但以下 4 处客户端读面仍沿用「先读 `agentPreset`」：
   - `contextual-actions.tsx:111-114`：`projections?.[sessionId]?.values.agentPreset ?? entry?.projectionValues?.agentPreset ?? catalogRole ?? teamMemberRole`；
   - `CuratedPresetHeaderLabel.tsx:28-36` 与 `huddle-ribbon.tsx:251-255`：直接取 `agentPreset` 而不识别子代理父链名册角色；
   - `company-hq.tsx:864-880`：`roleStatusMap` 直接读 `item.agentPreset` 且第 869 行仅在 `item.cwd !== undefined` 时才比对 `primaryCwd`，未沿 `parentId` 追查根会话 `cwd`（也未过滤无归属工作区的子代理）。

## 失败类与同类排查

- 失败类：#1 纯逻辑/读模型 + #9 client UI（[failure classes](../../../tests/failure-classes.md)）。
- 同类排查：全局检查 `packages/company-pack/src/client/` 下读取 `agentPreset` 驱动子会话角色展示/状态的所有入口，统一收敛到一个共享解析函数，消灭多处分叉。

## 修复方案与范围

- 抽出单一事实源 `resolveSessionDisplayRole(sessionId, byId, projectionsBySession)`（复用 `roleIdFromDelegationIdentity` / `subagentCatalog` / `agentTeam` 与父链回溯，对 `origin === 'subagent'` 或存在 `parentId` 的子会话优先采用名册角色，缺名册时才回退 `agentPreset`；对根会话保持读取 `agentPreset`）；
- `contextual-actions.tsx`、`huddle-ribbon.tsx`、`CuratedPresetHeaderLabel.tsx` 与 `company-hq.tsx` `roleStatusMap` 全部接入该共享解析函数；
- `company-hq.tsx` `roleStatusMap` 同时沿 `parentId` 解析子会话的有效工作区 `cwd`（与 `primaryCwd` 不一致或缺失则跳过），彻底杜绝跨工作区运行态串台；
- 为 4 处入口补充 `BUG-600` 回归用例（先红后绿）。
- 明确不改：`vendor/dsh/` 零字节改动。

## 已修判定

- 新增 `BUG-600` 用例验证：① 子会话继承 `'ceo'` 时 `AssistantCultivateAction` 选中真实角色（如 `'cmo'`/`'vp-eng'`）；② `CuratedPresetHeaderLabel` 与 `HuddleRibbon` 为子会话写入真实角色标与 `data-company-role`；③ HQ `roleStatusMap` 将真实子代理角色标为 `running` 且拦截另一工作区 `cwd === undefined` 子代理串台；先红后绿；
- `npx vitest run tests/client/ux/contextual-actions.spec.ts tests/client/preset-picker/curated-preset-header-label.spec.ts tests/client/ux/huddle-ribbon.spec.ts tests/client/ux/company-hq.spec.ts` 全绿。

## 修复证据

- 改动面：`packages/company-pack/src/lib/delegation/delegation-tree.ts`、`packages/company-pack/src/client/ux/contextual-actions.tsx`、`packages/company-pack/src/client/preset-picker/CuratedPresetHeaderLabel.tsx`、`packages/company-pack/src/client/ux/huddle-ribbon.tsx`、`packages/company-pack/src/client/ux/company-hq.tsx`、`tests/client/ux/contextual-actions.spec.ts`、`tests/client/preset-picker/curated-preset-picker.spec.ts`、`tests/client/ux/company-hq.spec.ts`
- 红：4 处客户端读面先读继承 `agentPreset: 'ceo'` 且 `roleStatusMap` 放行 `cwd === undefined` 跨工作区子代理（3 failed），实跑 `npx vitest run tests/client/ux/contextual-actions.spec.ts tests/client/preset-picker/curated-preset-picker.spec.ts tests/client/ux/company-hq.spec.ts` 失败
- 绿：全量接入共享 `resolveSessionDisplayRole` 且 `roleStatusMap` 沿父链验证有效 `cwd`（39/39 PASS），实跑 `npx vitest run tests/client/ux/contextual-actions.spec.ts tests/client/preset-picker/curated-preset-picker.spec.ts tests/client/ux/company-hq.spec.ts` 全绿
- 提交：commit 01319ad8
