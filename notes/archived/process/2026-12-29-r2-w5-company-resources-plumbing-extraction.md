# Agent Note: W5 第六刀——company-resources 资源 plumbing 抽出

Status: implemented
Archived: 2026-12-29

> Owns: `packages/company-pack/src/client/ux/company-resources-plumbing.tsx#makeMotionResourceReaders`
> Pin: `tests/client/ux/company-resources.spec.ts`
> Supersedes: 无

## 问题

`client/ux/company-resources.tsx` 1534 行：资源协议的读面 plumbing（`translateResourceFailure`、`makeMotionResourceReaders`、`makeMotionCheckRunner`、`CompanyResourcesDeps`、`MotionTabTitle`/`RoleTabTitle`）与两个 500 行+组件同住。

## 决定

新建 `client/ux/company-resources-plumbing.tsx`（174 行），搬走上述内容；`company-resources.tsx` import + re-export（external import 仍稳）。同时把 `MotionCheckKind` / `MotionCheckOutcome` / `ResourceFailure` 类型挪进共享文件（`motion-resource-text.ts` / plumbing）——否则 plumbing → company-resources 的 type import 会成 client 循环（src-layering 实测红）；当时 `makeResourceFailure` 留在 company-resources（第 9 刀已随 `as unknown` 基线与元数据一起搬进 plumbing，以当时状态为准）。公司资源组件 1534 → 1370 行（-164）。

## 备选方案

- **连 makeResourceFailure 一起搬**：当时新文件 `as unknown` ratchet 0 会红，暂留原处（第 9 刀已随基线搬迁实现）。
- **plumbing 继续从 company-resources 导类型**：循环；把类型下沉共享文件。

## 后果

- **买到**：-164 行；plumbing 可独立读；跨文件循环已断。
- **付出**：多一个新模块、几处类型 re-export、`pnpm dup`/src-layering 上手验证。
- **未覆盖**：company-resources 组件本体 1370 行；company-hq 1032；cultivation 1609；测试瘦身。

## 验证

- `tests/client/` 1305 全绿；`pnpm dup` 0 clones；`pnpm verify` 全绿（src-layering 无循环）；typecheck/lint 绿。

相关：W5 [company-resource refresh hook 抽出](2026-12-29-r2-w5-company-resource-refresh-hook-extraction.md)。
