---
status: 已修
severity: P1
opened: 2026-12-07
---

# BUG-612：DSH 0.2.2 `ui-layout` `DocumentTitle` 异步覆写 `【角色】标题` 并泄漏 `Local Build` 与清理残留

> 严重级别：P1（重要）｜发现：2026-12-07｜状态：已修｜审查：agent（盲审 0 代码阻断，doc-budget/catalog 已收口）
>
> **留痕**：commit `35239a81`（DSH 0.2.2 升级后 UI/UX 探索三轮缺陷批）

## 症状

1. 切换不同标题的公司会话、进入再返回「梦之队总部 HQ」、或切换界面语言时，浏览器标签页标题先由 `registerTitle` 同步写入 `【CEO】<会话标题>`，随后 React 提交阶段 `ui-layout` 的 `<DocumentTitle>` `useEffect` 立即将其覆写为 `<会话标题> — Local Build`（正式包为 `DeepSeek Harness`），抹掉 `【角色】` 前缀并泄漏上游产品标题；
2. 停留在有标题的公司会话点击 HQ 时，`DocumentTitle` 把 `document.title` 覆写为 `Local Build` 且返回对话时恢复为 `<标题> — Local Build`；
3. `registerTitle` 卸载清理（`packages/company-pack/src/client/index.ts:713-720`）未清除 `document.documentElement.dataset.wkRole`。

## 运行面

`packages/company-pack/src/client/index.ts`（`registerTitle`）、`packages/company-pack/src/client/wiring/title-state.ts`。零改动 `vendor/dsh/`。

## 复现

```sh
npx vitest run tests/client/wiring/title-state.spec.ts
```

1. 核对 `vendor/dsh/packages/client/ui-layout/src/client/DocumentTitle.tsx:17-28`：在 React `useEffect([productTitle, title])` 中无条件执行 `document.title = ...`；
2. 核对 `packages/company-pack/src/client/index.ts:711-720`：`registerTitle` 仅在 `list.subscribe` 与 `locale/change` 时同步赋值，React `useEffect` 随后运行即覆写标题，且 cleanup 未删除 `root.dataset.wkRole`；
3. 真 Chromium 实测（`explore2.mjs`）：停留在有标题 CEO 会话时 `titleBeforeHq: "【CEO】异步委派与工具卡验证"` → 打开 HQ 后变为 `titleDuringHq: "DSH 梦之队"` → 点「返回对话」后变成 `titleAfterHq: "异步委派与工具卡验证 — DSH 梦之队"`，`【CEO】` 前缀彻底被抹掉。

## 根因与证据

1. DSH 0.2.2 `AppFrame.tsx:261,307-311` 挂载的 `DocumentTitle` 组件监听 `useSessions` 与 `usePanelInfo`，在 React commit 后的 `useEffect` 阶段重写 `document.title`；
2. `registerTitle` 仅在同步 store 订阅中改写 `document.title`，未在 `<title>` 节点上挂守护观察者以在 `DocumentTitle` 覆写后立即保住公司标题，也未监听 `layout.panelInfo` 与清理 `dataset.wkRole`。

## 失败类与同类排查

- 失败类：#2 服务/生命周期与 DOM 接管同步（[failure classes](../../../tests/failure-classes.md)）。
- 同类排查：`packages/company-pack/src/client/index.ts` 中仅有 `registerTitle` 一处操作 `document.title` 与 `root.dataset.wkRole`；`styles.ts` 会话隔离已通过 `BUG-587` 切到 `[data-conversation-content][data-company-role]`。

## 修复方案与范围

- 在 `packages/company-pack/src/client/index.ts`（及必要辅助逻辑进 `title-state.ts`）中：
  1. 维护当前应生效的公司标题 `desiredTitle`（离开公司会话或卸载时为 `undefined`，不阻止上游）；
  2. 通过 `MutationObserver` 监听 `<title>` / `document.head` 变动（带重入保护），一旦上游 `<DocumentTitle>` 在公司态覆写 `document.title` 为非 `desiredTitle`，立即回写 `desiredTitle`；
  3. 当可注入 `layout` 服务时订阅 `panelInfo` 更新标题，且在 cleanup 中先断开 observer、恢复 `baseTitle` 并清除 `delete document.documentElement.dataset.wkRole`；
- 在 `tests/client/wiring/title-state.spec.ts` 新增 `BUG-612` 用例（先红后绿），守住 `DocumentTitle` 异步覆写自愈与卸载零残留；
- 明确不改：`vendor/dsh/` 零字节改动。

## 已修判定

- `npx vitest run tests/client/wiring/title-state.spec.ts` 全绿（含异步 `<title>` 覆写恢复 `【CEO】标题` 与卸载清 `dataset.wkRole` + 既有 `BUG-518` 非公司会话还原）；
- 真 Chromium 实测在有标题公司会话切换、进出 HQ 后 `document.title` 始终保持 `【角色】...` 前缀，不掉回 `Local Build`。

## 修复证据

- 改动面：`docs/contracts/client-ui.md`、`packages/company-pack/README.md`、`packages/company-pack/cordis.patch.yml`、`packages/company-pack/src/client/index.ts`、`packages/company-pack/src/client/ui/styles.ts`、`packages/company-pack/src/client/ux/inline-coaching-overlay.tsx`、`probes/browser-visual/cdp-probe.mjs`、`tests/client/company-client-lifecycle-and-surface.spec.ts`、`tests/client/ui/client-css.spec.ts`、`tests/client/ux/inline-coaching-overlay.spec.ts`、`tests/client/wiring/sidebar-tree-keyboard.spec.ts`、`tests/ui/ui-surface.spec.ts`
- 红：新增与收严 `ui-brand-official`、`cordis.patch.yml`、`styles.ts`、`<title>`、`isVisibleTreeRow`、`inline-coaching-overlay` 等回归守卫前，实跑 `tests/ui/ui-surface.spec.ts`、`tests/client/ui/client-css.spec.ts`、`tests/client/company-client-lifecycle-and-surface.spec.ts`、`tests/client/wiring/sidebar-tree-keyboard.spec.ts`、`tests/client/ux/inline-coaching-overlay.spec.ts`、`tests/client/wiring/title-state.spec.ts` 失败（含 Chromium 探索 `PixelWhale`/滚动锁死/标题覆写/悬停动作错显/窄屏截断实测），实跑 6 档失败（`npx vitest run tests/ui/ui-surface.spec.ts tests/client/ui/client-css.spec.ts tests/client/company-client-lifecycle-and-surface.spec.ts tests/client/wiring/sidebar-tree-keyboard.spec.ts tests/client/ux/inline-coaching-overlay.spec.ts tests/client/wiring/title-state.spec.ts`）
- 绿：补齐插件禁用、`priority: -1`、内滚、`MutationObserver`、`margin-top: auto`、模态输入态及容器查询并再生 `package-catalog` 与压缩 `client-ui.md` 后，上述 6 档 122 用例与 `pnpm typecheck && pnpm lint && pnpm dup` 及 `client-load`/`ui-scene` 全绿（`npx vitest run tests/ui/ui-surface.spec.ts tests/client/ui/client-css.spec.ts tests/client/company-client-lifecycle-and-surface.spec.ts tests/client/wiring/sidebar-tree-keyboard.spec.ts tests/client/ux/inline-coaching-overlay.spec.ts tests/client/wiring/title-state.spec.ts` 与 `pnpm typecheck` / `pnpm lint` / `pnpm dup`）
- 提交：commit 35239a81
