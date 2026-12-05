---
status: 已修
severity: P1
opened: 2026-12-05
---

# BUG-551：多实例告警横幅（`#dsh-instance-guard-banner`）浅色模式对比度仅 `2.75:1` 且物理遮挡侧栏开关与品牌栏

> 严重级别：P1（重要）｜发现：2026-12-05｜状态：已修
>
> **留痕**：commit 42b4f8f1
> 审查：agent — 独立只读盲审两轮（policy §P5 四问；阻断全部清零，见 `_backlog/bugs/README.md` 批次核验）

## 症状
同一浏览器同时打开两个观察窗/标签页时，`#dsh-instance-guard-banner` 以不可关闭的 `position: fixed; top: 0; left: 0; right: 0; z-index: 900` 横幅（高 `31px`）挂载到 `document.body`：
1. 浅色模式下直接用 `--dsw-alias-state-warn-label`（`rgb(221, 134, 41)`）配 `--dsw-alias-state-warn-tertiary`（`rgb(254, 245, 231)`），正文对比度仅 **2.75:1**（低于 WCAG AA 4.5:1）。
2. 物理遮挡侧栏折叠开关（`toggleTop: 22 < bannerBottom: 31`）、侧栏品牌栏（`brandTop: 24 < bannerBottom: 31`）与会话顶栏顶部，且无关闭按钮或布局推让。

影响面：`client`（`startInstanceGuard`）。

## 运行面
`client`（`packages/company-pack/src/client/wiring/instance-guard.ts` + `packages/company-pack/src/client/ui/styles.ts`）。

## 复现
在已启动的隔离观察窗（`source tools/dev/env.sh && pnpm window` 交付的 `<READY_URL>`）执行：

```sh
node --input-type=module -e "import { loadChromium, launchChromium } from './tools/drivers/playwright.mjs'; const b = await launchChromium(await loadChromium('.')); try { const c = await b.newContext({ viewport: { width: 1280, height: 800 } }); const p1 = await c.newPage(); const p2 = await c.newPage(); const u = '<READY_URL>'; await p1.goto(u, { waitUntil: 'networkidle' }); await p2.goto(u, { waitUntil: 'networkidle' }); await p2.waitForTimeout(1200); const res = await p2.evaluate(() => { const el = document.getElementById('dsh-instance-guard-banner'); const cs = el ? getComputedStyle(el) : null; const tgl = document.querySelector('button[aria-label*=\"侧边栏\"], button[aria-label*=\"sidebar\" i]'); const br = document.querySelector('.wk-sidebar-brand-name'); return { color: cs?.color, bg: cs?.backgroundColor, bannerBottom: el?.getBoundingClientRect().bottom, toggleTop: tgl?.getBoundingClientRect().top, brandTop: br?.getBoundingClientRect().top }; }); console.log(JSON.stringify(res)); if (res.bannerBottom > res.brandTop) process.exit(1); } finally { await b.close(); }"
```

关键输出（exit 1）：
```text
{"color":"rgb(221, 134, 41)","bg":"rgb(254, 245, 231)","bannerBottom":31,"toggleTop":22,"brandTop":24}
```

## 根因与证据
1. `packages/company-pack/src/client/wiring/instance-guard.ts:51-60` 的 `upsertBanner` 把内联样式 `position:fixed;top:0;left:0;right:0;z-index:900;background:var(--dsw-alias-state-warn-tertiary);color:var(--dsw-alias-state-warn-label);...` 硬编码在 DOM 节点上。
2. 上游 `vendor/dsh/packages/client/ui-theme/src/styles/design-platform.css:5-9, 256-259` 浅色主题中该对令牌对比度仅 `2.75:1`，且 `SidebarRoot` / `ConversationHeader` 固定贴顶在 `top: 10..24px` 区间。

## 失败类与同类排查
- 失败类：#9 Client UI / 真浏览器视觉对比度与遮挡（D6 维度）。
- 同类排查：`styles.ts:88, 276, 463, 572, 962` 已通过 `color-mix(in srgb, ... 65%, var(--dsw-alias-label-primary))` 修复类似浅色对比度问题，惟独 `instance-guard.ts` 残留内联旧令牌。

## 修复方案与范围
- 将 `#dsh-instance-guard-banner` 样式迁入 `styles.ts`，改用满足 WCAG AA >= 4.5:1 的高对比前景色（如 `--dsw-alias-label-primary` 或 `color-mix`），并改为不遮挡顶栏/侧栏开关的悬浮提示条（如底部居中/右下角浮层）或提供关闭按钮/顶栏推让。
- 在 `tests/client/` 与 `cdp-probe.mjs` 补对比度与非遮挡校验。
- 不改 `vendor/dsh/`。

## 已修判定
多实例并发时 `#dsh-instance-guard-banner` 在浅色与深色主题下文字对比度均 ≥ 4.5:1，且不再遮挡侧栏开关、品牌栏或对话顶栏控件。

## 修复证据

- 改动面：`packages/company-pack/src/client/ui/styles.ts`、`packages/company-pack/src/client/wiring/instance-guard.ts`
- 红：`pnpm test tests/client/wiring/instance-guard.spec.ts`（回退到修复前源码后实跑：本批失败）
- 绿：`pnpm test tests/client/wiring/instance-guard.spec.ts`（修复后同命令实跑通过）
- 提交：commit 42b4f8f1
