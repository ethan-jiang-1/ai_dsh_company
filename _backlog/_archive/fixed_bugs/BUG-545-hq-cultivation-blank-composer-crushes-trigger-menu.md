---
status: 已修
severity: P1
opened: 2026-12-05
---

# BUG-545：HQ 培养工坊新建空白会话输入框吸顶折叠，`/` 与 `@` 补全菜单被压成 `10px` 不可用

> 严重级别：P1（重要）｜发现：2026-12-05｜状态：已修
>
> **留痕**：commit 42b4f8f1
> 审查：agent — 独立只读盲审两轮（policy §P5 四问；阻断全部清零，见 `_backlog/bugs/README.md` 批次核验）

## 症状
在桌面视口（`1440×900`、`960×720`）打开「梦之队总部（HQ）→ 培养工坊」，点击「启动培养对话」新建空白工坊会话（界面提示明确承诺「支持完整 Markdown、工具卡与斜杠命令」）。此时输入区不是沉底停靠在聊天框底部，而是直接吸顶在 `.wk-hq-cultivation-chat` 顶部（`top: 98px`）。当用户输入 `/`（触发 `/cultivation`、`/compact`、`/plan` 等斜杠命令）或 `@` 时，向上弹出的 20 项补全菜单 `[data-trigger-menu]` 被 `TOP_MARGIN=84` 夹死为 **`max-height: 10px`**，列表完全被裁切无法查看与选择（权限选择器向上弹出时同样顶出并遮挡 HQ 顶栏）。

影响面：`client`（`HqCultivationConversationSlot` 与 `.wk-hq-cultivation-chat` 布局）。

## 运行面
`client`（`packages/company-pack/src/client/ux/company-hq.tsx` + `packages/company-pack/src/client/ui/styles.ts`）。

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
  await page.getByRole("tab", { name: /培养工坊|Cultivation/ }).click();
  await sleep(800);
  const startBtn = page.locator(".wk-hq-cultivation-chat button").filter({ hasText: /启动培养对话|Start cultivation/ }).first();
  if (await startBtn.count() > 0) { await startBtn.click(); await sleep(2500); }
  const editor = page.locator(".wk-hq-cultivation-chat [data-composer-input=\"true\"]").first();
  await editor.click();
  await page.keyboard.type("/");
  await sleep(500);
  console.log("BUG2_OBSERVED:", await page.evaluate(() => {
    const seat = document.querySelector(".wk-hq-cultivation-chat [data-composer-seat]");
    const menu = document.querySelector(".wk-hq-cultivation-chat [data-trigger-menu]");
    return {
      seatTop: seat?.getBoundingClientRect().top,
      menuRect: menu?.getBoundingClientRect(),
      maxHeightStyle: menu?.getAttribute("style"),
      optionCount: menu?.querySelectorAll("[role=\"option\"]").length,
    };
  }));
  await browser.close();
});
'
```

关键输出：
```text
BUG2_OBSERVED: {
  seatTop: 98,
  menuRect: { x: 966.9375, y: 84, width: 337.0625, height: 10, top: 84, right: 1304, bottom: 94, left: 966.9375 },
  maxHeightStyle: 'max-height: 10px; --dsh-menu-anchor: --dsh-menu-ro;',
  optionCount: 20
}
```

## 根因与证据
1. `HqCultivationConversationSlot`（`packages/company-pack/src/client/ux/company-hq.tsx:139-146`）对 `renderFactorySlot('conversation.content', ...)` 无条件传入 `{ variant: 'embedded', phase: 'active', hero: false }`，即便新创建的培养会话处于空白态（`session.blank === true`）。
2. 上游 DSH `DefaultConversationViews`（`vendor/dsh/packages/client/ui-conversation/src/client/skeleton/DefaultConversationViews.tsx:32`）在 `session.blank && conversationPhase(session, conversation) === 'blank'` 时返回 `null`，导致 `<div data-slot="conversation.session">` 为空（`.viewArea` 不挂载）。
3. `ConversationRoot.module.css:464,470-472` 在 `phase: 'active'` 下依赖 `.viewArea { flex: 1 0 auto }` 将 `.composerSeat`（`position: sticky; bottom: 0`）推到底部。`.viewArea` 缺席后，`.composerSeat` 直接塌陷吸顶至 `.wk-hq-cultivation-chat` 顶端（`top: 98px`）。
4. `MenuView`（`vendor/dsh/packages/client/ui-input-trigger/src/client/MenuView.tsx:35` 及 62、100 行与 `MenuView.module.css:2-3`）固定向上锚定（`bottom: calc(100% + 4px)`），并调用 `useAnchoredMaxHeight(..., TOP_MARGIN=84)`（`useAnchoredMaxHeight.ts:34`）计算 `Math.max(0, 94 - 84) = 10px`，叠加 `.wk-hq-cultivation-chat` / `.embeddedBody` 溢出裁切，导致整个补全列表被压成 `10px` 不可见。

## 失败类与同类排查
- 失败类：#9 Client UI / 真浏览器布局与级联（`tests/failure-classes.md`）。
- 同类排查：`packages/company-pack/src/client/cultivation/CultivationView.tsx` 已不再内嵌 `conversation.content`；`HqCultivationConversationSlot` 为 `packages/company-pack/` 唯一内嵌 `conversation.content` 消费点。

## 修复方案与范围
- 在 `packages/company-pack/src/client/ui/styles.ts` 的 `.wk-hq-cultivation-chat` 作用域内让空白态会话的占位槽或输入框沉底（例如 `.wk-hq-cultivation-chat [data-conversation-scroll] > [data-slot="conversation.session"]:empty { flex: 1 0 auto; }`，或使空会话下 `[data-composer-seat]` `margin-top: auto`），保留 `hero: false` 不泄漏 HeroShell/工作区选择器，同时为上方 `/` 与 `@` 补全菜单保留完整空间。
- 补真浏览器或布局 CSS 回归断言（输入 `/` 后 `[data-trigger-menu]` 高度远大于 `10px` 且可见选项不被裁断）。
- 不改 `vendor/dsh/`。

## 已修判定
在 HQ 培养工坊新建空白会话中输入 `/` 或 `@`，`[data-composer-seat]` 位于培养聊天容器底部，向上弹出的 `[data-trigger-menu]` 高度正常展开（不再被压成 `10px`），选项清晰可读且不遮挡 HQ 顶栏。

## 修复证据

- 改动面：`packages/company-pack/src/client/ui/styles.ts`
- 红：`pnpm test tests/client/ui/client-css.spec.ts`（回退到修复前源码后实跑：本批失败）
- 绿：`pnpm test tests/client/ui/client-css.spec.ts`（修复后同命令实跑通过）
- 提交：commit 42b4f8f1
