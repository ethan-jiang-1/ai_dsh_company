---
status: 已修
severity: P1
opened: 2026-12-21
---
# BUG-924：safeCompanyWorkspaceId 的 preferred 分支不按 workspaceId 回查 path——duty-workspace 的 workspaceId 被守卫放行，startSession 可落回 duty-workspace

> 严重级别：P1（重要）｜发现：2026-12-21｜状态：已修｜授权：用户 2026-12-21「bug都得修啊……静默自主执行」
>
> **留痕**：commit 76c86465470eb2a8ca2759e7708ba0d289493c73

## 症状
`safeCompanyWorkspaceId(items, preferred)` 的契约（BUG-845）是「HQ/侧栏新建会话只许落到真实 owner 工作区；duty-workspace 绝不能成为新建普通会话的落点」。但 `preferred` 分支只做 `isDutyPath(preferred)`——从不按 `workspaceId` 回查 `items[].path`。DSH 的 `WorkspaceView.workspaceId` 是生成的 WorkspaceId，与 `path` 是两个独立字段（`vendor/dsh/packages/extensions/cordis-host-runner/src/api-catalog.ts:14293-14295` 的 `WorkspaceView`）。因此传 duty-workspace 的 **workspaceId**（不是 path）时守卫放行、返回该 id；只有传 duty path 或走 fallback 循环时才认得出。实跑：`preferred='ws-duty-1'`（其 path 是 `.../duty-workspace`）→ 返回 `"ws-duty-1"`（应回退 `"ws-owner-1"` / undefined）。

**可达链（补证，r3d 实跑 `runtime/tmp/round3d/r3d-duty-reach.ts`）**：duty-* 会话挂在 duty-workspace 的 `sessionIds` 里、在侧栏可见可开（`host/company-node/duty-agent.ts:129-139` 的 workspaceRegistry.create + attachSession，`agentPreset = identity.self`）→ 公司 `@role` 芯片在该会话里可交互（`client/ux/company-user-text.tsx:146-158` 只判 `isRoleId(preset)`，`:237-239` 把当前会话 id 传给 `openRole(roleId, sessionId)`）→ `client/index.ts:451-455` 生成 `companyRoleAddress`（`dsh-resource://company-role/ceo?session=duty-…`）→ `company-resources.tsx:1386` 的 `activeSid = target.sessionId ?? deps.currentSessionId()`、`:1435` 回填、`:979` 的 `scopedSessionId` = duty id → `:1011` `startRoleSession(roleId, scopedSessionId)` → `client/index.ts:515-536` 由 duty session 反查 workspaceId = duty-workspace 的 id → `safeCompanyWorkspaceId(wsSnapshot?.items, workspaceId)` 的 preferred 分支原样返回 → `:539-542` `scoped.uiWorkspace.startSession(safeWorkspaceId, { agentPreset: roleId })` → 新普通会话落进 duty-workspace。对照 `pickCompanySessionTarget` 那条路被 duty 过滤（`:499-501`），不是入口。

## 运行面
`client`（`packages/company-pack/src/client/contract/workspace-text.ts:590-602`；调用 `client/index.ts:515-536`、`client/ux/company-resources.tsx:1011`、`client/ux/register-s3-ux.ts:204-214`）。

## 复现
```sh
node --import tsx/esm --input-type=module <<'EOF'
import { safeCompanyWorkspaceId } from './packages/company-pack/src/client/contract/workspace-text.ts'
const items = [
  { workspaceId: 'ws-duty-1', path: '/opt/company/duty-workspace' },
  { workspaceId: 'ws-owner-1', path: '/opt/company/owner' },
]
console.log('preferred=duty workspaceId ->', JSON.stringify(safeCompanyWorkspaceId(items, 'ws-duty-1')))
console.log('preferred=duty path ->', JSON.stringify(safeCompanyWorkspaceId(items, '/opt/company/duty-workspace')))
console.log('no preferred ->', JSON.stringify(safeCompanyWorkspaceId(items)))
EOF
```
实跑输出：
```text
preferred=duty workspaceId -> "ws-duty-1"
preferred=duty path -> "ws-owner-1"
no preferred -> "ws-owner-1"
```

## 根因与证据
- `packages/company-pack/src/client/contract/workspace-text.ts:595-601`：`if (typeof preferred === 'string' && preferred !== '' && !isDutyPath(preferred)) return preferred` 直接返回，不回查 `items` 中 `workspaceId === preferred` 的 `path`；只有 fallback 循环（`:596-601`）才检查 `item.path` 与 `item.workspaceId`。
- 调用面：`client/index.ts:515-536` 由 `sessionId` 所在 workspace item 反查 `workspaceId` 后直接交 `safeCompanyWorkspaceId`；`company-resources.tsx:1011` 的 `startRoleSession(roleId, scopedSessionId)` 用 `scopedSessionId`（当前会话）。
- duty-workspace 的 path 由 `host/company-node/duty-host.ts:42` 的 `dutyWorkspacePath()` 给出（`<dshHome>/duty-workspace`）——与 workspaceId 不同形。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#9`（client UI / 路由目标）与 `#10`（配置 / profile / 组合）。
- 同类排查：同函数 fallback 循环已按 `item.path` / `item.workspaceId` 双查；缺口只在 `preferred` 提前返回分支。`company-user-text.tsx` 的 @role 芯片只判 isRoleId（duty 会话里也生效）——入口。已修 BUG-845 修的是 `startSession(undefined, …)` 落到 `currentWorkspaceId ?? recent` 的路径，这一条是「有 workspaceId 时守卫误放行」的另一入口。`filterLivePendingByWorkspace` 的 duty 豁免（BUG-828）不涉此；`pickCompanySessionTarget` 的 duty 过滤（BUG-812）不涉此。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码）：`preferred` 分支也要在 `items` 里按 `workspaceId` 找到对应项并检查其 `path`（找不到时不得直接返回）；或统一走 fallback 循环的同一判据。补「preferred= duty workspaceId → 不返回它」的 spec。
- 材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（新建会话可落进 duty-workspace，同 BUG-845 一类）。

## 已修判定
- 上面复现第一行不再返回 `"ws-duty-1"`（回退 `"ws-owner-1"` / undefined）；传 duty path 与无 preferred 的既有行为不回归。
- 端到端：duty 会话里点 @role 芯片 → 角色档案 → 「开始会话」不得落进 duty-workspace。

## 修复证据

- 改动面：`packages/company-pack/src/client/contract/workspace-text.ts`、`tests/client/contract/workspace-text.spec.ts`
- 红：修复前 `pnpm test tests/client/contract/workspace-text.spec.ts` 的 BUG-924 回归断言失败（原复现命令实跑红）。
- 绿：接回修复后同一 `pnpm test tests/client/contract/workspace-text.spec.ts` 通过（绿）。
- 提交：commit 76c86465470eb2a8ca2759e7708ba0d289493c73
