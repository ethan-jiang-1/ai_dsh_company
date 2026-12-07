---
status: 已修
severity: P1
opened: 2026-12-07
---

# BUG-609：浅色主题下 `MotionDossierTab` 预览正文、`DeliverablesTab` 元信息、`DelegationCard` 状态与多处公司可读文本低于 WCAG AA 4.5:1 对比度

> 严重级别：P1（重要）｜发现：2026-12-07｜状态：已修｜审查：agent（`4b344850` 三轮独立只读盲审 APPROVE，0 blocker）
>
> **留痕**：commit `01319ad8`（DSH 0.2.2 升级后 UI/UX 探索二轮缺陷修复）

## 症状

在真浏览器浅色（Light）主题下实测文本对比度发现大面积低于 WCAG AA 普通正文 4.5:1 门槛（实测均为 **3.71:1**，`rgb(129, 133, 140)` 叠在 `#ffffff` 上）：
1. `MotionDossierTab`（动议卷宗）与 `DeliverablesTab`（成品库预览）的 Markdown 正文区因传入 `<MarkdownText variant="compact">` 继承了上游 `MarkdownText.module.css:355` 的 `--dsw-alias-label-tertiary`（3.71:1），整篇主文档正文呈低对比浅灰；
2. `styles.ts` 中 18 处面向阅读的文本类（`.wk-deliverable-meta`、`.wk-delegation-state`、`.wk-column-count`、`.wk-card-id`、`.wk-cell-id`、`.wk-task-list-head`、`.wk-diag-details`、`.wk-signoff-label`、`.wk-signoff-details-toggle`、`.wk-guide-section-title`、`.wk-guide-actions-label`、`.wk-cult-view-eyebrow`、`.wk-cultivation-commands > summary`、`.wk-row-head`、`.wk-preset-settings-empty`、`.wk-decision-hint` 等）将 `--dsw-alias-label-tertiary`（3.71:1，仅够非文本图形 3:1）用于可读文字；
3. `[data-company-turn-tail]` 元信息与紧凑条中部分灰字在浅色下对比度偏低。

## 运行面

`packages/company-pack/src/client/ui/styles.ts`。零改动 `vendor/dsh/`。

## 复现

```sh
npx vitest run tests/client/ui/styles-contrast.spec.ts
```

1. 在真浏览器浅色模式打开动议会话、档案室交付物与动议卷宗预览，对 `.wk-resource-preview`、`.wk-deliverable-meta`、`.wk-delegation-state` 测量 WCAG 对比度 → 全部为 `3.71:1 < 4.5:1`；
2. 检查 `COMPANY_STYLE_TEXT` 中文本 `color:` 规则 → 18 处可读文本规则使用了 `--dsw-alias-label-tertiary` 且 `.wk-resource-preview` / 预览容器未将 `compact` Markdown 文本提权至 `--dsw-alias-label-primary`。

## 根因与证据

1. 上游 `vendor/dsh/packages/client/ui-primitives/src/markdown/MarkdownText.module.css:351-355` 中 `.compact` 专为思考折叠块设计，设置 `color: var(--dsw-alias-label-tertiary)`（Light 下 `3.71:1`），而 `company-resources.tsx:801` 与 `DeliverablesTab.tsx:329` 用它渲染成品与动议正文预览；
2. `packages/company-pack/src/client/ui/styles.ts` 注释（第 705 行）本身已记录 `--dsw-alias-label-tertiary` 在 Light 下仅为 `3.71:1`，但误将该非文本图形级令牌用于 18 处可读小字号文本的 `color:` 属性（而 `--dsw-alias-label-secondary` 在 Light/Dark 双主题下均满足 WCAG AA `>= 4.5:1`）。

## 失败类与同类排查

- 失败类：#9 client UI / 双主题视觉无障碍（WCAG AA）（[failure classes](../../../tests/failure-classes.md)）。
- 同类排查：全局扫描 `packages/company-pack/src/client/ui/styles.ts` 中所有 `label-tertiary` 出现点（22 处），区分**非文本图形**（SVG 边/箭头 `stroke`/`fill` 2 处，WCAG 1.4.11 阈值 3:1，保留）与**可读文本 `color:`**（全部升级为 `--dsw-alias-label-secondary`），并为 Markdown 成品正文预览显式覆写为 `--dsw-alias-label-primary`；补静态/单测对比度守卫防回流。

## 修复方案与范围

- `styles.ts`：
  1. 将全部可读文本规则的 `color: var(--dsw-alias-label-tertiary)` 升级为 `color: var(--dsw-alias-label-secondary)`（保留 `.wk-edge` 与 `.wk-arrow-tip-wait` 两处 SVG 图形连线/箭头）；
  2. 为 `.wk-resource-preview [data-markdown-variant='compact']` 与 `.wk-hover-preview [data-markdown-variant='compact']`（以及 `.wk-resource-preview` 容器自身）声明 `color: var(--dsw-alias-label-primary)`，保证成品与动议卷宗 Markdown 正文预览在 Light/Dark 下均达到正文高对比度；
- 新增 `tests/client/ui/styles-contrast.spec.ts`（`BUG-609` 守卫）：扫描 `COMPANY_STYLE_TEXT` 断言零 `color: var(--dsw-alias-label-tertiary)` 文本规则且 Markdown 预览容器显式提升正文对比度（先红后绿）；同时在真浏览器 Light + Dark 双主题复测验证零对比度违规。
- 明确不改：`vendor/dsh/` 零字节改动。

## 已修判定

- 新增 `BUG-609` 守卫用例验证 `COMPANY_STYLE_TEXT` 不再将 `--dsw-alias-label-tertiary` 用于 `color:` 可读文本且覆写成品/卷宗 Markdown 预览正文为 `--dsw-alias-label-primary`；先红后绿；
- `npx vitest run tests/client/ui/styles-contrast.spec.ts` 全绿，且真浏览器 Light 模式下动议卷宗预览正文、交付物元信息与委派卡片状态实测对比度全部 `>= 4.5:1`。

## 修复证据

- 改动面：`packages/company-pack/src/client/ui/styles.ts`、`tests/client/ui/styles-contrast.spec.ts`
- 红：`COMPANY_STYLE_TEXT` 可读文本使用 `--dsw-alias-label-tertiary`（3.71:1）且未提升 compact 预览正文对比度（1 failed），实跑 `npx vitest run tests/client/ui/styles-contrast.spec.ts` 失败
- 绿：全部可读文本升至 `--dsw-alias-label-secondary`、`.wk-resource-preview`/`.wk-hover-preview` compact 预览升至 `--dsw-alias-label-primary`（1/1 PASS，Chromium 双主题实测 `contrastIssues: []`），实跑 `npx vitest run tests/client/ui/styles-contrast.spec.ts` 全绿
- 提交：commit 01319ad8
