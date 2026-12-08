---
status: 已修
severity: P1
opened: 2026-12-08
---

# BUG-632：`styles.ts` → 真实 `.css` 迁移时 CSS 转义未降档，作战室与规则弹窗的折叠头前露出字面量 `\25B8`

> 严重级别：P1（用户可见的产品面文字污染，两处界面）｜发现：2026-12-08｜状态：已修｜审查：agent — 回归守卫 + 车道实跑
>
> **场景**：TS 对齐第 2 阶段把 3,374 行 `styles.ts`（CSS-in-JS 模板串）拆成 `global.css` + 29 份 `*.module.css`。

> **留痕**：commit `d76e6c2f`（TS 对齐后探索工具链与 CSS 迁移缺陷批）

## 症状

1. **作战室**：右栏滚到底，`任务拆解、委派依赖与协作动态` 折叠头的前置三角图标位置显示成**字面文本 `\25B8`**（应为 `▸`）。
2. **一句话立规矩弹窗**（HQ「立规矩」/`/cultivation enact`）：展开「补充具体做法或案例背景（可选）」前同样显示字面 `\25B8`。

真页面取证：`runtime/tmp/explore/shots/16-ops-entry.png` 底部（`\25B8 任务拆解、委派依赖与协作动态`）与 `shots/61-coaching-390x844.png` 中部。

## 运行面

`packages/company-pack/src/client/contract/primitives.module.css`（`.wk-ops-details-summary::before`）。

## 复现

```sh
npx vitest run tests/client/ui/client-css.spec.ts
```

1. 打开任一公司会话 → 右栏「作战室」→ 滚到「任务拆解、委派依赖与协作动态」；
2. 或 HQ →任一高管「立规矩」→ 展开「补充具体做法或案例背景（可选）」。

## 根因与证据

旧 `styles.ts` 里 CSS 活在 JS 模板串中，反斜杠要写两档才能成为 CSS 的一档：

```ts
// 0fb44615:packages/company-pack/src/client/ui/styles.ts:2702
content: '\\25B8';   // JS 求值 → CSS 收到 '\25B8'
```

迁移成真实 `.css` 后原样抄成 `content: '\\25B8'`（`primitives.module.css:175`），CSS 解析为「转义反斜杠 + 文本 `25B8`」⇒ 原样渲染。

`grep -rn '\\\\' --include=*.css packages/company-pack/src/client` 全仓仅此一处，确认属单点迁移残留。

## 失败类与同类排查

- 失败类：#2 client UI/CSS 契约（JS→CSS 迁移的转义语义）。
- 同类排查：全量 `*.module.css`/`global.css` 双反斜杠扫描仅此一处；CSS 转义出现在别处时（`\\A`/`\\2014`）同一守卫会拦。

## 修复方案与范围

1. `primitives.module.css`：`content: '\\25B8'` → `content: '\25B8'`。
2. `tests/client/ui/client-css.spec.ts`：新增守卫「真实 `.css` 文件里不出现 JS 模板串时代的双反斜杠转义」，报红时点名 `file:line` + 该行原文。

零 `vendor/dsh/` 改动。

## 已修判定

- 真浏览器里作战室与规则弹窗的折叠头前置图标回到 `▸`（不再出现 `\25B8` 文本）；
- `npx vitest run tests/client/ui/client-css.spec.ts` 全绿；把该行改回 `\\25B8` 时新守卫立即红（prove-it-red 已跑）。

## 修复证据

- 改动面：`packages/company-pack/src/client/contract/primitives.module.css`、`tests/client/ui/client-css.spec.ts`
- 红：`npx vitest run tests/client/ui/client-css.spec.ts`
- 绿：`npx vitest run tests/client/ui/client-css.spec.ts`
- 提交：commit d76e6c2f

红 = 把该行改回 `\\25B8` 后新守卫报 `offenders` 非空（实跑见本轮记录）；绿 = 全档 38/38 通过。'
