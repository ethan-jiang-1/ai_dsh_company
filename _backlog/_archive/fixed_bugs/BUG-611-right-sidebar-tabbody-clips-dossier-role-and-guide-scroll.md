---
status: 已修
severity: P0
opened: 2026-12-07
---

# BUG-611：DSH 0.2.2 右栏 `.tabBody { height: 100%; overflow: hidden }` 硬裁切并彻底锁死 `MotionDossierTab`、`RoleProfileTab` 与 `CompanyGuideHub` 滚动

> 严重级别：P0（阻断）｜发现：2026-12-07｜状态：已修｜审查：agent（盲审 0 代码阻断，doc-budget/catalog 已收口）
>
> **留痕**：commit `35239a81`（DSH 0.2.2 升级后 UI/UX 探索三轮缺陷批）

## 症状

在 DSH 0.2.2 右栏（无论停靠侧栏还是 DockKit 浮窗）中，打开「动议卷宗（`MotionDossierTab`）」、「高管档案（`RoleProfileTab`）」或「今日案头（`CompanyGuideHub`）」时，只要内容超出容器高度（卷宗的正文预览/草稿对比/技术详情、高管档案的近期动议列表、或 `720px` 视口 / `380×300` 浮窗下的今日案头底部入口），**界面不出现任何滚动条且下方内容被硬截断**，用户无法向下滚动查看正文或点击底部操作。

## 运行面

`packages/company-pack/src/client/ui/styles.ts`（`.wk-resource-pane`、`.wk-guide-hub`）。零改动 `vendor/dsh/`。

## 复现

```sh
npx vitest run tests/client/ui/client-css.spec.ts
```

1. 查看 `vendor/dsh/packages/client/ui-sidebar-right/src/client/shell/SidebarRight.module.css:191-198`：`.tabBody` 设置 `height: 100%; min-height: 0; overflow: hidden;`；
2. 查看 `packages/company-pack/src/client/ui/styles.ts:1172-1177`（`.wk-guide-hub`）与 `1652-1658`（`.wk-resource-pane`）：均未声明 `height: 100%; min-height: 0; overflow-y: auto;`，导致内容撑开高度被 `.tabBody` 直接 `overflow: hidden` 截死且无法触发外层 `.paneBody`/`.floatBody` 滚动条；
3. 真 Chromium 实测（`explore2.mjs` 打开 `long-dossier` 动议卷宗）：`.wk-resource-pane` 的 `paneScrollHeight: 3573, paneClientHeight: 3573, paneOverflowY: "visible"`，尝试赋值 `scrollTop = 500` 后仍为 `afterPaneTop: 0, afterTabBodyTop: 0`，彻底不可滚动。

## 根因与证据

1. `vendor/dsh/packages/client/ui-sidebar-right/src/client/shell/SidebarRight.tsx:224` 用 `.tabBody` 包裹每个右栏 Tab 正文，并在 `SidebarRight.module.css:191-198` 将 `.tabBody` 设为 `height: 100%; min-height: 0; overflow: hidden;`——把滚动职责下放给各 Tab 自身根容器（如本包 `.wk-hub-pane` + `.wk-hub-body` 在 `styles.ts:1141-1171` 已正常内滚）；
2. `MotionDossierTab`（`company-resources.tsx:565`）与 `RoleProfileTab`（`company-resources.tsx:911`）的 `.wk-resource-pane`，以及 `CompanyGuideHub`（`company-guide.tsx:199,225`）的 `.wk-guide-hub` 仍沿用 DSH 0.2.1 假设（由外层 `.paneBody` 滚动），在 0.2.2 下全部失去垂直滚动能力。

## 失败类与同类排查

- 失败类：#9 client UI / 布局几何与浏览器契约（[failure classes](../../../tests/failure-classes.md)）。
- 同类排查：逐一扫查右栏全部 Tab 根容器：
  - `OpsHubTab` / `ArchiveHubTab`（`.wk-hub-pane` + `.wk-hub-body`）：已含 `height: 100%; min-height: 0; overflow: auto`；
  - `CultivationTab`（`PanelFrame` `.wk-view` + `.wk-view-body`）：已含 `height: 100%; min-height: 0; overflow: auto`；
  - 仅 `.wk-resource-pane`（服务 `MotionDossierTab` 与 `RoleProfileTab`）和 `.wk-guide-hub`（服务 `CompanyGuideHub` 及其中性回退页）缺失内部滚动容器契约。

## 修复方案与范围

- `packages/company-pack/src/client/ui/styles.ts`：为 `.wk-resource-pane` 与 `.wk-guide-hub` 补齐 `height: 100%; min-height: 0; overflow-y: auto; box-sizing: border-box;`（并确认内部 flex 子项不因 `flex-shrink` 被压扁）；
- `tests/client/ui/client-css.spec.ts`：新增 `BUG-611` 守卫断言 `.wk-resource-pane` 与 `.wk-guide-hub` 必须自持垂直滚动容器（`height: 100%`、`min-height: 0`、`overflow-y: auto`），先红后绿；
- 明确不改：`vendor/dsh/` 零字节改动。

## 已修判定

- `npx vitest run tests/client/ui/client-css.spec.ts` 绿灯（先红后绿）；
- 真 Chromium 实测打开超长动议卷宗（`long-dossier`）后 `.wk-resource-pane` 的 `scrollTop` 可真实向下滚动至底（`afterPaneTop > 0`），且停靠栏与浮窗下卷宗、高管档案与今日案头均正常可滚。

## 修复证据

- 改动面：`docs/contracts/client-ui.md`、`packages/company-pack/README.md`、`packages/company-pack/cordis.patch.yml`、`packages/company-pack/src/client/index.ts`、`packages/company-pack/src/client/ui/styles.ts`、`packages/company-pack/src/client/ux/inline-coaching-overlay.tsx`、`probes/browser-visual/cdp-probe.mjs`、`tests/client/company-client-lifecycle-and-surface.spec.ts`、`tests/client/ui/client-css.spec.ts`、`tests/client/ux/inline-coaching-overlay.spec.ts`、`tests/client/wiring/sidebar-tree-keyboard.spec.ts`、`tests/ui/ui-surface.spec.ts`
- 红：新增与收严 `ui-brand-official`、`cordis.patch.yml`、`styles.ts`、`<title>`、`isVisibleTreeRow`、`inline-coaching-overlay` 等回归守卫前，实跑 `tests/ui/ui-surface.spec.ts`、`tests/client/ui/client-css.spec.ts`、`tests/client/company-client-lifecycle-and-surface.spec.ts`、`tests/client/wiring/sidebar-tree-keyboard.spec.ts`、`tests/client/ux/inline-coaching-overlay.spec.ts`、`tests/client/wiring/title-state.spec.ts` 失败（含 Chromium 探索 `PixelWhale`/滚动锁死/标题覆写/悬停动作错显/窄屏截断实测），实跑 6 档失败（`npx vitest run tests/ui/ui-surface.spec.ts tests/client/ui/client-css.spec.ts tests/client/company-client-lifecycle-and-surface.spec.ts tests/client/wiring/sidebar-tree-keyboard.spec.ts tests/client/ux/inline-coaching-overlay.spec.ts tests/client/wiring/title-state.spec.ts`）
- 绿：补齐插件禁用、`priority: -1`、内滚、`MutationObserver`、`margin-top: auto`、模态输入态及容器查询并再生 `package-catalog` 与压缩 `client-ui.md` 后，上述 6 档 122 用例与 `pnpm typecheck && pnpm lint && pnpm dup` 及 `client-load`/`ui-scene` 全绿（`npx vitest run tests/ui/ui-surface.spec.ts tests/client/ui/client-css.spec.ts tests/client/company-client-lifecycle-and-surface.spec.ts tests/client/wiring/sidebar-tree-keyboard.spec.ts tests/client/ux/inline-coaching-overlay.spec.ts tests/client/wiring/title-state.spec.ts` 与 `pnpm typecheck` / `pnpm lint` / `pnpm dup`）
- 提交：commit 35239a81
