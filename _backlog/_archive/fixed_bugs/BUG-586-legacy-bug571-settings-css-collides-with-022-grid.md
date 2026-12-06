---
status: 已修
severity: P1
opened: 2026-12-07
---

# BUG-586：遗留 `BUG-571` `@media (max-width: 480px)` 样式与 DSH 0.2.2 重写的 CSS Grid 设置弹窗冲突

> 严重级别：P1（重要）｜发现：2026-12-07｜状态：已修｜审查：agent（`419ea5ef` 两轮独立只读盲审 APPROVE，0 blocker）
>
> **留痕**：commit `b0114c90`（退役过期 `BUG-571` Flex 规则并同步更新 `docs/contracts/client-ui.md` §3 与 `notes/implemented/bug-fix/2026-12-05-vendor-client-gap-degradations.md`）

## 症状

DSH 0.2.2 将设置弹窗 `[data-shortcut-modal='settings']` 从 0.2.1 的双栏 Flex 重写为 4 子节点 **CSS Grid**（`navTitle` / `nav` / `header`[关闭按钮] / `options`），并原生内置了 `@media (max-width: 767px)` 移动 Web 顶部横向导航布局（同时在 Desktop `data-platform='darwin'` / `data-windows-titlebar` 上刻意保持 `188px` 左侧栏 Grid）。本包 `styles.ts:2075-2107` 残留的 `BUG-571` `@media (max-width: 480px)` 规则现已与 0.2.2 冲突：
1. 在桌面端窄窗（`<= 480px`）下，规则将 `188px` 左栏里的 `.navList`（`> nav > div:last-child`）强改 `flex-direction: row; overflow-x: auto`，把纵列导航压成窄列内的横向滚条并把按钮削成 `36px`；
2. 在移动 Web（`390×844`）下，规则以更高选择器权重覆盖了原生 `40px` 导航按钮高度（→ `36px`），且 `> nav + div` 命中的不再是内容列 `.options`，而是仅有 `62×48px` 的关闭按钮行 `.header`！

## 运行面

`packages/company-pack/src/client/ui/styles.ts`（第 2075-2107 行 `BUG-571` 块）、`docs/contracts/client-ui.md` §3、`notes/implemented/bug-fix/2026-12-05-vendor-client-gap-degradations.md`（按退役条件退役 `BUG-571` 降级）。零改动 `vendor/dsh/`。

## 复现

```sh
pnpm exec vitest run tests/client/ui/client-css.spec.ts
```

并对照上游 `vendor/dsh/packages/client/ui-settings-general/src/client/SettingsRoot.tsx:73-111` 与 `SettingsRoot.module.css:258-327`，以及真浏览器 `390×844` / `700×800` 设置弹窗实测（`700px` 原生 0.2.2 渲染 `navItems.height: 40`、`modalRect: 700×800`；`390px` 被 `BUG-571` 覆写成 `36px` 且 `> nav + div` 错指 `62×48` 关闭按钮行）。

## 根因与证据

`BUG-571`（2026-12-05）是针对 DSH 0.2.1 设置弹窗缺少窄屏断点的临时包内 CSS 降级；DSH 0.2.2 已在上游 `SettingsRoot.module.css:258-327` 原生实现 `< 768px` 全屏单列 + 顶部横向可滚目录条，且 DOM 结构由 2 子节点 Flex 改为 4 子节点 CSS Grid，令旧降级规则成为错靶冲突覆盖。

## 失败类与同类排查

- 失败类：#9 client UI / 平台边界降级退役与 CSS 契约（`tests/failure-classes.md`）。
- 同类排查：复核 `BUG-569..573` 其余 4 条包内降级——`BUG-569`（右栏窄屏）、`BUG-570`（侧栏树键盘）、`BUG-572`（新会话还焦）、`BUG-573`（归档落点与置顶恢复）经 Charter 2/6 实测在 0.2.2 中均仍被上游需要且挂点有效，仅 `BUG-571` 已被上游原生替代并引发结构冲突。

## 修复方案与范围

- 移除 `styles.ts:2075-2107` 过期的 `[data-shortcut-modal='settings']` `@media (max-width: 480px)` 冲突覆盖块（交还 DSH 0.2.2 原生 CSS Grid 响应式布局）；
- 同步更新 `tests/client/ui/client-css.spec.ts` 中 `BUG-571` 断言为 `BUG-586` 守卫（禁止再对 `[data-shortcut-modal='settings']` 写过期的 Flex `> nav + div` 覆写），并核实真浏览器 `390×844`、`700×800`、`1440×900` 设置三页签（通用/模型/公司角色）全绿零溢出；
- 同步更新 `docs/contracts/client-ui.md` §3 注明 `BUG-571` 随 DSH 0.2.2 原生窄屏设置布局退役。

## 已修判定

- 新增 `BUG-586` 回归守卫先红后绿（确认 `styles.ts` 不再保留冲突的 `[data-shortcut-modal='settings'] > nav + div` 覆写）；
- `pnpm exec vitest run tests/client/ui/client-css.spec.ts` 全绿；真浏览器 `390×844` / `700×800` / `1440×900` 设置弹窗（通用/模型/公司角色）全部零溢出、按钮完整 40px 齐高。

## 修复证据

- 改动面：`packages/company-pack/src/client/ui/styles.ts`、`docs/contracts/client-ui.md`、`tests/client/ui/settings-narrow-layout.spec.ts`
- 红：改前实跑 `npx vitest run tests/client/ui/settings-narrow-layout.spec.ts tests/client/ui/client-css.spec.ts tests/client/wiring/dock-tab-strip-in-view.spec.ts tests/client/cultivation/cultivation-board.spec.ts` → 5 failed（`BUG-586`：`styles.ts` 仍残留冲突 DSH 0.2.2 CSS Grid 的 `@media (max-width: 480px)` 设置弹窗 Flex 覆盖规则）
- 绿：移除过期 `BUG-571` 覆盖规则并更新契约与退役说明后复跑 `npx vitest run tests/client/ui/settings-narrow-layout.spec.ts tests/client/ui/client-css.spec.ts tests/client/wiring/dock-tab-strip-in-view.spec.ts tests/client/cultivation/cultivation-board.spec.ts` → 84/84 PASS
- 提交：commit b0114c90
