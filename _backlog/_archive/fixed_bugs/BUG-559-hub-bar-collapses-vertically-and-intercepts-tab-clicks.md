---
status: 已修
severity: P0
opened: 2026-12-05
---

# BUG-559：`.wk-hub-bar` 在面板内容较多时被纵向压扁至 `14–18px`，与 `.wk-hub-body` 重叠并拦截「台账」等二级页签点击

> 严重级别：P0（阻断）｜发现：2026-12-05｜状态：已修
>
> **留痕**：commit 42b4f8f1
> 审查：agent — 独立只读盲审两轮（policy §P5 四问；阻断全部清零，见 `_backlog/bugs/README.md` 批次核验）

## 症状
在真实工作区（`company-workspace` 含 62 条成品 / 55 场动议）打开右栏「档案室」（`ArchiveHubTab`）或内容较高的「作战室」（`OpsHubTab`）时，顶部 `.wk-hub-bar` 在弹性布局中被纵向压缩到 `13.9px`–`18.25px`（桌面右栏 `16.6px`、首屏 `18.25px`、`390px` 移动端 `17.2px`、`220px` 浮窗 `13.9px`）。下方 `.wk-hub-body` 直接盖住 `成品 | 台账` `SegmentedControl`（及窄屏 `HubNarrowClose` 关闭钮）下半部约 70% 区域；用户点击「台账」按钮中心时，事件命中 `.wk-catalog-summary` 而非 `[role="tab"]`，**导致无法切换至「台账」子视图**（`aria-selected` 保持 `"false"`）。

影响面：`client`（`ArchiveHubTab`、`OpsHubTab` — `company-hub-tabs.tsx` + `styles.ts`）。

## 运行面
`client`（`packages/company-pack/src/client/ui/styles.ts`、`client/tabs/company-hub-tabs.tsx`）。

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
await p.getByRole('button', { name: /档案室|Archive/ }).first().click();
await p.waitForSelector('.wk-deliverable-row');
const tab = p.locator('[data-company-hub=\"archive\"] .wk-hub-bar [role=\"tab\"]').nth(1);
const box = await tab.boundingBox();
const bar = await p.locator('[data-company-hub=\"archive\"] .wk-hub-bar').boundingBox();
const before = await tab.getAttribute('aria-selected');
await p.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
const after = await tab.getAttribute('aria-selected');
console.log({ barHeight: bar.height, tabBox: box, before, after });
await b.close();
if (after !== 'true') process.exit(1);
"
```

关键输出（exit 1）：
```text
{
  barHeight: 18.25,
  tabBox: { x: 779, y: 48, width: 58, height: 28 },
  before: 'false',
  after: 'false'
}
```
（实测 `document.elementFromPoint(1084, 62)` 命中 `<div class="wk-catalog-summary">` 而非 `[role="tab"]`；`bar.scrollHeight === 48` 而 `bar.clientHeight === 16`。）

## 根因与证据
1. `packages/company-pack/src/client/ui/styles.ts:1119-1149` 将 `.wk-hub-pane` 设为 `display: flex; flex-direction: column; height: 100%; min-height: 0;`。
2. `.wk-hub-bar`（`styles.ts:1125-1138`）未声明 `flex: none` / `flex-shrink: 0`（默认 `flex-shrink: 1`），同时设置了 `overflow-x: auto;`（按 CSS 规范迫使 `overflow-y` 计算为 `auto`，允许容器在纵轴被压缩并裁切子元素）。
3. 当 `.wk-hub-body`（`flex: 1 1 auto; min-height: 0; overflow: auto;`）内嵌较高内容时，flexbox 把负余量分摊到 `.wk-hub-bar` 使其从 `48px` 缩至 `14–18px`，导致 `.wk-hub-body` 上移盖住 `SegmentedControl` 与 `HubNarrowClose`。

## 失败类与同类排查
- 失败类：#9 Client UI / 真浏览器布局与点击拦截（D6 维度）。
- 同类排查：`OpsHubTab` 与 `ArchiveHubTab`（`company-hub-tabs.tsx:140-265`）共用同一 `.wk-hub-pane > .wk-hub-bar + .wk-hub-body` 结构。

## 修复方案与范围
- 在 `packages/company-pack/src/client/ui/styles.ts` 为 `.wk-hub-bar` 显式加 `flex: none;`（`flex-shrink: 0;`）并避免把 `.wk-hub-bar` 自身设成纵向可收缩滚动容器（`overflow-y: visible;` 或仅在内层包裹水平滚动）。
- 在 `cdp-probe.mjs --audit-layout` 与 `tests/client/ui/client-css.spec.ts` 补 `.wk-hub-bar` 非压缩高度与可点击守卫。
- 不改 `vendor/dsh/`。

## 已修判定
无论 `ArchiveHubTab` 或 `OpsHubTab` 数据多少、在桌面右栏、分栏、浮窗还是 `390px` 移动端，`.wk-hub-bar` 保持完整头部高度，绝不被 `.wk-hub-body` 重叠遮挡，点击「台账」或任意二级页签 100% 切换生效。

## 修复证据

- 改动面：`packages/company-pack/src/client/ui/styles.ts`、`packages/company-pack/src/client/tabs/company-hub-tabs.tsx`
- 红：`pnpm test tests/client/ui/client-css.spec.ts`（回退到修复前源码后实跑：本批失败）
- 绿：`pnpm test tests/client/ui/client-css.spec.ts`（修复后同命令实跑通过）
- 提交：commit 42b4f8f1
