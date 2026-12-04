---
status: 已修
severity: P1
opened: 2026-12-04
---

# BUG-488：`.wk-session-pulse-tag-outline` CSS 优先级低于 `Tag.module.css` 的 `.tag[data-tone='outline']`，浅色主题下悬停卡片对比度不达标（`~3.76:1`）

> 严重级别：P1（重要）｜发现：2026-12-04｜状态：已修｜审查：agent（独立盲审）— 0 阻断
>
> **留痕**：commit 7235e2b6

## 症状

在**浅色主题（Light theme）**下，悬停左侧栏一条「已有非删除团队任务但当前没有进行中任务（`activeCount === 0 && totalCount > 0`）」的公司会话时：
`SessionRowPulseHover` 会在深色悬停气泡底色（`#2C2C2E`）上渲染 `<Tag tone="outline" className="wk-session-pulse-tag-outline">`；由于自定义 CSS 类选择器权重被 `Tag.module.css` 盖过，文字仍用浅色主题暗灰前景 `rgb(129, 133, 140)`，在 `#2C2C2E` 上实际对比度仅约 `3.76:1`（低于 WCAG AA `4.5:1` 标准），文字暗淡难辨。

## 运行面

`client`（`packages/company-pack/src/client/ui/styles.ts`、`packages/company-pack/src/client/ux/session-chrome.tsx`）。

## 复现

```sh
git grep -n -C 5 "wk-session-pulse-tag-outline" packages/company-pack/src/client/
```

1. 核对 `vendor/dsh/packages/client/ui-primitives/src/Tag.module.css:16-19`：`.tag[data-tone='outline']` 选择器特异性权重为 **(0, 2, 0)**，设置 `color: var(--dsw-alias-label-tertiary)`（Light 主题下为 `rgb(129, 133, 140)`），而 `HoverCard.module.css:10` 背景固定为 `#2C2C2E`。
2. 核对 `packages/company-pack/src/client/ui/styles.ts:1717-1724`：相邻的 `.wk-session-pulse [data-tone='info']` 权重是 **(0, 2, 0)** 覆盖成功，而 `.wk-session-pulse-tag-outline` 只有单类 **(0, 1, 0)**，在级联中被 `.tag[data-tone='outline']` 完全压制失效。

## 根因与证据

`BUG-440` 修 `info` 色标时提高了 `[data-tone='info']` 的权重，但未同步提升同容器下 `wk-session-pulse-tag-outline` 的 CSS 特异性权重（`.wk-session-pulse .wk-session-pulse-tag-outline[data-tone='outline']` 等至少 `(0,2,0)`/`(0,3,0)`）。

## 失败类与同类排查

- 失败类：**CSS 特异性低于上游组件样式导致可访问对比度修复空转**。
- 同类排查：`styles.ts:1713-1724` 中 `ceo` 徽标与 `info` 标签均带容器前缀 `(0,2,0)+`，唯 `wk-session-pulse-tag-outline` 为裸单类 `(0,1,0)`。

## 修复方案与范围

- 将 `styles.ts:1717` 提升为 `.wk-session-pulse .wk-session-pulse-tag-outline[data-tone='outline']`（或 `.wk-session-pulse [data-tone='outline']`），使浅色高亮字色与边框生效。
- 零改 `vendor/dsh/`。

## 已修判定

- Light 主题下悬浮显示 outline 任务数标签时，计算色值 `getComputedStyle(tag).color` 命中高对比浅色令牌而非 `rgb(129, 133, 140)`，对比度 `>= 4.5:1`。

## 修复证据

- 改动面：`packages/company-pack/src/client/ui/styles.ts`
- 红：`.wk-session-pulse-tag-outline` 单类权重 `(0,1,0)` 低于 `.tag[data-tone="outline"]` `(0,2,0)`；运行 `npx vitest run tests/client/ui/client-css.spec.ts` 中 `BUG-488` 相关断言红
- 绿：提升为 `.wk-session-pulse .wk-session-pulse-tag-outline[data-tone="outline"]` 恢复浅色对比度；同一命令 `npx vitest run tests/client/ui/client-css.spec.ts` 全绿
- 提交：commit 7235e2b6
