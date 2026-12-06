---
status: 已修
severity: P1
opened: 2026-12-07
---

# BUG-589：窄分栏右栏下 `dock-tab-strip-in-view`（`BUG-569`）把宽于滚动条的活动页签向左裁切到视口之外

> 严重级别：P1（重要）｜发现：2026-12-07｜状态：已修｜审查：agent（`419ea5ef` 两轮独立只读盲审 APPROVE，0 blocker）
>
> **留痕**：commit `b0114c90`（修正 `activeChipScroll` 宽页签左对齐与对称渐隐带钳位）

## 症状

在 `1024×800` 视口或右栏双分栏（`作战室` + `CMO 子会话`）场景下，单个右栏页签条宽缩至 `87px`（小于活动页签 `档案室` 的 `100px` 宽度）：
- `dock-tab-strip-in-view.ts` 的 `activeChipScroll` 计算出 `scrollLeft = 37`，反而将活动页签 `档案室` 的左缘推出可视区左侧 `37px`（`chip.left: 654 < strip.left: 691`），标题被截成残缺的 `案室 ×` 且图标不可见。

## 运行面

`packages/company-pack/src/client/wiring/dock-tab-strip-in-view.ts`（`activeChipScroll`）。零改动 `vendor/dsh/`。

## 复现

```sh
pnpm exec vitest run tests/client/wiring/dock-tab-strip-in-view.spec.ts
```

实测：给定 `strip = { scrollLeft: 0, stripLeft: 691, stripRight: 778 }`（宽 `87px`）、`chip = { left: 691, right: 791 }`（宽 `100px`），当前 `activeChipScroll` 返回 `37`，导致滚动后 `chip.left` 变为 `654`（向左裁出 `37px`）。

## 根因与证据

`packages/company-pack/src/client/wiring/dock-tab-strip-in-view.ts:38-42`：
```ts
export function activeChipScroll(strip: StripGeometry, chip: ChipGeometry, fade: number = TAB_STRIP_FADE): number | undefined {
  if (chip.left < strip.stripLeft) return strip.scrollLeft + (chip.left - strip.stripLeft) - fade
  if (chip.right > strip.stripRight) return strip.scrollLeft + (chip.right - strip.stripRight) + fade
  return undefined
}
```
当 `chipWidth >= stripWidth` 时，`chip.right > strip.stripRight` 分支强行把右缘对齐到 `stripRight + fade`，结果把 `chip.left` 推到 `stripLeft` 左侧之外；下一次 resize 又命中 `chip.left < strip.stripLeft` 来回震荡，且始终裁掉页签图标与标题头部。

## 失败类与同类排查

- 失败类：#9 client UI / 右栏窄分栏页签条几何响应（`tests/failure-classes.md`）。
- 同类排查：核查 `dock-tab-strip-in-view.ts` 中全部几何计算，仅 `activeChipScroll` 缺少 `chipWidth >= stripWidth` 的左缘钳位。

## 修复方案与范围

- 在 `activeChipScroll` 中计算 `stripWidth = strip.stripRight - strip.stripLeft` 与 `chipWidth = chip.right - chip.left`：
  - 当 `chipWidth >= stripWidth` 时，将页签左缘对齐到 `stripLeft`（`target = Math.max(0, strip.scrollLeft + (chip.left - strip.stripLeft))`），若已对齐（偏差 `<= 1px`）则返回 `undefined` 不做无谓写入，彻底避免左裁与震荡；
  - 当 `chipWidth < stripWidth` 且右越界时，对目标 `scrollLeft` 施加不越过 `chip.left` 的上限钳位，确保渐隐带补偿 `fade` 不会反把同一 chip 的左缘推出可视区。
- 补充 `BUG-589` 单测（先红后绿）。

## 已修判定

- 新增 `BUG-589` 回归用例覆盖 `chipWidth > stripWidth`（`87px` 条内 `100px` 活动 chip）与 `chipWidth + fade > stripWidth` 场景，验证绝不把 `chip.left` 推出左缘且无震荡；先红后绿；
- `pnpm exec vitest run tests/client/wiring/dock-tab-strip-in-view.spec.ts` 全绿；真浏览器 `1024×800` 双分栏实测 `activeClippedLeft: false`。

## 修复证据

- 改动面：`packages/company-pack/src/client/wiring/dock-tab-strip-in-view.ts`、`tests/client/wiring/dock-tab-strip-in-view.spec.ts`
- 红：改前实跑 `npx vitest run tests/client/ui/settings-narrow-layout.spec.ts tests/client/ui/client-css.spec.ts tests/client/wiring/dock-tab-strip-in-view.spec.ts tests/client/cultivation/cultivation-board.spec.ts` → 5 failed（`BUG-589`：`chipWidth >= stripWidth` 时 `activeChipScroll` 返回 `37` 把宽活动页签向左推出视口，预期 `undefined`）
- 绿：优先保证左缘对齐并按 `maxFade` 钳位渐隐带后复跑 `npx vitest run tests/client/ui/settings-narrow-layout.spec.ts tests/client/ui/client-css.spec.ts tests/client/wiring/dock-tab-strip-in-view.spec.ts tests/client/cultivation/cultivation-board.spec.ts` → 84/84 PASS；真浏览器 1024px 实测 `clippedLeft: false`
- 提交：commit b0114c90
