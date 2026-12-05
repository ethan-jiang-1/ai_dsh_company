---
status: 已修
severity: P1
opened: 2026-12-05
---

# BUG-544：高管档案页点击「培养此角色」丢失 `cultivationRole` 仍停留在 CEO 工坊

> 严重级别：P1（重要）｜发现：2026-12-05｜状态：已修
>
> **留痕**：commit ec0487e5
> 审查：agent — 独立只读盲审两轮（policy §P5 四问；阻断全部清零，见 `_backlog/bugs/README.md` 批次核验）

## 症状
在梦之队总部 HQ 总览（或对话流 `@role` 芯片）打开任意非 CEO 高管档案（`dsh-resource://company-role/vp-eng`、`vp-sales`、`coo`、`cfo`、`cmo`），点击页头**「培养此角色」 / «Cultivate this role»** 后虽然跳转到总部「培养工坊」页签，但选中的角色胶囊仍停留在当前主会话的 **`ceo`**，未能切换至目标高管的只读巡检/培养视图。

影响面：`preset+client`（`RoleProfileTab` → `registerWaveW2Showcase` → `registerWaveS3Ux` / `CompanyHqPage`）。

## 运行面
`client`（`packages/company-pack/src/client/index.ts` 与 `ux/register-s3-ux.ts` 槽位组合接线）。

## 复现
在已启动的隔离观察窗（`source tools/dev/env.sh && pnpm window` 交付的 `<URL>`）上执行如下 Playwright 复现脚本：

```sh
node -e '
import("./tools/drivers/playwright.mjs").then(async ({ loadChromium, launchChromium }) => {
  const { dismissNotices } = await import("./probes/lib/probe-window.mjs");
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const browser = await launchChromium(await loadChromium(process.cwd()));
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto("<READY_URL>", { waitUntil: "domcontentloaded" });
  await sleep(2500);
  await dismissNotices(page, sleep);
  await page.getByRole("button", { name: /梦之队总部|Dream Team HQ/ }).first().click();
  await sleep(800);
  await page.locator("[data-hq-role-profile=\"vp-eng\"]").click();
  await sleep(1000);
  await page.locator("[data-role-cultivate]").click();
  await sleep(1000);
  console.log("BUG1_OBSERVED:", await page.evaluate(() => ({
    activeTab: document.querySelector("[data-company-hq] [role=\"tab\"][aria-selected=\"true\"]")?.textContent?.trim(),
    pressedRole: document.querySelector("[data-hq-cultivation-role][aria-pressed=\"true\"]")?.getAttribute("data-hq-cultivation-role"),
  })));
  await browser.close();
});
'
```

关键输出：
```text
BUG1_OBSERVED: { activeTab: '培养工坊', pressedRole: 'ceo' }
```

## 根因与证据
1. `RoleProfileTab`（`packages/company-pack/src/client/ux/company-resources.tsx:831`）与 `registerCompanyResources`（`packages/company-pack/src/client/index.ts:334` 及 `341` 行）在触发培养时显式传入了 `{ cultivationRole: context.roleId }`。
2. 然而在 `packages/company-pack/src/client/index.ts:261-268` 装配 `registerWaveW2Showcase` 时，第 **267** 行写成 `openHq: (section) => { s3.openHq(section) }`，仅转发了第一个参数 `section`，静默丢弃了第二个参数 `options`。
3. 于是 `registerWaveS3Ux` 的 `openPanelImpl`（`packages/company-pack/src/client/ux/register-s3-ux.ts:105-113`）收到 `section === 'cultivation'` 且 `options?.cultivationRole === undefined`，命中第 **109** 行 `hqSectionStore.selectCultivationRole(null)`，把选中角色重置回默认 `viewerRole`（`ceo`）。

## 失败类与同类排查
- 失败类：#9 Client UI / 组合接线（`tests/failure-classes.md`）。
- 同类排查：`packages/company-pack/src/client/index.ts:254` 向 `registerWaveS1Ux` 传入 `openHq: (section) => { s3.openHq(section) }`；`registerWaveS1Ux`（`ux/register-s1-ux.ts:63`）当前仅声明单参 `openHq?: (section?: HqSection) => void`（上下文经 `composeIntentStore` 传递），若未来需直指角色也应统一透传 `options`。

## 修复方案与范围
- 在 `packages/company-pack/src/client/index.ts:267` 透传两参：`openHq: (section, options) => { s3.openHq(section, options) }`（或直接复用 `s3.openHq`）。
- 在 `tests/client/` 补齐 `RoleProfileTab`（「培养此角色」）→ `registerWaveW2Showcase` → `registerWaveS3Ux` 的组合回归断言。
- 不改 `vendor/dsh/`。

## 已修判定
在隔离浏览器与 `createClientTest` 组合测试中，从任意非 CEO 高管档案页（如 `vp-eng`）点击「培养此角色」进入 HQ「培养工坊」后，`[data-hq-cultivation-role="vp-eng"][aria-pressed="true"]` 准确激活。

## 修复证据

- 改动面：`packages/company-pack/src/client/index.ts`
- 红：`pnpm test tests/client/company-client-composition.spec.ts`（回退到修复前源码后实跑：本批失败）
- 绿：`pnpm test tests/client/company-client-composition.spec.ts`（修复后同命令实跑通过）
- 提交：commit ec0487e5
