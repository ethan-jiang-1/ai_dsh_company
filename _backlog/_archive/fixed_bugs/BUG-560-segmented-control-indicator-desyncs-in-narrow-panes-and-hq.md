---
status: 已修
severity: P1
opened: 2026-12-05
---

# BUG-560：窄右栏、浮窗及 `390px` HQ 下 `SegmentedControl` 选中滑块错位高亮错误页签

> 严重级别：P1（重要）｜发现：2026-12-05｜状态：已修
>
> **留痕**：commit 42b4f8f1
> 审查：agent — 独立只读盲审两轮（policy §P5 四问；阻断全部清零，见 `_backlog/bugs/README.md` 批次核验）

## 症状
在窄右栏（`300px`）、浮窗/分屏窄窗格（`220px–288px`）或 `390px` 移动端 HQ（尤其英文模式分段标签较长时），当标签总宽超出容器宽度后，`SegmentedControl` 的白色高亮滑块（`.indicator`）**与真实选中的页签错位**，高亮到错误选项甚至滑出可视区：
- 英文 `300px` 右栏选中 `Dependencies` 时，高亮滑块停在 `Board` 上；
- 英文 `390px` HQ 选中 `Cultivation Workshop` 时，高亮滑块停在 `Strategy` 上；
- 中文 `220px` 浮窗选中 `依赖图` 时，高亮滑块停在 `在场` 上。

影响面：`client`（`OpsHubTab` / `ArchiveHubTab` `.wk-hub-bar [role="tablist"]` 与 `CompanyHqPage` `.wk-hq-header-actions [role="tablist"]`）。

## 运行面
`client`（`packages/company-pack/src/client/ui/styles.ts`、`company-hub-tabs.tsx`、`company-hq.tsx` 与上游 `SegmentedControl` 契约）。

## 复现
在已启动的隔离观察窗（`source tools/dev/env.sh && pnpm window` 交付的 `<READY_URL>`）执行：

```sh
node --input-type=module -e "
import { loadChromium, launchChromium } from './tools/drivers/playwright.mjs';
const c = await loadChromium('.');
const b = await launchChromium(c);
const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
await p.goto('<READY_URL>', { waitUntil: 'networkidle' });
await p.click('[data-sidebar-right-expand]');
await p.getByRole('button', { name: /作战室|Operations/ }).first().click();
const chip = p.locator('[data-dockkit-tab]').filter({ hasText: /作战室|Operations/ }).first();
const cb = await chip.boundingBox();
await p.mouse.move(cb.x + cb.width / 2, cb.y + cb.height / 2);
await p.mouse.down();
await p.mouse.move(350, 200, { steps: 10 });
await p.mouse.up();
const fp = p.locator('[data-dockkit-float]').first();
const fb = await fp.boundingBox();
const rb = await p.locator('[data-dockkit-float-resize]').first().boundingBox();
await p.mouse.move(rb.x + rb.width / 2, rb.y + rb.height / 2);
await p.mouse.down();
await p.mouse.move(fb.x + 220, fb.y + 260, { steps: 10 });
await p.mouse.up();
await fp.locator('[role=\"tab\"]').nth(3).click();
const res = await p.evaluate(() => {
  const tl = document.querySelector('[data-dockkit-float] [role=\"tablist\"]');
  const active = tl.querySelector('[aria-selected=\"true\"]').getBoundingClientRect();
  const ind = tl.querySelector('span[aria-hidden=\"true\"]').getBoundingClientRect();
  return { tabText: tl.querySelector('[aria-selected=\"true\"]').textContent, activeLeft: Math.round(active.left), activeWidth: Math.round(active.width), indLeft: Math.round(ind.left), indWidth: Math.round(ind.width) };
});
console.log(res);
await b.close();
if (Math.abs(res.activeLeft - res.indLeft) > 8) process.exit(1);
"
```

关键输出（exit 1）：
```text
{
  tabText: '依赖图',
  activeLeft: 439,
  activeWidth: 71,
  indLeft: 259,
  indWidth: 49
}
```

## 根因与证据
1. 上游 `SegmentedControl.module.css:11-35` 将 `.control`（`[role="tablist"]`）定义为 `display: inline-grid; grid-auto-flow: column; grid-auto-columns: 1fr;`，`.indicator` 使用 `width: calc((100% - 8px - 2px * (var(--dsh-segment-count) - 1)) / var(--dsh-segment-count)); transform: translateX(...)`——它前提是 `[role="tablist"]` 自身保持等宽未收缩且不是横向滚动视口。
2. `packages/company-pack/src/client/ui/styles.ts:1139-1144` 直接把 `max-width: 100%; overflow-x: auto; scrollbar-width: none;` 贴在 `[role="tablist"]` 上；容器收窄后各 `1fr` 列按各词 `min-content` 不均等挤压，且 `.indicator` 的 `100%` 参照 `clientWidth` 而非内容 `scrollWidth`，导致滑块与真实选中 tab 完全错位。同时 `styles.ts:1487-1491` 仅用 `@media (max-width: 820px)` 缩内边距，桌面宽屏下的窄右栏/浮窗根本不触发。

## 失败类与同类排查
- 失败类：#9 Client UI / 真浏览器布局与级联（D6 维度）。
- 同类排查：`.wk-hub-bar [role="tablist"]`（`OpsHubTab` / `ArchiveHubTab`）与 `.wk-hq-header-actions [role="tablist"]`（`CompanyHqPage`）均命中同一规则。

## 修复方案与范围
- 不再对 `[role="tablist"]` 自身加 `max-width: 100%; overflow-x: auto;`；改为在 `<SegmentedControl>` 外包一层可横向滚动的 `<div className="wk-tablist-scroll">`（`max-width: 100%; overflow-x: auto;`），让 `[role="tablist"]` 维持固有等宽 `inline-grid`，使 `.indicator` 始终精准对齐选中项。
- 窄容器紧凑内边距改由容器查询或 `.wk-hub-bar` 作用域控制，不依赖视口媒体查询。
- 不改 `vendor/dsh/`。

## 已修判定
在 `300px` 窄右栏、`220px` 浮窗及 `390px` 移动端 HQ 的中英文界面下切换 `SegmentedControl` 任意分段，高亮滑块 `left`/`width` 始终精确覆盖当前 `aria-selected="true"` 按钮。

## 修复证据

- 改动面：`packages/company-pack/src/client/ui/styles.ts`、`packages/company-pack/src/client/tabs/company-hub-tabs.tsx`、`packages/company-pack/src/client/ux/company-hq.tsx`
- 红：`pnpm test tests/client/ui/client-css.spec.ts`（回退到修复前源码后实跑：本批失败）
- 绿：`pnpm test tests/client/ui/client-css.spec.ts`（修复后同命令实跑通过）
- 提交：commit 42b4f8f1
