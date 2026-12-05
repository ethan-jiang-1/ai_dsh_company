---
status: 已修
severity: P1
opened: 2026-12-05
---

# BUG-550：「交付前检查」插入斜杠命令后焦点锁死在菜单按钮，连续键入的 slug 全被吞且按 Enter 复开菜单

> 严重级别：P1（重要）｜发现：2026-12-05｜状态：已修
>
> **留痕**：commit ec0487e5
> 审查：agent — 独立只读盲审两轮（policy §P5 四问；阻断全部清零，见 `_backlog/bugs/README.md` 批次核验）

## 症状
在处于推进态或已出成品态的公司会话中，点击输入框左下角**「交付前检查」**（`MotionCommandDock`）并选择「需求检查 / PRD 检查 / 交付检查」后，输入框草稿确实更新为 `"/req check "`，但**键盘焦点被弹回菜单触发按钮 `[data-company-checks-menu]`**。用户按直觉立刻键入动议目录名（如 `REQ-001`）会全部丢失，按 `Enter` 提交命令则直接再次打开「交付前检查」下拉菜单。

影响面：`client`（`MotionCommandDock` 与 `vendor/dsh` `Menu` 焦点恢复交互）。

## 运行面
`client`（`packages/company-pack/src/client/ux/ambient-chrome.tsx` + `packages/company-pack/src/client/ux/register-s1-ux.ts`）。

## 复现
在已启动的隔离观察窗（`source tools/dev/env.sh && pnpm window` 交付的 `<READY_URL>`）执行：

```sh
node --input-type=module -e "import { loadChromium, launchChromium } from './tools/drivers/playwright.mjs'; const b = await launchChromium(await loadChromium('.')); try { const p = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage(); await p.goto('<READY_URL>', { waitUntil: 'networkidle' }); await p.waitForTimeout(1500); const exp = p.locator('button[aria-label*=\"展开侧边栏\"], button[aria-label*=\"Open sidebar\" i]').first(); if (await exp.count() > 0 && await exp.isVisible()) { await exp.click(); await p.waitForTimeout(300); } const ws = p.locator('[data-row-key=\"workspace:e11cb7c0-bbd3-4dde-ba91-aa7cd4d0972e\"]'); if (await ws.count() > 0 && (await ws.getAttribute('aria-expanded')) === 'false') { await ws.click(); await p.waitForTimeout(300); } await p.locator('[data-row-key=\"session:session-8c9a7da7-89f7-4403-9bc0-05a53c3a4ff9\"]').click(); await p.waitForTimeout(1200); await p.locator('[data-company-checks-menu]').click(); await p.waitForTimeout(200); await p.locator('[role=\"menuitem\"]').first().click(); await p.waitForTimeout(200); await p.keyboard.type('REQ-001'); await p.keyboard.press('Enter'); await p.waitForTimeout(200); const res = await p.evaluate(() => ({ draft: document.querySelector('[contenteditable=\"true\"]')?.textContent, activeIsChecksBtn: document.activeElement?.hasAttribute('data-company-checks-menu'), menuReopened: document.querySelector('[data-company-checks-menu]')?.getAttribute('aria-expanded') })); console.log(JSON.stringify(res)); if (res.activeIsChecksBtn) process.exit(1); } finally { await b.close(); }"
```

关键输出（exit 1）：
```text
{"draft":"/req check ","activeIsChecksBtn":true,"menuReopened":"true"}
```

## 根因与证据
1. `MotionCommandDock`（`packages/company-pack/src/client/ux/ambient-chrome.tsx:153-208`）的 `draftCommand(cmd)` 仅调用 `inputActions.setDraft(next)`，后者按 `vendor/dsh/packages/client/ui-conversation/src/client/contract/input.ts:266` 契约只改草稿不移动焦点。
2. 上游 `Menu.tsx`（`vendor/dsh/packages/client/ui-primitives/src/Menu.tsx:231-238, 539-543`）的 `refocusAfterSelection` 会在选中菜单项后的微任务里自动把焦点还给菜单锚点按钮（除非回调已把焦点移出菜单与 `body`）。
3. `vendor/dsh/packages/client/ui-conversation/src/client/contract/input.ts:210-222` 提供了 `SessionInput.focus()` 恢复编辑器焦点。

## 失败类与同类排查
- 失败类：#9 Client UI / 键盘焦点与交互可达性（`tests/failure-classes.md`）。
- 同类排查：`StrategyButton`、`HeaderAttentionUtility`、`ComposerStatusPill` 均跳转至 HQ 或右栏而非修改草稿，不受 `refocusAfterSelection` 影响。

## 修复方案与范围
- 在 `MotionCommandDock` / `registerWaveS1Ux` 选中检核命令并调用 `inputActions.setDraft(next)` 后，同步将焦点移回当前会话输入框（经 `uiConversation.input.for(sessionId)?.focus()` 或锚定所在 composer 卡片内 `[data-composer-input="true"]` 并将光标置尾），使 `Menu` 的 `refocusAfterSelection` 不再抢回焦点。
- 补真浏览器或 `SlotTestRuntime` 焦点回归验证。
- 不改 `vendor/dsh/`。

## 已修判定
点击「交付前检查 → 需求检查」后，焦点立即落在会话输入框末尾，紧接着键盘输入 slug 与回车均可直接进入草稿并发送命令，不再触发菜单按钮。

## 修复证据

- 改动面：`packages/company-pack/src/client/ux/ambient-chrome.tsx`、`packages/company-pack/src/client/ux/register-s1-ux.ts`
- 红：`pnpm test tests/client/ux/ambient-chrome.spec.ts`（回退到修复前源码后实跑：本批失败）
- 绿：`pnpm test tests/client/ux/ambient-chrome.spec.ts`（修复后同命令实跑通过）
- 提交：commit ec0487e5
