---
status: 已修
severity: P1
opened: 2026-11-28
---

# BUG-414：四段 `SegmentedControl`、长句 `<Tag>`、`CultivationJournal/Feedback` 与培养工坊右侧空态在窄屏/英文下溢框裁切或首屏留空

> 严重级别：P1（多处真实版式破损：390px 移动端 HQ 顶栏「培养工坊」右溢裁断至 `right: 427 > 390`、英文作战室四段控件超 506px 在标准右栏裁切；HQ 培养工坊右侧「启动培养对话」被长左栏推到 600px 折下致首屏整列黑/白死区；窄屏「出处：」竖折两行与 `<Tag>` 长句撑破容器）｜发现：2026-11-28｜状态：已修（`690360ad`）｜审查：独立只读盲审两轮通过（`2c769f73-2aa5-4eab-b8f0-6e1e4f2ddab0`，0 阻断）｜留痕：[批次 Note](../../../notes/implemented/bug-fix/2026-11-28-round4-ux-and-runtime-bugfixes.md)

## 症状

1. **四段 `SegmentedControl` 在窄屏与英文右栏横向裁切**（真 Chromium 实拍 `runtime/tmp/ux-deep-hunt/zh/12a-390-hq-overview.png`、`12b`、`12c` 亲证 `clippedRight: [{ text: "培养工坊", right: 427, vw: 390 }]`）：
   - 390px 视口下，HQ 顶栏第 4 个标签「培养工坊」直接被右边缘切掉一半；英文版 `Overview | Ledger & Deliverables | Strategy | Cultivation Workshop` 最小宽达 ~734px，在 390/480/768px 全部溢框；
   - 右栏 `OpsHubTab` 英文版 `Presence | Inbox | Board | Dependencies` 因上游 `grid-auto-columns: 1fr` 强等宽最小需 ~506px，在标准 360–440px 桌面右栏及窄屏下直接把 `Dependencies` 切出右缘（`12d-390-chat.png` 亦见窄屏分屏把右栏压成两列 195px 裁切 `依赖图`）。
2. **HQ 培养工坊右侧空态掉出首屏成巨型死区**（真 Chromium 实拍 `zh/10a-hq-cultivation-compose.png`、`en/10a-hq-cultivation-compose.png`、`zh/10d-hq-cultivation-embedded-live.png` 亲证）：
   - 展开创作表单或记录较多时，左侧看板高至 ~1400–1500px，右侧 `.wk-hq-cultivation-chat` 被同轨拉伸且 `.wk-hq-cultivation-empty` 以 `height: 100%; justify-content: center` 居中，将 CEO 头像与「启动培养对话」整块推到 600px 以下折外，用户进入培养工坊首屏看到右侧是一整块完全空白的巨型方框。
3. **长句 `<Tag>`、`CultivationJournal/Feedback` 与 `.wk-cultivation-source` 窄栏挤爆**：
   - `CultivationInbox` / `CultivationMine` / `BoardPanel` 将 30–100 字自由长句或长状态句放进 `white-space: nowrap` 的 `<Tag>`，撑破窄栏卡片；
   - `CultivationJournal` 与 `CultivationFeedback` 漏挂 `.wk-cultivation-list`，回退吃到 `.wk-row-name { flex: 0 0 11rem }`，英文态 `VP-Sales + Directory unreachable`（~208px > 176px）压叠到右侧任务列，赞踩文本全屏被锁死在左侧 176px 竖条；
   - `.wk-cultivation-source`（实拍 `zh/12c-390-hq-cultivation.png` 亲证）前导 `<span>` 缺 `flex: none; white-space: nowrap`，在 390px 被 `<PathLabel>` 挤成两行竖排 `出\n处:`。

## 运行面

- **面 = client**：
  - [styles.ts](../../../packages/company-pack/src/client/ui/styles.ts#L175-L182,L1024-L1038,L1191-L1204,L1257-L1349)
  - [company-hub-tabs.tsx](../../../packages/company-pack/src/client/tabs/company-hub-tabs.tsx#L128-L147)
  - [CultivationBoardSections.tsx](../../../packages/company-pack/src/client/cultivation/CultivationBoardSections.tsx#L66,L90-L91,L369-L421)
  - [CultivationInbox.tsx](../../../packages/company-pack/src/client/cultivation/CultivationInbox.tsx#L107,L125-L132)
  - [company-panels.tsx](../../../packages/company-pack/src/client/tabs/company-panels.tsx#L134,L139)
  - [company-triggers-shortcuts.ts](../../../packages/company-pack/src/client/ux/company-triggers-shortcuts.ts#L48-L64)

## 复现

```sh
pnpm test tests/client/ui/client-css.spec.ts tests/client/ux/company-hq.spec.ts tests/client/cultivation/cultivation-board.spec.ts
```

真 Chromium 复现：`node runtime/tmp/ux-deep-hunt/hunt.mjs --lang zh` 实测 `12a`/`12b`/`12c` `clippedRight` 命中 `培养工坊 right=427 > vw=390`、`10a` 右侧工坊首屏整栏空白、`12c` `出处：` 折成两行。

## 根因与证据

1. 上游 `vendor/dsh/packages/client/ui-primitives/src/SegmentedControl.module.css:11-54` 强制 `inline-grid; grid-auto-columns: 1fr` + `padding: 0 16px; white-space: nowrap`，而 `.wk-hq-header-actions` 与 `.wk-hub-bar` 无横向滚动容错或窄屏压缩；`openSubagentAside`（`company-triggers-shortcuts.ts:60`）在 `<768px` 窄屏仍传 `{ preferNewPane: true }` 强拆两列。
2. `.wk-hq-cultivation-split` 位于可滚动 `.wk-hq-body` 内却用 `height: 100%` 与自适应高网格轨道，右栏未设粘性/视口上限高度（或顶部对齐），长左栏直接把垂直居中的空态卡拉出视口。
3. 上游 `Tag.module.css:13` 固定 `white-space: nowrap` 无 `max-width`，误承载自由长句；`CultivationJournal`/`CultivationFeedback` 漏加 `.wk-cultivation-list`；`.wk-cultivation-source > span` 漏 `flex: none; white-space: nowrap`。

## 失败类与同类排查

- **失败类**：容器内假设桌面宽屏单行/固定短内容，未按上游原语真实几何（等宽 grid `SegmentedControl`、不换行 `Tag`、全局 `11rem` `.wk-row-name`）做窄屏与长内容约束。
- **同类排查**：同步检查 `ArchiveHubTab`（2 段 `SegmentedControl` 宽裕）、`LedgerTab`/`DeliverablesTab`（已用专属 grid）、`RoleProfileTab`（已于 `BUG-411` 修复），仅上述 4 组容器遗留。

## 已修判定

- HQ 顶栏与右栏 `SegmentedControl` 外壳在窄屏与英文态支持不裁切滚动/自适应紧凑显示，`390px` 实测 `clippedRight === []` 且英文 440px 右栏 4 项均完整可见；`openSubagentAside` 在 `<768px` 禁用 `preferNewPane`；
- `.wk-hq-cultivation-split` 保持左右独立滚动或右栏 `position: sticky` / 有界可视高，确保展开长创作表单时「启动培养对话」卡始终首屏居中可见、绝不出现整列空白死区；
- 长句 `<Tag>` 补齐允许换行或改普通正文承载、`CultivationJournal`/`CultivationFeedback` 补 `.wk-cultivation-list`、`.wk-cultivation-source > span:first-child` 锁 `flex: none; white-space: nowrap`；
- 补齐 `client-css.spec.ts` / `cultivation-board.spec.ts` 先红后绿单测，并重跑真 Chromium 390px / 768px / 1440px 暗色+英文实拍验证全零裁切、零死区。

## 修复证据

- 改动面：`packages/company-pack/src/client/ui/styles.ts` · `packages/company-pack/src/client/cultivation/CultivationBoardSections.tsx` · `packages/company-pack/src/client/cultivation/CultivationInbox.tsx` · `packages/company-pack/src/client/tabs/company-panels.tsx` · `packages/company-pack/src/client/ux/company-triggers-shortcuts.ts` · `tests/client/ui/client-css.spec.ts` · `tests/client/cultivation/cultivation-board-actions.spec.ts` · `tests/client/ux/company-triggers-shortcuts.spec.ts`
- 红：`pnpm -s exec vitest run tests/client/ui/client-css.spec.ts tests/client/cultivation/cultivation-board-actions.spec.ts tests/client/ux/company-triggers-shortcuts.spec.ts` 失败（缺 `.wk-tag-wrap`、`.wk-hub-bar` / `.wk-hq-cultivation-chat` sticky 约束、`CultivationJournal` / `Feedback` 缺 `.wk-cultivation-list`、`openSubagentAside` 在 `<768px` 仍传 `preferNewPane: true`）。
- 绿：`pnpm -s exec vitest run tests/client/ui/client-css.spec.ts tests/client/cultivation/cultivation-board-actions.spec.ts tests/client/ux/company-triggers-shortcuts.spec.ts` 68/68 通过（20 + 42 + 6），`pnpm typecheck` / `pnpm lint` / `pnpm dup` 均通过。
- 提交：commit 690360ad
