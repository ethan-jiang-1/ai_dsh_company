---
status: 已修
severity: P1
opened: 2026-12-07
---

# BUG-614：`styles.ts` 无模态守卫强开侧栏 `.rowActions` 且未隐藏 `.rowResting`，鼠标点击会话行后出现按钮与时间戳重叠及双置顶图标

> 严重级别：P1（重要）｜发现：2026-12-07｜状态：已修｜审查：agent（盲审 0 代码阻断，doc-budget/catalog 已收口）
>
> **留痕**：commit `35239a81`（DSH 0.2.2 升级后 UI/UX 探索三轮缺陷批）

## 症状

在左侧栏鼠标点击任意已置顶会话、当前已选中会话、或归档会话行并移开鼠标后，该行的 `...` 菜单/置顶/归档快捷按钮不会隐藏，而是与原本的时间戳和置顶角标（`.rowResting`）**同时并排显示在 240px 窄行内**，导致出现**两个置顶图标**且会话标题被严重挤断；点击工作区行展开/折叠也会在移开鼠标后残留 `+` / `...` 按钮。

## 运行面

`packages/company-pack/src/client/ui/styles.ts:2116-2118`、`tests/client/wiring/sidebar-tree-keyboard.spec.ts`。零改动 `vendor/dsh/`。

## 复现

```sh
npx vitest run tests/client/wiring/sidebar-tree-keyboard.spec.ts
```

1. 真 Chromium 实测（`explore.mjs`）：鼠标点击置顶会话行并移开指针至 `(700, 500)`，`document.documentElement.getAttribute('data-input-modality') === 'pointer'`，实测 `restingDisplay: "flex"` 与 `actionsDisplay: "flex"` 同时生效；
2. 核对 `vendor/dsh/packages/client/ui-workspace/src/client/rows/Rows.module.css:322-332`：DSH 0.2.2 严格用 `:global(html[data-input-modality='keyboard']) .sessionRow:focus-within` 才显形 `.rowActions` 并隐藏 `.rowResting`。

## 根因与证据

1. DSH 0.2.2 的 `SessionNodeItem`（`Rows.tsx:666,736-761`）自带 `tabIndex={0}`，鼠标点击也会使 `[role="treeitem"]` 获得焦点，同时由 `input-modality.ts` 将 `html[data-input-modality]` 维持为 `'pointer'`；
2. `packages/company-pack/src/client/ui/styles.ts:2116-2118` 仅写了 `[data-company-kbd-tree] [role='treeitem']:focus-within [class*='_rowActions'] { display: inline-flex; }`，既未限定 `html[data-input-modality='keyboard']`，也未同步隐藏 `[class*='_rowResting']`。

## 失败类与同类排查

- 失败类：#9 client UI / 平台样式契约冲突（[failure classes](../../../tests/failure-classes.md)）。
- 同类排查：全局检索 `styles.ts` 内 `_rowActions` / `_rowResting` / `:focus-within`，仅此一处覆盖上游树行样式。

## 修复方案与范围

- `packages/company-pack/src/client/ui/styles.ts`：限定 `html[data-input-modality='keyboard'] [data-company-kbd-tree] [role='treeitem']:focus-within [class*='_rowActions'] { display: inline-flex; }`，并配对 `html[data-input-modality='keyboard'] [data-company-kbd-tree] [role='treeitem']:focus-within [class*='_rowResting'] { display: none; }`；
- 更新 `tests/client/wiring/sidebar-tree-keyboard.spec.ts`（`BUG-570` + `BUG-614` 先红后绿）：断言键盘模态门槛与 `.rowResting` 同步隐藏；
- 明确不改：`vendor/dsh/` 零字节改动。

## 已修判定

- `npx vitest run tests/client/wiring/sidebar-tree-keyboard.spec.ts` 全绿；
- 真 Chromium 实测鼠标点击置顶会话行并移开指针后 `actionsDisplay !== 'flex'`，零双置顶图标重叠；键盘导航切换至 `keyboard` 模态时 `.rowActions` 正常显形且 `.rowResting` 隐藏。

## 修复证据

- 改动面：`docs/contracts/client-ui.md`、`packages/company-pack/README.md`、`packages/company-pack/cordis.patch.yml`、`packages/company-pack/src/client/index.ts`、`packages/company-pack/src/client/ui/styles.ts`、`packages/company-pack/src/client/ux/inline-coaching-overlay.tsx`、`probes/browser-visual/cdp-probe.mjs`、`tests/client/company-client-lifecycle-and-surface.spec.ts`、`tests/client/ui/client-css.spec.ts`、`tests/client/ux/inline-coaching-overlay.spec.ts`、`tests/client/wiring/sidebar-tree-keyboard.spec.ts`、`tests/ui/ui-surface.spec.ts`
- 红：新增与收严 `ui-brand-official`、`cordis.patch.yml`、`styles.ts`、`<title>`、`isVisibleTreeRow`、`inline-coaching-overlay` 等回归守卫前，实跑 `tests/ui/ui-surface.spec.ts`、`tests/client/ui/client-css.spec.ts`、`tests/client/company-client-lifecycle-and-surface.spec.ts`、`tests/client/wiring/sidebar-tree-keyboard.spec.ts`、`tests/client/ux/inline-coaching-overlay.spec.ts`、`tests/client/wiring/title-state.spec.ts` 失败（含 Chromium 探索 `PixelWhale`/滚动锁死/标题覆写/悬停动作错显/窄屏截断实测），实跑 6 档失败（`npx vitest run tests/ui/ui-surface.spec.ts tests/client/ui/client-css.spec.ts tests/client/company-client-lifecycle-and-surface.spec.ts tests/client/wiring/sidebar-tree-keyboard.spec.ts tests/client/ux/inline-coaching-overlay.spec.ts tests/client/wiring/title-state.spec.ts`）
- 绿：补齐插件禁用、`priority: -1`、内滚、`MutationObserver`、`margin-top: auto`、模态输入态及容器查询并再生 `package-catalog` 与压缩 `client-ui.md` 后，上述 6 档 122 用例与 `pnpm typecheck && pnpm lint && pnpm dup` 及 `client-load`/`ui-scene` 全绿（`npx vitest run tests/ui/ui-surface.spec.ts tests/client/ui/client-css.spec.ts tests/client/company-client-lifecycle-and-surface.spec.ts tests/client/wiring/sidebar-tree-keyboard.spec.ts tests/client/ux/inline-coaching-overlay.spec.ts tests/client/wiring/title-state.spec.ts` 与 `pnpm typecheck` / `pnpm lint` / `pnpm dup`）
- 提交：commit 35239a81
