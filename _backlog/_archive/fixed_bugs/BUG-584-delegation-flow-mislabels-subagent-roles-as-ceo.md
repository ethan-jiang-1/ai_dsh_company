---
status: 已修
severity: P1
opened: 2026-12-07
---

# BUG-584：DSH 0.2.2 下 `DelegationFlowPanel`（「委派流程」）把 CMO / VP-Eng 子代理错误标为「CEO · 首席执行官」

> 严重级别：P1（重要）｜发现：2026-12-07｜状态：已修｜审查：agent（`419ea5ef` 两轮独立只读盲审 APPROVE，0 blocker）
>
> **留痕**：commit `b0114c90`（`delegation-tree` 对 `depth > 0` 子代理按名册角色覆盖继承的父 `ceo` preset）

## 症状

在真浏览器打开 `委派 CMO 起草 MRD 并评审` 的右栏「本案现场 → 任务拆解、委派依赖与协作动态 → 委派流程」：
- L1 子节点 `CMO：出「下周市场重点」MRD 草稿` 的角色标签显示为 **`CEO · 首席执行官`**；
- L1 子节点 `VP-Eng：对 MRD 出技术边界评审` 的角色标签同样显示为 **`CEO · 首席执行官`**。

## 运行面

`packages/company-pack/src/lib/delegation/delegation-tree.ts`（`buildDelegationTree` 中子节点 `preset` 解析逻辑）。零改动 `vendor/dsh/`。

## 复现

```sh
pnpm exec vitest run tests/lib/delegation/delegation-tree.spec.ts tests/client/tabs/delegation-flow-panel.spec.ts
```

实测：当 L1 子会话的 `projectionValues.agentPreset` 继承父会话 `'ceo'`（0.2.1 历史团队成员或 0.2.2 未显式切换 preset 的子会话），而 `subagentCatalog` 的 `entry.name` 或 `entry.label` 明确指向 `cmo` / `vp-eng`（且 DSH 0.2.2 已删除 `agentTeam.members`）时，`node.preset` 被错误赋值为 `'ceo'`。

## 根因与证据

`packages/company-pack/src/lib/delegation/delegation-tree.ts:170-182`：
```ts
const inheritedPreset = summary?.projectionValues?.agentPreset ?? null
const memberPreset = memberName !== undefined && isRoleId(memberName) ? memberName : null
const catalogName = entry?.name?.trim()
const catalogRolePreset = catalogName !== undefined && catalogName !== '' && !AUTO_AGENT_NAME_RE.test(catalogName)
  ? (normalizeSeatRoleId(catalogName) ?? null)
  : null
// ...
preset: memberPreset ?? (inheritedPreset !== null && inheritedPreset !== '' ? inheritedPreset : catalogRolePreset),
```
在 DSH 0.2.2 删除 `agentTeam.members` 后，`memberPreset` 恒为 `null`；代码把 `inheritedPreset`（继承自 Lead 的 `'ceo'`）排在 `catalogRolePreset` 之前，且未从 `entry.label`（如 `"CMO：出…"` / `"VP-Eng：对…"`）推断子角色，导致所有继承 CEO 组合的子代理角色标签全被误标为 `CEO`。

## 失败类与同类排查

- 失败类：#9 client UI / 委派树角色身份解析契约（`tests/failure-classes.md`）。
- 同类排查：核查 `mergeExecutiveSeats`（`live-matter-desk.tsx:246,290`）与 `delegation-tree.ts`，确认 `DelegationTree` 是 `DelegationFlowPanel` 的唯一节点源。

## 修复方案与范围

- 在 `delegation-tree.ts` 构造 `visit` 时传入 `parentPreset`：
  - 提取 `catalogRolePreset` 时，先查非自动的 `entry.name`（经 `normalizeSeatRoleId`），若无则从 `entry.label` 前缀（如 `"CMO：…"` / `"VP-Eng: …"`）安全提取合法公司角色；
  - 对 `depth > 0` 的子节点：若 `inheritedPreset` 与 `parentPreset` 相同（或为 `'subagent'`）且 `catalogRolePreset` 是不同于 `parentPreset` 的具体公司角色，则优先采用 `catalogRolePreset`；否则保留真实独立 `inheritedPreset`（例如真正以 `vp-eng` preset 派生的命名子代理不受影响）。
- 补充 `BUG-584` 单测（先红后绿）。

## 已修判定

- 新增 `BUG-584` 回归用例覆盖 `agentTeam.members` 缺席、子会话 `agentPreset: 'ceo'`（继承自根）而 `subagentCatalog` `name` 或 `label` 为 `cmo` / `vp-eng` 时的 `node.preset` 解析，同时守住独立 `agentPreset: 'cfo'` 不被覆写；先红后绿；
- `pnpm exec vitest run tests/lib/delegation/delegation-tree.spec.ts tests/client/tabs/delegation-flow-panel.spec.ts` 全绿；真浏览器打开 `委派 CMO` 确认「委派流程」准确标出 `CMO` 与 `VP-Eng`。

## 修复证据

- 改动面：`packages/company-pack/src/lib/delegation/delegation-tree.ts`、`tests/lib/delegation/delegation-tree.spec.ts`
- 红：改前实跑 `npx vitest run tests/client/ux/huddle-ribbon.spec.ts tests/client/ux/company-hub-tabs.spec.ts tests/lib/delegation/delegation-tree.spec.ts tests/client/tabs/dag-panel.spec.ts` → 5 failed（`BUG-584`：`depth > 0` 子代理带继承 `agentPreset: "ceo"` 时 `deriveRoleId` 误标为 `"ceo"` 而非 `"vp_cmo"` / `"vp_eng"`）
- 绿：子代理节点优先解析名册名/标签角色后再退回 `agentPreset`，复跑 `npx vitest run tests/client/ux/huddle-ribbon.spec.ts tests/client/ux/company-hub-tabs.spec.ts tests/lib/delegation/delegation-tree.spec.ts tests/client/tabs/dag-panel.spec.ts` → 38/38 PASS
- 提交：commit b0114c90
