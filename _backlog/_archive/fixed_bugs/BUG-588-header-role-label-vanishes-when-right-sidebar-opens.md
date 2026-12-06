---
status: 已修
severity: P1
opened: 2026-12-07
---

# BUG-588：1440px 桌面端打开右栏后，会话顶栏高管角色标识（`CuratedPresetHeaderLabel`）整块消失

> 严重级别：P1（重要）｜发现：2026-12-07｜状态：已修｜审查：agent（`419ea5ef` 两轮独立只读盲审 APPROVE，0 blocker）
>
> **留痕**：commit `b0114c90`（窄顶栏断点只隐文字保留紧凑角色色标与 `aria-label`）

## 症状

在 `1440×900` 标准桌面视口下打开任意公司高管会话：
- 右栏收起时，会话顶栏清晰展示 `[C] CEO · 首席执行官`；
- 一旦打开右栏（「本案现场」或「档案室」），中栏宽度缩至 `512px`，整个 `[C] CEO · 首席执行官` 标识瞬间**整块消失**（连 `12px` 角色字母色标 `[C]` 也不留），董事长在查阅右栏资料时完全看不到当前正在与哪位高管对话。

## 运行面

`packages/company-pack/src/client/ui/styles.ts`（第 2206-2210 行）。零改动 `vendor/dsh/`。

## 复现

```sh
pnpm exec vitest run tests/client/ui/client-css.spec.ts
```

并在真浏览器 `1440×900` 打开会话 `委派 CMO 起草 MRD 并评审` 后点击打开右栏（中栏宽 `512px <= 540px`），观察 `[data-company-preset-header]` 计算样式变为 `display: none`。

## 根因与证据

`packages/company-pack/src/client/ui/styles.ts:2206-2210`：
```css
@container (max-width: 540px) {
  .wk-preset-header-label {
    display: none;
  }
}
```
在 1440px 桌面端打开 260px 左栏 + ~600px 右栏后，中栏宽度约 512px，直接落入 `<= 540px` 阈值，导致整个角色标识（含仅占 18px 宽的色标胶囊）被粗暴 `display: none`。

## 失败类与同类排查

- 失败类：#9 client UI / 多视口与容器响应式几何（`tests/failure-classes.md`）。
- 同类排查：检查 `CuratedPresetHeaderLabel.tsx`，DOM 已包含独立的 `.wk-role-badge`（12px 紧凑字母色标）与 `.wk-preset-header-text`（完整角色名）以及 `title` 悬停全称。

## 修复方案与范围

- 将 `@container (max-width: 540px)` 改为优雅降级为**紧凑徽标态**：隐藏 `.wk-preset-header-text`（`display: none`）并收紧 `.wk-preset-header-label` 内边距（`padding: 0 3px`），让 `12px` 高辨识度角色色标 `[C]/[E]/[M]/[S]/[O]/[F]`（带完整 `title` tooltip）在中栏 300–540px 区间持续可见不丢身份；
- 仅当非公司预设（无 `.wk-role-badge`）或极端窄屏（`<= 260px`）时再隐藏文本，绝不在常规 1440px 分栏态丢掉当前高管身份。
- 补充 `BUG-588` 单测（先红后绿）。

## 已修判定

- 新增 `BUG-588` 回归守卫验证 `styles.ts` 在 `@container (max-width: 540px)` 下不再对 `.wk-preset-header-label` 设置 `display: none`，而是收敛 `.wk-preset-header-text` 保留紧凑色标；先红后绿；
- `pnpm exec vitest run tests/client/ui/client-css.spec.ts` 全绿；真浏览器 `1440×900` 打开右栏后，顶栏 `[C]` 色标清晰可见且零溢出。

## 修复证据

- 改动面：`packages/company-pack/src/client/ui/styles.ts`、`packages/company-pack/src/client/preset-picker/CuratedPresetHeaderLabel.tsx`、`tests/client/ui/client-css.spec.ts`
- 红：改前实跑 `npx vitest run tests/client/ui/settings-narrow-layout.spec.ts tests/client/ui/client-css.spec.ts tests/client/wiring/dock-tab-strip-in-view.spec.ts tests/client/cultivation/cultivation-board.spec.ts` → 5 failed（`BUG-588`：`@container (max-width: 540px)` 把整块 `.wk-preset-header-label` 隐藏导致开右栏后角色标彻底消失）
- 绿：改仅隐藏 `.wk-preset-header-text` 并补 `aria-label` 后复跑 `npx vitest run tests/client/ui/settings-narrow-layout.spec.ts tests/client/ui/client-css.spec.ts tests/client/wiring/dock-tab-strip-in-view.spec.ts tests/client/cultivation/cultivation-board.spec.ts` → 84/84 PASS；真浏览器 1440px 开右栏实测保留 `20×22` `[C]` 紧凑标
- 提交：commit b0114c90
