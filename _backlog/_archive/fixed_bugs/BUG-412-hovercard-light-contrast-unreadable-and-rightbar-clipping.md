---
status: 已修
severity: P1
opened: 2026-11-28
---

# BUG-412：悬停卡（侧栏脉冲与成品预览）在浅色模式下黑字叠深底不可读，且右栏 `<HoverCard variant="compact">` 无钳制溢屏裁切

> 严重级别：P1（可访问性与可视性灾难：默认浅色主题下侧栏悬停角色名对比度仅 `1.36:1` 近乎隐身；右栏成品预览卡向右推到视口外裁切且对比度仅 `3.76:1`，键盘/`Escape` 均不可用）｜发现：2026-11-28｜状态：已修（`690360ad`）｜审查：独立只读盲审两轮通过（`2c769f73-2aa5-4eab-b8f0-6e1e4f2ddab0`，0 阻断）｜留痕：[批次 Note](../../../notes/implemented/bug-fix/2026-11-28-round4-ux-and-runtime-bugfixes.md)

## 症状

1. **左侧栏会话悬停脉搏卡（`SessionRowPulseHover`）浅色近乎隐身 + 截断**：
   - 默认浅色主题下悬停任意公司会话行，角色全称以黑色 `rgb(15,17,21)` 渲染在固定深灰背景 `#2C2C2E` 上，对比度仅 **`1.36:1`**（WCAG AA 要求 ≥ 4.5:1）；`<Tag tone="outline">`（`就绪 / Ready`）与浅色近黑底的 CEO `.wk-role-badge` 同样融进深底；
   - 悬停卡净宽 `212px` 单行不换行，同时展示 `Tasks 2/5` 与 `2 waiting` 时角色名仅余 ~50px 被截成 `VP-E…`。
2. **右栏档案室成品预览卡（`DeliverablesTab`）必向视口右外侧溢屏裁切**：
   - `DeliverablesTab` 位于窗口最右侧 `sidebar.right.pane.tab`，悬停动议名弹出 `<HoverCard variant="compact">` 时，上游定位为 `left = r.right + 8` 且无水平视口钳制，244px 预览卡直接推出视口右边缘被裁切甚至不可见；
   - Light 模式下内部 `<MarkdownText variant="compact" />` 字色 `--dsw-alias-label-tertiary`（`#81858C`）叠在 `#2C2C2E` 上对比度仅 **`3.76:1`**；长摘要缺少 `max-height` 会把卡片顶推至 `y < 0`；且 `variant="compact"` 不响应键盘聚焦与 `Escape` 关闭，同时与锚点原生 `title` 叠撞。

## 运行面

- **面 = client**：
  - [session-chrome.tsx](../../../packages/company-pack/src/client/ux/session-chrome.tsx#L44-L92)
  - [DeliverablesTab.tsx](../../../packages/company-pack/src/client/tabs/DeliverablesTab.tsx#L251-L285)
  - [styles.ts](../../../packages/company-pack/src/client/ui/styles.ts#L1578-L1635)

## 复现

```sh
pnpm test tests/client/ux/session-chrome.spec.ts tests/client/tabs/deliverables-tab-states.spec.ts tests/client/ui/client-css.spec.ts
```

对照上游源码 `vendor/dsh/packages/client/ui-primitives/src/HoverCard.module.css:9-19`（`.card` 恒为 `--dsw-hovercard-bg: #2C2C2E`、宽 `244px`）与 `HoverCard.tsx:196-223`（`variant="compact"` 非 `inline` 恒定 `left: r.right + 8` 无视口钳制、仅 `inline` 绑 `onFocus` 与 `Escape`），以及 `vendor/dsh/packages/client/ui-workspace/src/client/rows/Rows.module.css:349-383`（明示深底悬停卡必须使用固定浅色字色令牌）。

## 根因与证据

1. [styles.ts](../../../packages/company-pack/src/client/ui/styles.ts#L1578-L1604) 中 `.wk-session-pulse` 使用随主题反转的 `color: var(--dsw-alias-label-primary)`，违反上游固定深底悬停卡必须使用静态浅色令牌（如 `--dsw-static-neutral-00` / `--dsw-static-white-*`）的约定，且未允许窄宽下两行折排。
2. [DeliverablesTab.tsx](../../../packages/company-pack/src/client/tabs/DeliverablesTab.tsx#L274-L284) 误选面向左侧栏的 `variant="compact"`（`inline=false`），未采用上游提供四向视口钳制、主题适配背景与键盘/`Escape` 支持的 `inline` / `variant="preview"` 模式，且 `.wk-hover-preview` 缺 `max-height`/`overflow: auto`、锚点残留冲突的 `title`。

## 失败类与同类排查

- **失败类**：误用上游 `HoverCard` 变体与在固定深底容器中混用主题反转 `--dsw-alias-label-*` 前景令牌。
- **同类排查**：全量检索 `HoverCard` 在 `packages/company-pack/src/client/` 的全部消费点，确认仅 `session-chrome.tsx`（走 `sidebar.session.row.hover` 嵌入上游深底卡）与 `DeliverablesTab.tsx`（自建 `HoverCard`）两处。

## 已修判定

- `SessionRowPulseHover` 改用固定深底可读的高对比度静态浅色令牌（浅/深双主题下文字、标签、CEO 徽标对比度均 ≥ 4.5:1），并允许窄宽优雅换行不挤截角色名；
- `DeliverablesTab` 预览卡切换为支持四向视口钳制、主题适配底色、有界高度滚动及键盘/`Escape` 的原生模式，并移除重复冲突的原生 `title`；
- 补齐 `client-css.spec.ts`、`session-chrome.spec.ts`、`deliverables-tab-states.spec.ts` 先红后绿单测，并在真 Chromium 浅/深双主题右栏实拍复验零裁切、高对比度。

## 修复证据

- 改动面：`packages/company-pack/src/client/ui/styles.ts` · `packages/company-pack/src/client/ux/session-chrome.tsx` · `packages/company-pack/src/client/tabs/DeliverablesTab.tsx` · `tests/client/ui/client-css.spec.ts` · `tests/client/ux/session-chrome.spec.ts` · `tests/client/tabs/deliverables-tab-states.spec.ts`
- 红：`pnpm -s exec vitest run tests/client/ui/client-css.spec.ts tests/client/ux/session-chrome.spec.ts tests/client/tabs/deliverables-tab-states.spec.ts` 失败（`.wk-session-pulse` 使用反转令牌 `--dsw-alias-label-primary` 缺 `--dsw-static-neutral-00`、缺 `.wk-session-pulse-tag-outline`，`DeliverablesTab` 使用 `variant="compact"` 与冲突 `title`）。
- 绿：`pnpm -s exec vitest run tests/client/ui/client-css.spec.ts tests/client/ux/session-chrome.spec.ts tests/client/tabs/deliverables-tab-states.spec.ts` 30/30 通过（3 files passed: 20 + 2 + 8），`pnpm typecheck` / `pnpm lint` / `pnpm dup` 均通过。
- 提交：commit 690360ad
