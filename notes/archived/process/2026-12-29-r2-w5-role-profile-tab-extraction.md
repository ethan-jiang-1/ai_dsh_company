# Agent Note: W5 第八刀——RoleProfileTab 抽出 role-profile-tab.tsx

Status: implemented
Archived: 2026-12-29

> Owns: `packages/company-pack/src/client/ux/role-profile-tab.tsx#RoleProfileTab`
> Pin: `tests/client/ux/company-resources.spec.ts`
> Supersedes: 无

## 问题

`client/ux/company-resources.tsx` 1283 行里含两个大右栏页签体：`MotionDossierTab`（~600 行）与 `RoleProfileTab`（~130 行）。后者独立、边界清晰，值得先搬出去。

## 决定

新建 `client/ux/role-profile-tab.tsx`（153 行）：搬 `RoleProfileInjected`、`RoleProfileTabProps`、`roleCharterKey/roleRedlineKey`、`RoleProfileTab`；company-resources 用 import + re-export。伴生改动：
- `renderPartialWarning` 搬进 `company-resources-plumbing.tsx`（两个 tab 都用；避免循环）。
- `ResourceWarningToken` / `CompanyRoleRecentMotion` / `CompanyRoleResourceData` 搬进 `motion-resource-text.ts`，company-resources re-export 给既有 tests。`clipBoardOf` / `isSignalAborted` 曾误删（随 ResourceWarning 块一起被切）→ 从 HEAD 取回放回原文件再类型检查。
- company-resources 1283 → 1123 行。

## 备选方案

- **MotionDossierTab 一起搬**：600 行且依赖 `useRefreshableResource`、`translateResourceFailure`、`ledgerInline`、`MOTION_CHECKS` 等大量上下文；风险大，另议。
- **新文件 import company-resources 的 helper**：会造 client 循环；把 helper 下沉 plumbing。

## 后果

- **买到**：-160 行；RoleProfileTab 独立可读；类型共享集中。
- **付出**：跨 4 文件的 import/re-export；需注意 `clipBoardOf/isSignalAborted` 之类误删（本轮已修）。
- **未覆盖**：company-resources 仍 1123 行（MotionDossierTab 主体）；company-hq 1032；cultivation 1609。

## 验证

- `tests/client/` 1305 全绿；`pnpm dup` 0 clones；typecheck/lint/verify 全绿（src-layering 无循环）。

相关：W5 [motion-dossier-tab 抽出](2026-12-29-r2-w5-motion-dossier-tab-extraction.md)。
