# Agent Note: W5 第九刀——MotionDossierTab 抽出 motion-dossier-tab.tsx

Status: implemented
Archived: 2026-12-29

> Owns: `packages/company-pack/src/client/ux/motion-dossier-tab.tsx#MotionDossierTab`
> Pin: `tests/client/ux/company-resources.spec.ts`
> Supersedes: 无

## 问题

`client/ux/company-resources.tsx` 1123 行里 600+ 行是 `MotionDossierTab`（动议卷宗右栏页签体）＋ `MOTION_CHECKS`/`UnifiedCheckItem`/`MotionDossierInjected`，还有一个带 `as unknown as` 的 `makeResourceFailure`。组件与协议注册（`registerCompanyResources`）挤在一起。

## 决定

新建 `client/ux/motion-dossier-tab.tsx`（635 行）：搬 `MotionDossierInjected`、`MotionDossierTabProps`、`MOTION_CHECKS`、`UnifiedCheckItem`、`MotionDossierTab`；`makeResourceFailure` 先随块进过本文件，后因共用需求移到 `company-resources-plumbing.tsx`。伴生：
- 共用 helper（`warnUnexpectedResourceError` / `clipBoardOf` / `isSignalAborted` / `makeResourceFailure`）移入 `company-resources-plumbing.tsx` 并 export；`CompanyMotionResourceData` 类型移入 `motion-resource-text.ts`（company-resources re-export 给 tests）。
- `makeResourceFailure` 的 `as unknown as` 基线随文件搬迁：`static-audit-baselines.json` 的 `srcAsUnknownAs` / `unknownCastExemptionMeta` / `ratchetExemptionMeta.srcAsUnknownAs` 从 company-resources 条目移到 plumbing；`no-unknown-casts-baseline.json` 同 hash 条目一同搬。
- company-resources 1123 → 440 行；清理大量 unused import（`useCallback` 等 React/`Button`/CSS modules 都随组件走了）。

## 备选方案

- **保留 makeResourceFailure 在 company-resources**：dossier 需从它 import → 循环；必须共享。
- **不搬 as-unknown 基线直接改 cast**：`ResourceFailure` 外部类型结构窄，未冒险；搬基线 + 保留原有 reason。
- **再拆 dossier 内部子组件**：635 行仍大；下一步可议。

## 后果

- **买到**：company-resources 从 1123 → 440 行（-683），只剩协议注册；dossier 独立 635 行；plumbing 到 215 行。
- **付出**：跨 4 文件的 helper/类型搬迁 + 3 处 baseline 元数据迁移；本轮中途误删/漏 import 多次，靠 tsc 逐个修回（最终全绿）。
- **未覆盖**：dossier 635 行、company-hq 1032、cultivation 1609、cultivation-copy 695、tests 瘦身。

## 验证

- `tests/client/` 1305 全绿；`pnpm dup` 0 clones；`pnpm verify` / lint / typecheck 全绿。

相关：W5 [company-hq-slots 抽出](2026-12-29-r2-w5-company-hq-slots-extraction.md)。
