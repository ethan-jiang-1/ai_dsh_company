---
status: 已修
severity: P0
opened: 2026-12-20
---

# BUG-812：`duty-*` 会话劫持 `primarySession`、`viewerSeatsStore` 与 `pickBaseSessionId`，崩溃多节点 HQ 视图

> 严重级别：P0（阻断）｜发现：2026-12-20｜状态：已修｜授权：用户 2026-12-20「终极目标所有bug都要修好」｜审查：agent（独立盲审，0 blocker）
>
> **留痕**：Note [2026-12-20-client-duty-projection-and-hq-race-fixes.md](../../../notes/implemented/bug-fix/2026-12-20-client-duty-projection-and-hq-race-fixes.md)

## 症状
多节点下 `duty-<hash>-g1` 会话强制住独立的 `<dshHome>/duty-workspace`（无 `.dsh-company/collaboration.json` 及公司盘），但其 `origin !== 'subagent'` 且 `agentPreset` 是有效角色。客户端多处选择逻辑未排除 `duty-*`：
1. 在 HQ 四桶点 “Open session” 进入某条 `duty-*` 会话（`retainedBy.mainView > 0`），`registerSidebarIdentity` 立刻选中 `duty-*` → 读 `duty-workspace/.dsh-company/collaboration.json` ENOENT → `viewerSeatsStore.applyText(undefined)` **把整个浏览器节点重置回单机 `ceo` 模式（`LEGACY_VIEWER_SEATS`）**；
2. 冷启动且夜间刚发生远端 consult 时，`duty-*` 因 `updatedAt` 最新被选为 `primarySession` 与 `baseId`，HQ 所有四桶、交付物、台账、规则、章程全部读空，操作命令落向 `duty-workspace` 报 `uninitializedScopeError`。

## 运行面
`client`（`workspace-text.ts`、`src/client/index.ts`、`company-hq.tsx` 与 `attention-source.ts`）。

## 复现
HEAD `79963262` 动态实跑（`pickCompanySessionTarget`）：
```sh
node --import tsx/esm -e "
import { pickCompanySessionTarget } from './packages/company-pack/src/client/contract/workspace-text.ts'
const snap = {
  byId: {
    'owner-cfo': { id: 'owner-cfo', cwd: '/ws', updatedAt: 100, retainedBy: {} },
    'duty-abc-g1': { id: 'duty-abc-g1', cwd: '/duty-ws', updatedAt: 200, retainedBy: { mainView: 1 } },
  },
  projectionsBySession: {
    'owner-cfo': { values: { agentPreset: 'cfo' } },
    'duty-abc-g1': { values: { agentPreset: 'cfo' } },
  },
}
const whenMainView = pickCompanySessionTarget(snap, new Set(), new Set())?.id
snap.byId['duty-abc-g1'].retainedBy = {}
const whenColdBoot = pickCompanySessionTarget(snap, new Set(), new Set())?.id
console.log({ whenMainView, whenColdBoot })
"
```
实跑输出：
```text
{ whenMainView: 'duty-abc-g1', whenColdBoot: 'duty-abc-g1' }
```

## 根因与证据
- `packages/company-pack/src/host/company-node/duty-host.ts:57-65` 与 `duty-agent.ts:128-138`：host 强制 `duty-workspace` 与 `ownerWorkspace` 物理不相交。
- `packages/company-pack/src/client/contract/workspace-text.ts:483-529`：`pickCompanySessionTarget` 零 `duty-*` 排除，且直接优先返回 `mainView`（即便它是 `duty-*`）。
- `packages/company-pack/src/client/index.ts:942-947`：读不到 `collaboration.json` 即调 `viewerSeatsStore.applyText(undefined)` 退回单机 `ceo`。
- `packages/company-pack/src/client/ux/company-hq.tsx:388-440`：`sessionSummaryList` 与 `pickPrimarySession` 未排除 `duty-*`，且点击 “Open session” 后 `pinnedSessionIdRef` 锁死在 `duty-*`。
- `packages/company-pack/src/client/contract/attention-source.ts:122-139`：`pickBaseSessionId` 未排除 `duty-*`。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#9`（client 双投影一致性与 UI 状态机）。
- 同类排查：现有 `tests/client/ux/company-hq.spec.ts:4563` 伪造 `duty-attn-1` 时把 `cwd` 写成了 `/ws`（违反 host 的 `companyDiskIndependenceProblem`），`workspace-text.spec.ts` 零 `duty-*` 用例；联动 [BUG-828](BUG-828-client-drops-duty-escalations-bleeds-viewer-seats-and-hq-abort-race.md)（`AttentionTab`/HQ 对 `duty-*` 的反向漏排）。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码）：抽取单一谓词 `isDutySessionId(id)` 在 `pickCompanySessionTarget`、`sessionSummaryList`/`pickPrimarySession`、`pickBaseSessionId` 统一排除 `duty-*`（或仅把 `duty-*` 作为可跳转视图，绝不作为公司主会话/席位表/HQ 工作区锚点）；在 `mainView` 切到 `duty-*` 时保持上一 owner 工作区的 `viewerSeatsStore` 与 `primarySession`。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（多节点核心入口“Open session”及过夜冷启动即崩溃多节点模式）。

## 已修判定
- 上述复现中 `whenMainView` 与 `whenColdBoot` 均返回 `'owner-cfo'`；
- 在真实不相交 `cwd`（`/ws` vs `/duty-ws`）下打开 `duty-*` 后返回 HQ，`viewerSeatsStore` 保持多节点本席位、`primarySession` 与 HQ 读盘仍指向 `/ws`；补齐 client 单测。

## 修复证据

- 改动面：`packages/company-pack/src/client/contract/workspace-text.ts`
- 改动面：`packages/company-pack/src/client/contract/attention-source.ts`
- 改动面：`packages/company-pack/src/client/ux/company-hq.tsx`
- 改动面：`packages/company-pack/src/client/index.ts`
- 红：修复前 未排除 duty-* 会话时，冷启动与点开 duty-* 劫持主会话并退回单机 HQ（对应 `pnpm test tests/client/contract/workspace-text.spec.ts tests/client/wiring/attention-source.spec.ts tests/client/ux/company-hq.spec.ts` 失败）。
- 绿：修复后 isDutySessionId 统一分流并隔离主会话投影与 viewerSeatsStore 后通过（同一 `pnpm test tests/client/contract/workspace-text.spec.ts tests/client/wiring/attention-source.spec.ts tests/client/ux/company-hq.spec.ts` 通过）。
- 提交：commit ddeaec6a458892c6773ff000296b8f7b8b1c2c65
