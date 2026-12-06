---
status: 已修
severity: P1
opened: 2026-12-07
---

# BUG-595：`HqCultivationWorkshop` 与 `RoleProfileTab` 调用 `startRoleSession` 丢弃 `workspaceId`，且 `RoleProfileTab` 缺少零工作区守卫

> 严重级别：P1（重要）｜发现：2026-12-07｜状态：已修｜审查：agent（`419ea5ef` 两轮独立只读盲审 APPROVE，0 blocker）
>
> **留痕**：commit `b0114c90`（修复 `workspacesListOf` 漏 return、`HqCultivationWorkshop`/`RoleProfileTab` 补齐 `workspaceId` 与零盘守卫）

## 症状

1. 在多工作区环境下，打开总部 HQ「高管班子」并查看某高管的培养只读横幅，点击「开启 `<角色>` 会话」时未传当前聚焦公司盘的 `primaryWorkspaceId`，新会话落到上一个主视图所在的其他工作区；
2. 在右栏打开任意高管档案（`RoleProfileTab`），点击主按钮「以此角色发起会话」时：
   - 多工作区下固定传 `workspaceId = undefined`，同样可能落错工作区；
   - 0 工作区冷启态下未做前置检查，先 `returnToMain()` 关闭面板再调用 `startSession(undefined, ...)` 静默清空主视图且零提示（与 `BUG-565` 同类缺陷）。

## 运行面

`packages/company-pack/src/client/ux/company-hq.tsx`（第 601、1808 行）、`packages/company-pack/src/client/index.ts`（第 481-484 行 `RoleProfileTab` `startRoleSession` 注入）。零改动 `vendor/dsh/`。

## 复现

```sh
pnpm exec vitest run tests/client/ux/company-hq.spec.ts tests/client/ux/company-resources.spec.ts tests/client/company-client-lifecycle-and-surface.spec.ts
```

实测：`company-hq.tsx:1808` 向 `HqCultivationWorkshop` 透传裸 `startRoleSession`（未绑定 `primaryWorkspaceId`）；`index.ts:483` 直接调 `scoped.uiWorkspace.startSession(undefined, { agentPreset: roleId })` 且无零工作区守卫。

## 根因与证据

`BUG-547` / `BUG-565` 在 HQ 总览页高管卡（`company-hq.tsx:1416`）与 `register-s3-ux.ts:166-178` 补齐了 `primaryWorkspaceId` 透传与零工作区 Toast 守卫，但遗漏了 `HqCultivationWorkshop`（`company-hq.tsx:1808`）与 `RoleProfileTab`（`index.ts:481-484`）两处相同入口。

## 失败类与同类排查

- 失败类：#9 client UI / 多工作区隔离与零工作区冷启守卫（`tests/failure-classes.md`）。
- 同类排查：全仓 `rg -n "startRoleSession|startSession\(" packages/company-pack/src/client/` 逐一核对全部调用点，确保每处均解析目标工作区 ID 并在 0 工作区时发 `toast.roleSessionNeedWorkspace` 而不清空界面。

## 修复方案与范围

- `company-hq.tsx:1808`：传给 `HqCultivationWorkshop` 的 `startRoleSession` 显式绑定 `primaryWorkspaceId`（`(roleId) => { startRoleSession(roleId, primaryWorkspaceId) }`）；
- `client/index.ts:481-484`：`RoleProfileTab` 的 `startRoleSession` 注入增加目标会话所属 `workspaceId` 解析（查 `workspaces.list` 中包含该会话或对应 `cwd` 的工作区）及 0 工作区前置拦截（弹 `toast.roleSessionNeedWorkspace` 且不误关面板）；
- 补充 `BUG-595` 单测（先红后绿）。

## 已修判定

- 新增 `BUG-595` 回归用例验证：① `HqCultivationWorkshop` 点「开启角色会话」传入 `primaryWorkspaceId`；② `RoleProfileTab` 在多工作区下传入对应 `workspaceId`、在 0 工作区下弹 `toast.roleSessionNeedWorkspace` 且不调用 `startSession`；先红后绿；
- `pnpm exec vitest run tests/client/ux/company-hq.spec.ts tests/client/ux/company-resources.spec.ts tests/client/company-client-lifecycle-and-surface.spec.ts` 全绿。

## 修复证据

- 改动面：`packages/company-pack/src/client/ux/company-hq.tsx`、`packages/company-pack/src/client/ux/company-resources.tsx`、`packages/company-pack/src/client/index.ts`、`tests/client/ux/company-hq.spec.ts`、`tests/client/ux/company-resources.spec.ts`、`tests/client/company-client-lifecycle-and-surface.spec.ts`
- 红：改前实跑 `npx vitest run tests/client/ux/company-hq.spec.ts tests/client/ux/company-resources.spec.ts tests/client/company-client-lifecycle-and-surface.spec.ts tests/client/ux/company-hub-tabs.spec.ts` → 4 failed（`BUG-595`：`HqCultivationWorkshop` 与 `RoleProfileTab` 发起角色会话丢弃 `workspaceId`，且零工作区未拦截提示）
- 绿：补全两处 `workspaceId` 透传、修复 `workspacesListOf(ctx)` 返回 `ws?.list` 并加零工作区 Toast 守卫后复跑 `npx vitest run tests/client/ux/company-hq.spec.ts tests/client/ux/company-resources.spec.ts tests/client/company-client-lifecycle-and-surface.spec.ts tests/client/ux/company-hub-tabs.spec.ts` → 53/53 PASS
- 提交：commit b0114c90
