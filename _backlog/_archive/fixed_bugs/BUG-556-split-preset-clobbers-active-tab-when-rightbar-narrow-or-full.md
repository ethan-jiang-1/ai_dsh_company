---
status: 已修
severity: P1
opened: 2026-12-05
---

# BUG-556：右栏宽度低于分栏阈值（如 `1024×800`）或已双栏时点「督战分屏 / 审稿分屏」反将当前页签顶掉

> 严重级别：P1（重要）｜发现：2026-12-05｜状态：已修
>
> **留痕**：commit 6e125dd3
> 审查：agent — 独立只读盲审两轮（policy §P5 四问；阻断全部清零，见 `_backlog/bugs/README.md` 批次核验）

## 症状
1. 在常见笔记本分辨率（如 `1024×800` >= `768px`，右栏默认宽度 `344px` < DSH 最小分栏阈值 `~460px`）下，右键「作战室」点击「督战分屏」（`openSplitPreset('ops')`）**不会拆出双栏**，反而**切走并盖掉用户当前的「作战室」，停留在「档案室」**；在「档案室」点击「审稿分屏」同样反将「档案室」盖掉停在「文件」。
2. 在 `1440×900` 已处于 2 栏分屏（如 `作战室` + `档案室`）时，在「档案室」点「审稿分屏」，第二句 `openTab('files', { preferNewPane: true })` 会把当前窗格的「档案室」顶掉，最终得到「作战室 + 文件」而非预期的「档案室 + 文件」。

影响面：`client`（`CompanyTabMenuItems`、`openSplitPreset`、`vendor/dsh` `ui-sidebar-right`）。

## 运行面
`client`（`packages/company-pack/src/client/ux/company-triggers-shortcuts.ts`、`client/tabs/company-hub-tabs.tsx`）。

## 复现
在已启动的隔离观察窗（`source tools/dev/env.sh && pnpm window` 交付的 `<READY_URL>`）执行：

```sh
node --input-type=module -e "
import { loadChromium, launchChromium } from './tools/drivers/playwright.mjs';
import { dismissNotices, openSessionBySearch } from './probes/lib/probe-window.mjs';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const browser = await launchChromium(await loadChromium('.'));
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
try {
  await page.goto('<READY_URL>', { waitUntil: 'networkidle' });
  await sleep(600);
  await dismissNotices(page, sleep);
  await openSessionBySearch(page, '智能电力监控产品立项 MRD PRD', sleep);
  await page.locator('[data-dockkit-pane] button').filter({ hasText: /作战室/ }).first().click();
  await sleep(400);
  await page.setViewportSize({ width: 1024, height: 800 });
  await sleep(400);
  await page.locator('[data-dockkit-tab]').filter({ hasText: /作战室/ }).first().click({ button: 'right' });
  await sleep(200);
  await page.getByRole('menuitem', { name: /督战分屏/ }).click();
  await sleep(400);
  console.log('AFTER_OPS_SPLIT_1024:', JSON.stringify(await page.evaluate(() => ({
    paneW: [...document.querySelectorAll('[data-dockkit-pane]')].map(p => Math.round(p.getBoundingClientRect().width)),
    tabs: [...document.querySelectorAll('[data-dockkit-tab]')].map(t => ({ text: t.textContent?.trim(), active: t.getAttribute('aria-selected') })),
  }))));
} finally { await browser.close(); }
"
```

关键输出：
```text
AFTER_OPS_SPLIT_1024: {"paneW":[344],"tabs":[{"text":"作战室","active":"false"},{"text":"档案室","active":"true"}]}
```

## 根因与证据
1. `openSplitPreset`（`packages/company-pack/src/client/ux/company-triggers-shortcuts.ts:82-103`）仅用 `viewportWidth < 768` 判断窄屏（`isNarrow`），忽略了上游右栏真实的窗格分栏宽度门槛与双窗格上限。
2. 上游 `SidebarRightController.place`（`vendor/dsh/packages/client/ui-sidebar-right/src/client/service.ts:422-431, 607-612`）在 `!this.canSplitPane(sessionId, target.id)` 或 `dockPaneIds(surface.layout).length >= 2` 时静默把 `preferNewPane` 降级为 `false`，导致 `openSplitPreset` 的第二次 `openTab(..., { preferNewPane: true })` 直接在同窗格覆盖第一次打开的主页签。

## 失败类与同类排查
- 失败类：#9 Client UI / 上游 `ui-sidebar-right` 契约交互（`tests/failure-classes.md`）。
- 同类排查：`CompanyTabMenuItems`（`company-hub-tabs.tsx:280-302`）无条件展示分屏菜单项；`registerCompanyShortcuts`（`company-triggers-shortcuts.ts`）共用同一路由逻辑。

## 修复方案与范围
- 消费右栏提供的分栏能力查询（或检测能否分栏/当前窗格数）；若当前右栏宽度不足以分栏（`width` 阻塞）则仅保留主页签（与 `isNarrow` 一致），或先扩宽右栏 / 在 `budget` 已满时合理分配两个目标页签，绝不让「督战分屏」把「作战室」静默顶成「档案室」。
- 在 `tests/client/` 补 `canSplitPane === false` 与双窗格预算已满下的 `openSplitPreset` 回归测试。
- **平台面限制（如实收窄）**：`ISidebarRight` 只暴露 `split()`（无已存在窗格枚举、无跨窗格搬 tab），因此**已处于双栏预算已满时无法把第二目标页签落到另一窗格**；本卡按「不顶掉源页签」收口（`split()` 返 undefined 即只保留主页签），不承诺双栏态打开目标双页签。该残余格子需要上游新增窗格枚举/落位 API，另立 issue，不在本卡假装已实现。
- 不改 `vendor/dsh/`。

## 已修判定
在 `1024×800` 或已双栏态触发「督战分屏 / 审稿分屏」，不会反向切走源页签；`split()` 真实分出新窗格时目标双页签显式落位到该 pane，右栏宽度或窗格预算不允许分栏时保留源页签、不做破坏性降级。

## 修复证据

- 改动面：`packages/company-pack/src/client/ux/company-triggers-shortcuts.ts`
- 红：`pnpm test tests/client/ux/company-triggers-shortcuts.spec.ts`（回退到修复前源码后实跑：本批失败）
- 绿：`pnpm test tests/client/ux/company-triggers-shortcuts.spec.ts`（修复后同命令实跑通过）
- 提交：commit 6e125dd3
