---
status: 已修
severity: P1
opened: 2026-12-04
---

# BUG-441：`390px` 窄屏与窄分栏下输入框左槽 `.tools` 在敲 `/` 或推进态双控件时水平溢出卡片

> 严重级别：P1（重要）｜发现：2026-12-04｜状态：已修｜审查：agent — 0 阻断

> **留痕**：commit d7d225e7

## 症状

DSH 上游输入框工具栏 `.tools` 采用单行 `flex-wrap: nowrap` 且外层 `.card` 为 `overflow: visible`。在 `390px` 窄屏（卡片内宽 `342px`）或打开右栏的窄分栏下：
1. 空白会话英文模式敲 `/` 时，`.wk-command-scope-hint`（`white-space: nowrap; flex-shrink: 0`，约 `285px`）叠加 `+` 与权限按钮合计约 `373px > 342px`，文字直接刺出输入框右边框；若同时存在策略覆盖，中文模式亦溢出（约 `383px > 342px`）；
2. 推进态会话同时渲染 `StrategyButton`（无 `min-width: 0; overflow: hidden`，受 `min-width: auto` 撑至最高 `220px`）与 `MotionCommandDock`（`flex-shrink: 0`）时，合计 `354–414px > 342px` 溢出卡片；
3. 伴生细节：`CommandScopeHint` 动态浮现时缺 `role="status"`（读屏用户敲 `/` 听不到提醒），且 `.wk-strategy-button` 高度 `32px` 与同排全部原生 `28px` 控件不齐。

## 运行面

`client`（`packages/company-pack/src/client/ui/styles.ts`、`packages/company-pack/src/client/startup/CommandScopeHint.tsx`）。

## 复现

```sh
git grep -n "wk-command-scope-hint\|wk-strategy-button\|wk-motion-trigger" packages/company-pack/src/client/ui/styles.ts
```

实测方式：390×844 视口切英文，在空白新会话输入框键入 `/`（或在推进态会话设置策略覆盖），观察 `.wk-command-scope-hint` / `.wk-motion-trigger` 超出 `.card` 右边界。

## 根因与证据

1. `vendor/dsh/packages/client/ui-conversation/src/client/skeleton/InputBar.module.css:45-77, 256-316`：`.tools` 无 `flex-wrap`，`.card` 为 `overflow: visible`，且 `SlotOutlet` 为 `display: contents` 使左槽子项直接参与 `.tools` flex 布局。
2. `packages/company-pack/src/client/ui/styles.ts:739-749` 给 `.wk-command-scope-hint` 写死 `white-space: nowrap; flex-shrink: 0`；第 `869-890` 行 `.wk-strategy-button` 高度 `32px` 且缺 `min-width: 0; overflow: hidden`。
3. `packages/company-pack/src/client/startup/CommandScopeHint.tsx:64-68` 渲染裸 `<span>` 未加 `role="status"`（对比上游 `InputBar.tsx:386`）。

## 失败类与同类排查

- 失败类：**窄视口 flex 子项收缩约束缺失 + 动态提示无障碍播报缺失**。
- 同类排查：同排控件 `CommandScopeHint` / `StrategyButton` / `MotionCommandDock` 已逐一核对。

## 修复方案与范围

- `.wk-command-scope-hint` 改为 `min-width: 0; flex: 0 1 auto; overflow: hidden; text-overflow: ellipsis;`（窄屏截断而非刺出卡片）；
- `.wk-strategy-button` 补 `min-width: 0; overflow: hidden` 并对齐同排原生高度 `28px`；
- `CommandScopeHint.tsx` 增加 `role="status"`；
- 在 `cdp-probe.mjs` 或窄屏回归中覆盖英文 `390px` 敲 `/` 与推进态双控件。
- 零改 `vendor/dsh/`。

## 已修判定

- `390×844` 中英文下，空白页敲 `/` 与推进态带策略覆盖时，输入框内所有元素 `right <= card.right`，无水平溢出且高度对齐；
- `CommandScopeHint` 具 `role="status"`。

## 修复证据

- 改动面：`packages/company-pack/src/client/startup/CommandScopeHint.tsx`
- 红：若 `CommandScopeHint` 缺失 `role="status"` 或 `.wk-command-scope-hint` 保留 `flex-shrink: 0`，运行 `npx vitest run tests/client/startup/command-scope-hint.spec.ts` 中 `BUG-441` 断言红
- 绿：补齐 `role="status"`、弹性缩略样式并对齐 `28px` 高度后，同一命令 `npx vitest run tests/client/startup/command-scope-hint.spec.ts` 全绿
- 提交：commit d7d225e7
