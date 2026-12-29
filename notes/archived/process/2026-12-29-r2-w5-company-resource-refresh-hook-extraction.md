# Agent Note: W5 第七刀——资源页签 useRefreshableResource hook 抽出

Status: implemented
Archived: 2026-12-29

> Owns: `packages/company-pack/src/client/ux/company-resource-refresh.ts#useRefreshableResource`
> Pin: `tests/client/ux/company-resources.spec.ts`
> Supersedes: 无

## 问题

`client/ux/company-resources.tsx` 1370 行里还嵌着 94 行的 refreshable-snapshot 机制（`pickFreshSnap` + `useRefreshableResource` + `bindTabCommandsEffect`），是通用 hook 而不是这个组件的私事。

## 决定

新建 `client/ux/company-resource-refresh.ts`（94 行）搬走这三个 helper 并导出 `useRefreshableResource`；company-resources 只 import 使用。顺手把被上次插入的 `makeResourceFailure` 挤错位的 `MotionDossierTab` 文档注释挪回原位。company-resources 1370 → 1283 行（-87）。

## 备选方案

- **把 hook 放 plumbing**：plumbing 是纯读面 plumbing，hook 属另一层；单开小文件。
- **不搬 bindTabCommandsEffect**：hook 唯一使用它；一起走。

## 后果

- **买到**：-87 行；hook 边界独立、94 行可单独读。
- **付出**：新文件 + import。
- **未覆盖**：company-resources 仍在 1283 行（两份组件 600+ 行）；company-hq 1032；cultivation 1609。

## 验证

- `tests/client/` 1305 全绿；`pnpm dup` 0 clones；`pnpm verify` / lint / typecheck 全绿。

相关：W5 [role-profile-tab 抽出](2026-12-29-r2-w5-role-profile-tab-extraction.md)。
