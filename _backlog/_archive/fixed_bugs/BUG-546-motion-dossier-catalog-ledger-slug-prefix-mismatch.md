---
status: 已修
severity: P1
opened: 2026-12-05
---

# BUG-546：动议卷宗（`company-motion://`）在目录与台账间按裸字符串错配，导致从台账/档案打开丢失草稿、终稿并使检查命令失败

> 严重级别：P1（重要）｜发现：2026-12-05｜状态：已修
>
> **留痕**：commit 373a1240
> 审查：agent — 独立只读盲审两轮（policy §P5 四问；阻断全部清零，见 `_backlog/bugs/README.md` 批次核验）

## 症状
1. 从**台账（`LedgerTab`）**或**高管档案（`RoleProfileTab`）**点击动议（如 `reconciliation-product`）打开动议卷宗（`dsh-resource://company-motion/session/<sid>/<slug>`）时，若 `deliverables-index.json` 的 `slug`/`dir` 带 `<YYYY-MM-DD>-` 日期前缀（如 `2026-11-05-reconciliation-product`）或该动议尚在进行中尚未入成品索引：卷宗丢失「打开终稿全文」按钮、「终稿速览」、「草稿文档」清单与「已正式发布」标签，且点击「需求检查 / PRD 检查 / 交付检查」执行 `/req check reconciliation-product` **直接失败**（报 `缺需求文档 .../deliverables/reconciliation-product/drafts`），尽管真实文件就在 `.dsh-company/deliverables/2026-11-05-reconciliation-product/` 下。
2. 反向从**成品目录（`DeliverablesTab`）**打开同一个带日期前缀的动议（`2026-11-05-reconciliation-product`），又无法匹配 `motion-ledger.md` 中的无前缀 `reconciliation-product`，误报「未入台账」并丢失参与人与墙钟信息。

影响面：`client`（`ArchiveHubTab` 成品/台账、`RoleProfileTab`、`MotionDossierTab`）。

## 运行面
`client`（`packages/company-pack/src/client/ux/company-resources.tsx`）。

## 复现
在已启动的隔离观察窗（`source tools/dev/env.sh && pnpm window` 交付的 `<READY_URL>`）执行：

```sh
node -e "
import { loadChromium, launchChromium } from './tools/drivers/playwright.mjs';
const chromium = await loadChromium('.');
const browser = await launchChromium(chromium);
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto('<READY_URL>', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(3000);
await page.locator('[data-slot=\"conversation.header\"]').click({ timeout: 2000 });
await page.keyboard.press('Alt+Shift+Digit3');
await page.waitForTimeout(1000);
await page.locator('[data-company-hub=\"archive\"] [role=\"tab\"]').nth(1).click({ timeout: 2000 });
await page.waitForTimeout(800);
await page.locator('[data-company-hub=\"archive\"] button.wk-row-link:visible').filter({ hasText: /^reconciliation-product$/ }).first().click({ timeout: 2000 });
await page.waitForTimeout(1000);
console.log('FROM_LEDGER_DRAFTS:', await page.locator('[data-company-resource=\"motion\"]:visible [data-motion-draft]').count());
console.log('FROM_LEDGER_OPEN_FINAL:', await page.locator('[data-company-resource=\"motion\"]:visible [data-motion-open-final]').count());
await page.locator('[data-company-resource=\"motion\"]:visible [data-motion-check=\"req\"]').click({ timeout: 2000 });
await page.waitForTimeout(2000);
console.log('FROM_LEDGER_REQ_CHECK:', (await page.locator('[data-company-resource=\"motion\"]:visible [data-motion-check-result]').innerText()).replace(/\n/g, ' | '));
await browser.close();
"
```

关键输出：
```text
FROM_LEDGER_DRAFTS: 0
FROM_LEDGER_OPEN_FINAL: 0
FROM_LEDGER_REQ_CHECK: 待补齐 | 缺需求文档：<repo>/company-workspace/.dsh-company/deliverables/reconciliation-product/drafts（至少要有 mrd.md / strs.md / prd.md）
```

## 根因与证据
1. `registerCompanyResources`（`packages/company-pack/src/client/ux/company-resources.tsx:657-660`）对 `catEntry` 仅按精确 `e.slug === parsed.slug || e.dir === parsed.slug` 查找，对 `ledgerRow` 仅按精确 `r.slug === parsed.slug` 查找，未做 `<YYYY-MM-DD>-` 日期前缀剥离/拼接归一。
2. `resolveMotionDir`（同文件 `669-679` 行）与 `dir: normalizeMotionDir(catEntry?.dir, parsed.slug)`（`708` 行）在 `catEntry === null` 时忽略 `ledgerRow?.date`，固定去查 `.dsh-company/deliverables/${parsed.slug}` 并将 `dir` 传给 `/req check`、`/prd check`、`/delivery check`，导致目录不存在时全数失灵。

## 失败类与同类排查
- 失败类：#9 Client UI / #1 纯逻辑数据变换（`tests/failure-classes.md`）。
- 同类排查：`DeliverablesTab.tsx:307`（`openMotion(sessionId, entry.slug)`）、`LedgerTab.tsx:234`（`openMotion(props.sessionId, row.slug)`）、`RoleProfileTab`（`company-resources.tsx:481`）。

## 修复方案与范围
- 在 `packages/company-pack/src/client/ux/company-resources.tsx` 中复用 `slugFromDirName`（或剥离 `^\d{4}-\d{2}-\d{2}-`）做 `catEntry` 与 `ledgerRow` 的交叉匹配；当 `catEntry === null` 且 `ledgerRow?.date` 为合法 `YYYY-MM-DD` 时，候选探测 `${ledgerRow.date}-${parsed.slug}`（及归档目录）并用实际命中的目录名填 `dir`。
- 在 `tests/client/ux/company-resources.spec.ts` 补齐带日期前缀 `deliverables-index` 与无前缀 `motion-ledger` 双向互通、及仅入台账未出终稿的测试。
- 不改 `vendor/dsh/`。

## 已修判定
从成品、台账或高管档案任一入口打开动议卷宗，均能正确匹配到同一个 `deliverables(-archive)/<dir>` 与台账行，`drafts`/`finalPreview`/`openFinal` 与 `/req`/`/prd`/`/delivery` 检核动作全部正常。

## 修复证据

- 改动面：`packages/company-pack/src/client/ux/company-resources.tsx`
- 红：`pnpm test tests/client/ux/company-resources.spec.ts`（回退到修复前源码后实跑：本批失败）
- 绿：`pnpm test tests/client/ux/company-resources.spec.ts`（修复后同命令实跑通过）
- 提交：commit 373a1240
