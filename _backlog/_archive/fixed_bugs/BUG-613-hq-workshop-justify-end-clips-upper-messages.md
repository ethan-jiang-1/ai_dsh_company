---
status: 已修
severity: P1
opened: 2026-12-07
---

# BUG-613：`.wk-hq-cultivation-chat [data-conversation-scroll]` 使用 `justify-content: flex-end` 在多轮溢出时将顶部消息永久截出可滚区域

> 严重级别：P1（重要）｜发现：2026-12-07｜状态：已修｜审查：agent（盲审 0 代码阻断，doc-budget/catalog 已收口）
>
> **留痕**：commit `35239a81`（DSH 0.2.2 升级后 UI/UX 探索三轮缺陷批）

## 症状

在 HQ 总部「高管培养工坊（`HqCultivationWorkshop`）」内嵌会话进行多轮对话，当对话内容超过工作区高度 `calc(100vh - 140px)` 时，用户向上滚动到顶部（`scrollTop === 0`），最早的提问与高管回复仍然被永久截断在视口上缘之上（负 Y 坐标），无法滚回看到。

## 运行面

`packages/company-pack/src/client/ui/styles.ts`、`probes/browser-visual/cdp-probe.mjs`。零改动 `vendor/dsh/`。

## 复现

```sh
npx vitest run tests/client/ui/client-css.spec.ts
```

1. 检查 `packages/company-pack/src/client/ui/styles.ts:1438-1443`：`.wk-hq-cultivation-chat [data-conversation-scroll]` 设置了 `justify-content: flex-end;`；
2. 按 CSS Flexbox 溢出规范，`flex-direction: column; overflow-y: auto; justify-content: flex-end` 会把超出容器高度的起始子元素排布在 `scrollTop < 0` 的不可滚动溢出区。

## 根因与证据

1. 此前 `BUG-545` 为让空白内嵌培养会话的输入框沉底，在 `styles.ts:1441` 给 `[data-conversation-scroll]` 加了 `justify-content: flex-end`；
2. DSH 0.2.2 `vendor/dsh/packages/client/ui-conversation/src/client/skeleton/ConversationRoot.module.css:521` 已改用更安全的 `.composerSeat { margin-top: auto }`，既能让空白内嵌会话输入框沉底，又不会在内容溢出时把顶部消息顶进负向不可滚区。

## 失败类与同类排查

- 失败类：#9 client UI / 滚动容器布局契约（[failure classes](../../../tests/failure-classes.md)）。
- 同类排查：全局检索 `styles.ts` 内 `justify-content: flex-end`，其余仅用于右侧水平对齐，仅 `styles.ts:1441` 用于纵向滚动容器 `[data-conversation-scroll]`；`tests/client/ui/client-css.spec.ts:418-421` 与 `cdp-probe.mjs:806-825,1271` 曾硬编码检查 `justify-content: flex-end`，需同步升级为「空白沉底 + 溢出顶部零截断」双验证。

## 修复方案与范围

- `packages/company-pack/src/client/ui/styles.ts:1438-1443`：移除 `justify-content: flex-end`，改用 `margin-top: auto` 锚定 `.wk-hq-cultivation-chat [data-conversation-scroll] > [data-composer-seat], .wk-hq-cultivation-chat [data-conversation-scroll] > [data-conversation-region='composer']`；
- 同步更新 `tests/client/ui/client-css.spec.ts`（`BUG-545` + `BUG-613` 先红后绿）与 `probes/browser-visual/cdp-probe.mjs:806-825,1271-1272`（同时实测空白沉底 `seatAtBottom === true` 与多条溢出消息首条 `top >= scrollRect.top - 1`）；
- 明确不改：`vendor/dsh/` 零字节改动。

## 已修判定

- `npx vitest run tests/client/ui/client-css.spec.ts` 全绿（禁止 `[data-conversation-scroll]` 上使用 `justify-content: flex-end` 且要求子座 `margin-top: auto`）；
- `ui-scene.entry.mjs --isolated --audit-layout` 下 `cdp-probe` 同时通过空白沉底与多消息顶部可达检查。

## 修复证据

- 改动面：`docs/contracts/client-ui.md`、`packages/company-pack/README.md`、`packages/company-pack/cordis.patch.yml`、`packages/company-pack/src/client/index.ts`、`packages/company-pack/src/client/ui/styles.ts`、`packages/company-pack/src/client/ux/inline-coaching-overlay.tsx`、`probes/browser-visual/cdp-probe.mjs`、`tests/client/company-client-lifecycle-and-surface.spec.ts`、`tests/client/ui/client-css.spec.ts`、`tests/client/ux/inline-coaching-overlay.spec.ts`、`tests/client/wiring/sidebar-tree-keyboard.spec.ts`、`tests/ui/ui-surface.spec.ts`
- 红：新增与收严 `ui-brand-official`、`cordis.patch.yml`、`styles.ts`、`<title>`、`isVisibleTreeRow`、`inline-coaching-overlay` 等回归守卫前，实跑 `tests/ui/ui-surface.spec.ts`、`tests/client/ui/client-css.spec.ts`、`tests/client/company-client-lifecycle-and-surface.spec.ts`、`tests/client/wiring/sidebar-tree-keyboard.spec.ts`、`tests/client/ux/inline-coaching-overlay.spec.ts`、`tests/client/wiring/title-state.spec.ts` 失败（含 Chromium 探索 `PixelWhale`/滚动锁死/标题覆写/悬停动作错显/窄屏截断实测），实跑 6 档失败（`npx vitest run tests/ui/ui-surface.spec.ts tests/client/ui/client-css.spec.ts tests/client/company-client-lifecycle-and-surface.spec.ts tests/client/wiring/sidebar-tree-keyboard.spec.ts tests/client/ux/inline-coaching-overlay.spec.ts tests/client/wiring/title-state.spec.ts`）
- 绿：补齐插件禁用、`priority: -1`、内滚、`MutationObserver`、`margin-top: auto`、模态输入态及容器查询并再生 `package-catalog` 与压缩 `client-ui.md` 后，上述 6 档 122 用例与 `pnpm typecheck && pnpm lint && pnpm dup` 及 `client-load`/`ui-scene` 全绿（`npx vitest run tests/ui/ui-surface.spec.ts tests/client/ui/client-css.spec.ts tests/client/company-client-lifecycle-and-surface.spec.ts tests/client/wiring/sidebar-tree-keyboard.spec.ts tests/client/ux/inline-coaching-overlay.spec.ts tests/client/wiring/title-state.spec.ts` 与 `pnpm typecheck` / `pnpm lint` / `pnpm dup`）
- 提交：commit 35239a81
