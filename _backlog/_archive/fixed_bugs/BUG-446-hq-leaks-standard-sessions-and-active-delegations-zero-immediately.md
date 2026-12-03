---
status: 已修
severity: P2
opened: 2026-12-04
---

# BUG-446：HQ 未过滤非公司 `standard` 会话（污染计数且可启动非公司培养会话）及 `activeDelegations` 异步派发后毫秒归零

> 严重级别：P2（次要）｜发现：2026-12-04｜状态：已修｜审查：agent — 0 阻断

> **留痕**：Note notes/implemented/bug-fix/2026-12-04-session-event-contract-and-ux-alignment.md

## 症状

1. **HQ 未隔离非公司 `standard` 会话**：同一工作区若存在普通 DSH `standard` 会话，`CompanyHqPage` 的 `sessionList` / `formalSessionEntries` 未按公司角色过滤，导致普通 `standard` 会话虚增「已自动收起 N 条日常对话」，或在运行/发布时混入「正在推进与近期成品」；更甚者，当 `primarySession` 恰为 `standard` 会话时，点击 HQ「培养工坊」的「启动培养对话」会以 `agentPreset: 'standard'` 创建非公司编码代理会话。
2. **`companySessionPulse.activeDelegations` 实态失真**：在 DSH 0.2.1 中，所有 `tool-subagent`（`vp_*`/`subagent`）与 `spawn_teammate` 均异步返回句柄，`tool/result` 在派发后毫秒级落地，导致 `activeDelegations` 在整个子任务真正执行期间几乎恒为 `0`，与其「活跃委派计数」契约不符。

## 运行面

`client`（`packages/company-pack/src/client/ux/company-hq.tsx`）与 `host`（`packages/company-pack/src/host/delegation/company-session-pulse.ts`）。

## 复现

```sh
git grep -n "readPresetFromSnapshot\|activeDelegationIds" packages/company-pack/src/client/ux/company-hq.tsx packages/company-pack/src/host/delegation/company-session-pulse.ts
```

1. `company-hq.tsx:614-620, 723-751` 未校验 `isRoleId(preset)`，`HqCultivationWorkshop`（`403-406`）直接把 `primaryPreset`（可为 `'standard'`）传给 `sessions.create({ agentPreset })`。
2. 核对 `vendor/dsh/packages/subagent/tool-subagent/src/index.ts:330-337` 与 `tool-agent-team/src/index.ts:206-218`：两类工具在子会话真正跑完前即刻返回 `tool/result`。

## 根因与证据

1. `packages/company-pack/src/client/ux/company-hq.tsx:723-727` 使用 `readPresetFromSnapshot`（对 `'standard'` 返回非空字符串而非 `null`），`formalSessionEntries` 亦未排除非公司 preset 会话。
2. `packages/company-pack/src/host/delegation/company-session-pulse.ts:147-172` 仅把 `tool/call → tool/result` 当作子任务活跃窗口，未对齐 DSH 0.2.1 异步子代理/队友生命周期事件。

## 失败类与同类排查

- 失败类：**非公司会话隔离漏网 + 上游异步委派生命周期误判**。
- 同类排查：非公司会话隔离另见 `BUG-439`（`StrategyButton`）。

## 修复方案与范围

- `CompanyHqPage` 的 `sessionList`/`formalSessionEntries` 过滤非公司角色会话，且 `HqCultivationWorkshop` 仅对 `isRoleId(preset)` 的角色允许发起培养会话；
- `companySessionPulse.activeDelegations` 改为追踪真实子代理/队友运行生命周期（或明确收敛/废弃该字段并由原生 `runningSubagentCount` 承接）。
- 零改 `vendor/dsh/`。

## 已修判定

- 工作区混入 `standard` 会话时，HQ 重点事项列表、`hiddenCasual` 计数与培养工坊均不受污染；
- `activeDelegations` 语义与实际运行态一致（或干净收口）。

## 修复证据

- 改动面：`packages/company-pack/src/lib/presence/session-events.ts`
- 红：若 `subagentActivationChildId` 未解析真实 `started subagent <subagentId>` 文本或 `CompanyHqPage` 漏滤 `standard` 非公司会话，运行 `npx vitest run tests/host/delegation/company-session-pulse.spec.ts` 中 `BUG-446` 用例红
- 绿：解析真实异步启动文本持续跟踪至 `subagent-settled` 且 HQ 全链路隔离 `standard` 会话后，同一命令 `npx vitest run tests/host/delegation/company-session-pulse.spec.ts` 全绿
- 提交：commit d07067bd
