---
status: 已修
severity: P0
opened: 2026-12-07
---

# BUG-610：未禁用 DSH 0.2.2 `ui-brand-official`，正式发布态 `sidebar.brand.mark`/`name` 同优先级碰撞致侧栏崩溃且全环境泄漏 DeepSeek `PixelWhale`

> 严重级别：P0（阻断）｜发现：2026-12-07｜状态：已修｜审查：agent（盲审 0 代码阻断，doc-budget/catalog 已收口）
>
> **留痕**：commit `35239a81`（DSH 0.2.2 升级后 UI/UX 探索三轮缺陷批）

## 症状

1. **正式发布态侧栏身份整体瘫痪（P0）**：DSH 0.2.2 `web-app`（`vendor/dsh/packages/bundle/web-app/cordis.patch.yml:362-363`）默认挂载 `@deepseek-ai/dsh-client-ui-brand-official`，本包 `packages/company-pack/cordis.patch.yml` 未禁用该包；在正式发布构建（`DSH_CLIENT_BUILD_PROFILE === 'official'`，`vendor/dsh/scripts/client-build-environment.ts:20-23`）下，`ui-brand-official/src/client/index.ts:21-26` 以默认 `priority: 0` 注册单选槽 `sidebar.brand.mark` 与 `sidebar.brand.name`，与本包 `registerSidebarIdentity`（`packages/company-pack/src/client/index.ts:748-756`，同样未设 `priority` 即默认 `0`）发生冲突。`SlotCore.register`（`vendor/dsh/packages/client/ui-slots/src/index.ts:1275-1282`）直接抛错，导致梦之队侧栏徽标、品牌词标、Hero 标志、侧栏 `RoleBadge` 及 `company.md` 品牌加载整块中断或被淘汰，页面出现未捕获错误并退回官方 DeepSeek 标志；
2. **全环境 Hero 品牌彩蛋泄漏（Layer 0 污染）**：即便在本地开发模式（`local`）下，`ui-brand-official/src/client/index.ts:17-20` 仍无条件向 `conversation.hero.frame` 注入 `PixelWhale`（`id: 'pixel-whale'`）。实测 2026-12-07 真 Chromium 探索（`explore.mjs`）命中 `live.pixelWhale: { whaleBefore: 1, whaleAfter: 1 }`，页面 DOM 中存在 `<canvas data-home-whale="">`，点击梦之队 Hero 空白区会触发 DeepSeek 像素鲸鱼动画。

## 运行面

`packages/company-pack/cordis.patch.yml`、`packages/company-pack/src/client/index.ts`（`registerSidebarIdentity`）、`docs/contracts/client-ui.md`、`packages/company-pack/README.md`。零改动 `vendor/dsh/`。

## 复现

```sh
npx vitest run tests/ui/ui-surface.spec.ts tests/client/company-client-lifecycle-and-surface.spec.ts
```

1. 检查 `packages/company-pack/cordis.patch.yml` 与 `tests/client/company-client-lifecycle-and-surface.spec.ts`：`ui-brand-official` 未在禁用列表内；
2. 真浏览器实测（`explore.mjs` 连接 `pnpm window --detach`）：空 Hero 页存在 `document.querySelectorAll('canvas[data-home-whale]').length === 1`；
3. 当同 `priority: 0` 注册 `sidebar.brand.mark` / `sidebar.brand.name` 先于 `companyClient` 挂载时，`registerSidebarIdentity` 抛出 `single slot "sidebar.brand.mark" already has a registration at priority 0`。

## 根因与证据

1. `vendor/dsh/packages/bundle/web-app/cordis.patch.yml:362-363` 新增/启用 `ui-brand-official`；
2. `vendor/dsh/packages/client/ui-brand-official/src/client/index.ts:17-26` 全环境注册 `conversation.hero.frame`（`PixelWhale`），并在 `DSH_CLIENT_BUILD_PROFILE === 'official'` 时以 `priority: 0` 注册 `sidebar.brand.mark` / `sidebar.brand.name`；
3. `packages/company-pack/src/client/index.ts:748-763` 仅传 `{ name: 'sidebar.brand.mark', locale: COMPANY_NS }`，未传 `priority: -1`，且 `cordis.patch.yml` 未禁用 `ui-brand-official`。

## 失败类与同类排查

- 失败类：#2 注册表/槽位生命周期 + #10 组合装配（[failure classes](../../../tests/failure-classes.md)）。
- 同类排查：对照 `packages/company-pack/src/client/index.ts` 其余 `single` / `list` 槽位（`conversation.hero.agentPreset` / `settings.action` / `settings.general.item` / `conversation.composer`）均已显式设置 `priority: -1` 或 `0`；唯 `registerSidebarIdentity` 3 个品牌槽位未传 `priority: -1` 且 `cordis.patch.yml` 漏关 `ui-brand-official`。

## 修复方案与范围

- `packages/company-pack/cordis.patch.yml`：顶层替换禁用 `ui-brand-official`（`name: '@deepseek-ai/dsh-client-ui-brand-official'`，`disabled: true`），彻底消除 `PixelWhale` 与正式包冲突；
- `packages/company-pack/src/client/index.ts`：`registerSidebarIdentity` 中 `sidebar.brand.mark`、`sidebar.brand.name`、`conversation.hero.brand.mark` 显式加 `priority: -1` 纵深防护（即便未来 overlay 复启 `ui-brand-official` 也不再同优先级撞车）；
- 同步更新 `docs/contracts/client-ui.md`、`packages/company-pack/README.md`、`tests/ui/ui-surface.spec.ts` 与 `tests/client/company-client-lifecycle-and-surface.spec.ts`（含两半 HMR 恢复测试）；
- 明确不改：`vendor/dsh/` 零字节改动。

## 已修判定

- `tests/ui/ui-surface.spec.ts` 断言 `cordis.patch.yml` 禁用 `ui-brand-official` 且 `web-app` 确有该行；
- `tests/client/company-client-lifecycle-and-surface.spec.ts` 新增 `BUG-610` 共存与两半 HMR 测试：预置 `priority: 0` 官方品牌槽位与 `companyClient` 共存零抛错、梦之队胜出、`dispose()` 后原生恢复，且组合清单禁用 `ui-brand-official`；
- `npx vitest run tests/ui/ui-surface.spec.ts tests/client/company-client-lifecycle-and-surface.spec.ts` 全绿；真浏览器 `canvas[data-home-whale]` 数量为 `0`。

## 修复证据

- 改动面：`docs/contracts/client-ui.md`、`packages/company-pack/README.md`、`packages/company-pack/cordis.patch.yml`、`packages/company-pack/src/client/index.ts`、`packages/company-pack/src/client/ui/styles.ts`、`packages/company-pack/src/client/ux/inline-coaching-overlay.tsx`、`probes/browser-visual/cdp-probe.mjs`、`tests/client/company-client-lifecycle-and-surface.spec.ts`、`tests/client/ui/client-css.spec.ts`、`tests/client/ux/inline-coaching-overlay.spec.ts`、`tests/client/wiring/sidebar-tree-keyboard.spec.ts`、`tests/ui/ui-surface.spec.ts`
- 红：新增与收严 `ui-brand-official`、`cordis.patch.yml`、`styles.ts`、`<title>`、`isVisibleTreeRow`、`inline-coaching-overlay` 等回归守卫前，实跑 `tests/ui/ui-surface.spec.ts`、`tests/client/ui/client-css.spec.ts`、`tests/client/company-client-lifecycle-and-surface.spec.ts`、`tests/client/wiring/sidebar-tree-keyboard.spec.ts`、`tests/client/ux/inline-coaching-overlay.spec.ts`、`tests/client/wiring/title-state.spec.ts` 失败（含 Chromium 探索 `PixelWhale`/滚动锁死/标题覆写/悬停动作错显/窄屏截断实测），实跑 6 档失败（`npx vitest run tests/ui/ui-surface.spec.ts tests/client/ui/client-css.spec.ts tests/client/company-client-lifecycle-and-surface.spec.ts tests/client/wiring/sidebar-tree-keyboard.spec.ts tests/client/ux/inline-coaching-overlay.spec.ts tests/client/wiring/title-state.spec.ts`）
- 绿：补齐插件禁用、`priority: -1`、内滚、`MutationObserver`、`margin-top: auto`、模态输入态及容器查询并再生 `package-catalog` 与压缩 `client-ui.md` 后，上述 6 档 122 用例与 `pnpm typecheck && pnpm lint && pnpm dup` 及 `client-load`/`ui-scene` 全绿（`npx vitest run tests/ui/ui-surface.spec.ts tests/client/ui/client-css.spec.ts tests/client/company-client-lifecycle-and-surface.spec.ts tests/client/wiring/sidebar-tree-keyboard.spec.ts tests/client/ux/inline-coaching-overlay.spec.ts tests/client/wiring/title-state.spec.ts` 与 `pnpm typecheck` / `pnpm lint` / `pnpm dup`）
- 提交：commit 35239a81
