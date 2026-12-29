# Agent Note: W5 第五刀——hq section/focus stores 抽到 hq-section-store.ts

Status: implemented
Archived: 2026-12-29

> Owns: `packages/company-pack/src/client/ux/hq-section-store.ts#createHqSectionStore`
> Pin: `tests/client/ux/company-hq.spec.ts`
> Supersedes: 无

## 问题

`client/ux/company-hq.tsx` 1075 行：`HqSection` / `HqFocusIntent` / `HqSectionStore` 与 `createHqSectionStore`（快照 stores）内联在入口页面文件里，`register-s3-ux` 与 tests 只能从 component 文件 import。

## 决定

新建 `client/ux/hq-section-store.ts`（45 行）：搬走 `HqSection`、`HqFocusTarget`、`HqFocusIntent`、`HqSectionStore`、`createHqSectionStore`；company-hq 从新文件 import + re-export（`register-s3-ux` 与 tests 的 import 路径不变）。company-hq.tsx 1075 → 1032 行。

## 备选方案

- **搬 HqFocusIntent 相关 http 状态**：不是独立；只搬 store。
- **拆整个 component**：下一步再说，改 en masse 风险大。

## 后果

- **买到**：-43 行；store 能在不看 1000 行组件的情况下阅读。
- **付出**：新文件 + import 清理（`createSnapshotStore`/`SnapshotStore` 从 company-hq 的 import 移除）。
- **未覆盖**：company-hq 的 1032 行主组件（hooks 簇）未拆；其余 W5。

## 验证

- `tests/client/` 1305 全绿；`pnpm dup` 0 clones；typecheck/lint/verify 全绿。

相关：W5 [company-resources plumbing 抽出](2026-12-29-r2-w5-company-resources-plumbing-extraction.md)。
