---
status: 已修
severity: P1
opened: 2026-12-20
---

# BUG-828：客户端漏掉 `duty-*` 升级提问、`viewerSeatsStore` 跨工作区污染，且 HQ 异步竞态与缺重入锁

> 严重级别：P1（重要）｜发现：2026-12-20｜状态：已修｜授权：用户 2026-12-20「终极目标所有bug都要修好」｜审查：agent（独立盲审，0 blocker）
>
> **留痕**：Note [2026-12-20-client-duty-projection-and-hq-race-fixes.md](../../../notes/implemented/bug-fix/2026-12-20-client-duty-projection-and-hq-race-fixes.md)

## 症状
多节点浏览器端存在四处投影失真与并发竞态：
1. **`duty-*` 升级提问被过滤丢弃并误报为跨工作区待办**：`AttentionTab` 与 `CompanyHqPage` 的工作区过滤未豁免 `duty-*`（其 `cwd` 必为独立 `duty-workspace !== ownerWorkspace`），导致远端 consult 升级提问从右侧关注栏和 HQ 桶 1 消失，反被 `summarizeCrossWorkspacePending` 误报为“1 个其他工作区的待办”；
2. **损坏 `collaboration.json` 致 `viewerSeatsStore` 跨工作区污染**：从多节点工作区 A 切到 `collaboration.json` 损坏的工作区 B 时，`viewerSeatsStore.applyText('{corrupt')` 返回 `false` 却不 reset，导致 B 继续显示 A 的 `multi-node`/`cfo` 席位与远程操作；且 `registerSidebarIdentity` 的 `ctx.inject` 漏了 `'workspaces'`；
3. **HQ `await workspaceFileExists` 缺 abort 检查**：切换工作区后被吞掉 `AbortError` 的旧探测结果会继续执行 `setCollaborationInbox(EMPTY)` / `setCollaborationPulse(...)`，清空新工作区数据；
4. **五个多节点 HQ 桶动作处理器缺少同步 ref 重入锁、scope 校验与切换重置**：双击 “Send” 会发两条带不同 `randomUUID()` 的 Hub 签核请求；切工作区后旧回调回写新工作区 `bucketFeedback` 并清空新表单草稿（`CuratedPresetSettingsController.makeDefault` 亦存在复用了更新前 `this.loading` 的同构竞态，见 [BUG-829](BUG-829-client-signoff-delimiter-injection-subagent-defer-misroute-and-archived-body-loss.md) 备注）。

## 运行面
`client`（`AttentionTab.tsx`、`company-hq.tsx`、`workspace-text.ts`、`charter-docs.ts`、`viewer-seats.ts`、`src/client/index.ts`）。

## 复现
HEAD `79963262` 动态实跑（`duty-*` 过滤误伤与 `viewerSeatsStore` 跨区残留；HQ 竞态与重入锁由源码核对实证）：
```sh
node --import tsx/esm -e "
import { filterLivePendingByWorkspace } from './packages/company-pack/src/client/contract/workspace-text.ts'
import { summarizeCrossWorkspacePending } from './packages/company-pack/src/lib/company/charter-docs.ts'
import { createViewerSeatsStore } from './packages/company-pack/src/client/contract/viewer-seats.ts'
const byId = { 'owner-cfo': { id: 'owner-cfo', cwd: '/ws' }, 'duty-abc-g1': { id: 'duty-abc-g1', cwd: '/duty-ws' } }
const live = [{ key: 'k1', kind: 'question', sessionId: 'duty-abc-g1', jumpTo: 'duty-abc-g1', title: 'need owner', summary: 's' }]
console.log({
  keptInOwnerScope: filterLivePendingByWorkspace(live, byId, '/ws').length,
  misclassifiedCrossWs: summarizeCrossWorkspacePending(live, byId, '/ws', new Set()),
})
const vs = createViewerSeatsStore()
vs.applyText(JSON.stringify({ enabled: true, self: 'cfo', hub: { url: 'http://127.0.0.1:1', companyId: 'co' }, seats: {} }))
console.log({ appliedCorrupt: vs.applyText('{corrupt'), stillShowingWsASeats: { mode: vs.get().mode, primarySeat: vs.get().primarySeat } })
"
```
实跑输出：
```text
keptInOwnerScope: 0
misclassifiedCrossWs: { otherWorkspaces: 1, pendingCount: 1 }
{ appliedCorrupt: false, stillShowingWsASeats: { mode: 'multi-node', primarySeat: 'cfo' } }
```

## 根因与证据
- `packages/company-pack/src/client/tabs/AttentionTab.tsx:135-140, 257-264`、`company-hq.tsx:1009-1012, 1524-1527`、`workspace-text.ts:524-534`、`charter-docs.ts:241-265`：均漏掉与兄弟文件 `attention-history.ts:213` / `attention-source.ts:277` 一致的 `duty-*` 豁免。
- `packages/company-pack/src/client/contract/viewer-seats.ts:26-31`（对比 `company-identity.ts:90-102`）：解析失败不 reset；`src/client/index.ts:855` 漏注入 `'workspaces'`。
- `packages/company-pack/src/client/ux/company-hq.tsx:1126-1158`（`workspaceFileExists` 后缺 `if (controller.signal.aborted) return`）与 `:1445-1528`（5 个桶 handler 缺 ref 锁、`activeScopeRef` 守卫与 `charterScopeKey` 重置）。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#9`（client UI 状态机与双投影一致性）。
- 同类排查：`company-hq.spec.ts:4563` 的假 `duty-attn-1` 用了 `/ws` 而非独立 `duty-ws`；`viewer-seats.spec.ts` 未测切工作区；`company-hq.spec.ts` 未测中止竞态与双击重入。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码）：统一用共享 helper 对 `duty-*` 提问在 `AttentionTab`/HQ 豁免工作区剔除且排除出 `crossWsPending`；`viewerSeatsStore` 解析失败（或切工作区时）显式 reset 并补注入 `'workspaces'`；`await workspaceFileExists` 后补 abort 守卫；5 个桶 handler 补同步 ref 锁、`capturedScope` 校验与 `charterScopeKey` 重置。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（远端升级提问丢失、跨工作区席位串染、双击重复发 Hub 签核与异步覆写）。

## 已修判定
- 上述复现中 `keptInOwnerScope === 1`、`misclassifiedCrossWs.pendingCount === 0`；
- 切到损坏 `collaboration.json` 工作区后 `viewerSeatsStore` 立即重置不残留上一工作区席位；
- 中止 `workspaceFileExists` 不清空新工作区数据；双击桶按钮仅发出一次命令且切工作区后旧响应不污染新视图；补齐 client 单测。

## 修复证据

- 改动面：`packages/company-pack/src/client/contract/workspace-text.ts`
- 改动面：`packages/company-pack/src/client/contract/viewer-seats.ts`
- 改动面：`packages/company-pack/src/client/index.ts`
- 改动面：`packages/company-pack/src/client/ux/company-hq.tsx`
- 红：修复前 跨盘/坏 JSON 污染 viewerSeatsStore，duty-* 升级提问被过滤，HQ 异步中止与双击重入竞争（对应 `pnpm test tests/client/wiring/viewer-seats.spec.ts tests/client/ux/company-hq.spec.ts tests/client/contract/workspace-text.spec.ts` 失败）。
- 绿：修复后 豁免 duty-* 升级提问、坏配置 reset、提取 runBucketAction 与 attachLateWorkspacesSubscription 后通过（同一 `pnpm test tests/client/wiring/viewer-seats.spec.ts tests/client/ux/company-hq.spec.ts tests/client/contract/workspace-text.spec.ts` 通过）。
- 提交：commit ddeaec6a458892c6773ff000296b8f7b8b1c2c65
