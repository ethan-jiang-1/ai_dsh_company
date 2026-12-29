# Agent Note: W5 第十刀——company-hq 槽/图标适配层抽到 company-hq-slots.tsx

Status: implemented
Archived: 2026-12-29

> Owns: `packages/company-pack/src/client/ux/company-hq-slots.tsx#CompanyHqIcon`
> Pin: `tests/client/ux/company-hq.spec.ts`
> Supersedes: 无

## 问题

`client/ux/company-hq.tsx` 1032 行，离 W5 的「>1,000 行上帝文件 ≤1」只差一点；顶部还混着面板 id、图标、内嵌会话槽适配（`CompanyHqIcon` / `FixedChatConversationView` / `HqCultivationConversationSlot`）。

## 决定

新建 `client/ux/company-hq-slots.tsx`（41 行）搬走 `COMPANY_HQ_PANEL_ID` / `COMPANY_HQ_CULTIVATION_SLOT` / `CompanyHqIcon` / `FixedChatConversationView` / `HqCultivationConversationSlotProps` / `HqCultivationConversationSlot`；company-hq import + re-export（`register-s3-ux`、tests 的 import 路径不变），并清理不再用的 `PropsRenderFactories` / `ConversationViewsProps` / `MainPanelId` import。**company-hq.tsx 1032 → 996 行**（跌破 1000）。

## 备选方案

- **拆 CompanyHqPage 的 hooks 簇**：一次太大；先搬 slot 适配层就够跨线。
- **不重新导出、让消费者改 import 路径**：扩大 diff 且会动 register-s3-ux；re-export 零改。

## 后果

- **买到**：company-hq 到 996 行；适配层可独立看。
- **付出**：新 41 行文件 + 几处 import。
- **未覆盖**：company-hq 主组件 996 行仍是最大 client 组件之一；cultivation 1609 仍 >1000（W5 允许剩 1 份）。

## 验证

- `tests/client/` 1305 全绿；`pnpm dup` 0 clones；typecheck/lint/verify 全绿。

相关：W5 [collaboration-inbox-view 抽出](2026-12-29-r2-w5-collaboration-inbox-view-extraction.md)。
