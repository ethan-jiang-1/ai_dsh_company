---
status: 已修
severity: P1
opened: 2026-12-04
---

# BUG-473：`collectNonCompanySessionIds` 与 `subagentHistoryTargets` 读取不存在的 `byId[id].parentSessionId`（DSH 客户端真实字段为 `parentId`）

> 严重级别：P1（重要）｜发现：2026-12-04｜状态：已修｜审查：agent（独立盲审）— 0 阻断
>
> **留痕**：commit 8def1831

## 症状

`BUG-450` 修复（commit `8e2a094c`）引入的跨子代理扫查与非公司子代理排除逻辑在客户端运行时两条分支退化失效：
1. 在 `byId` 已入驻子代理会话但 `subagentCatalog` 投影未到或仅通过 `byId` 回退扫查时，`subagentHistoryTargets` 检查 `typeof summary.parentSessionId === 'string'` 恒为假，子代理仍被跳过、其未决提问/审批在作战室与 HQ 隐身；
2. `collectNonCompanySessionIds` 中的 `parentExcluded` 恒为 `false`，当非公司 `standard` 根会话启动一个使用 support preset（如 `worker`）或暂缺 `agentPreset` 的子代理时，该子代理不会被归入 `excluded`，造成待办与历史扫描泄漏。

## 运行面

`client`（`packages/company-pack/src/client/data/workspace-text.ts`、`packages/company-pack/src/client/presence/attention-history.ts`）。

## 复现

```sh
git grep -n "parentSessionId\|parentId" packages/company-pack/src/client/ vendor/dsh/packages/api/session-controller/src/client/sessions/service.ts
```

1. 核对 `vendor/dsh/packages/api/session-controller/src/client/sessions/service.ts:27-36, 641, 655-656`：服务端 RPC `SessionSummary` 上的 `parentSessionId` 在进入客户端 `SessionListState.byId` 时已显式重映射为 **`parentId?: SessionId`**，`byId[id]` 运行时对象没有 `parentSessionId` 属性。
2. 核对 `packages/company-pack/src/client/data/workspace-text.ts:191-212`：`collectNonCompanySessionIds` 仅声明并读取 `entry.parentSessionId`（第 195、209 行）。
3. 核对 `packages/company-pack/src/client/presence/attention-history.ts:157-164, 255-269`：`CandidateSession` 与 `subagentHistoryTargets` 的 `byId` 回退分支同样只读 `summary.parentSessionId`（第 257、264 行）。

## 根因与证据

作者将服务端 DTO 字段名 `parentSessionId` 直接写到了消费客户端 `sessions.list.byId`（`parentId`）的结构体中，且单元测试 mock 直接喂 `{ parentSessionId }` 掩盖了字段名错配。

## 失败类与同类排查

- 失败类：**Mock 字段名与 `vendor/dsh` 客户端 store 真实形状脱节（影子契约）**。
- 同类排查：`delegation-tree.ts:18` 与 `company-hq.tsx` 已正确使用 `parentId`；仅本次 `BUG-450` 新增的两处回退循环用了 `parentSessionId`。

## 修复方案与范围

- `collectNonCompanySessionIds` 与 `subagentHistoryTargets` 改为优先读取 `parentId`（兼容回落 `parentSessionId`），并使对应单测使用 `vendor/dsh` 真实 `byId` 形状 `parentId`。
- 零改 `vendor/dsh/`。

## 已修判定

- 客户端 `byId` 仅含真实字段 `parentId`（无 `parentSessionId`）时，`standard` 会话派生的 `worker`/空预设子代理正确进入 `excluded`，且仅有 `byId` 的子代理同样被纳入 `subagentHistoryTargets`。

## 修复证据

- 改动面：`packages/company-pack/src/client/data/workspace-text.ts`、`packages/company-pack/src/client/presence/attention-history.ts`
- 红：未读 DSH 真实字段 `parentId` 且 `attention-history` 按不存在的 `parentSessionId` 判定归属；运行 `npx vitest run tests/client/data/workspace-text.spec.ts tests/client/presence/attention-history.spec.ts` 中 `BUG-473` 相关断言红
- 绿：改读 `parentId` 并将子代理归属与历史屏蔽统一收口；同一命令 `npx vitest run tests/client/data/workspace-text.spec.ts tests/client/presence/attention-history.spec.ts` 全绿
- 提交：commit 8def1831
