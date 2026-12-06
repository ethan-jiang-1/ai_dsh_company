---
status: 已修
severity: P1
opened: 2026-12-07
---

# BUG-590：窄分栏子会话中 `CompanyTurnTailCard` 被挤压成一字一行竖排乱码

> 严重级别：P1（重要）｜发现：2026-12-07｜状态：已修｜审查：agent（`419ea5ef` 两轮独立只读盲审 APPROVE，0 blocker）
>
> **留痕**：commit `b0114c90`（`CompanyTurnTailCard` 增加容器查询与按钮 `white-space: nowrap` 防窄分栏竖排挤压）

## 症状

在 `1024×800` 或双分栏右栏通过「推门直聊 ↗」打开高管子会话（如 CMO 子会话，窗格宽约 `180–260px`）时，子会话回合尾的 `CompanyTurnTailCard`（`.wk-turn-tail`）严重挤压变形：
- 标题与按钮被逐字折成竖排一字一行（`本/轮/推/进/：/4/项/协/作/已/完/成`、`查/看/作/战/室`、`看/档/案/室`），完全不可读且拉高垂直占位。

## 运行面

`packages/company-pack/src/client/ui/styles.ts`（第 1522-1586 行 `.wk-turn-tail*` 样式与窄容器响应规则）。零改动 `vendor/dsh/`。

## 复现

```sh
pnpm exec vitest run tests/client/ui/client-css.spec.ts
```

并在真浏览器 `1024×800` 对 `委派 CMO 起草 MRD 并评审` 在右栏分屏打开 `档案室` + `CMO 子会话`（截图 `09-bug569-narrow-5tabs.png`），观察 `.wk-turn-tail` 内文本与按钮被挤成单字竖排。

## 根因与证据

`packages/company-pack/src/client/ui/styles.ts:1534-1586`：
1. `.wk-turn-tail-main` 写死 `flex: 1 1 220px` 且 `.wk-turn-tail-tile` 固定占 `40px + 10px gap`，在 `180–240px` 窄分栏里 `.wk-turn-tail-copy` 仅剩几十像素，标题被挤成一字一行；
2. `.wk-turn-tail-actions` 缺少 `flex-wrap: wrap` 与 `min-width: 0`，且内部按钮缺少 `white-space: nowrap`（或合理换行），导致两个按钮并排互挤，每个汉字单独换行。

## 失败类与同类排查

- 失败类：#9 client UI / 窄分栏容器几何与按钮防挤（`tests/failure-classes.md`）。
- 同类排查：检查 `.wk-turn-tail`（常规态 + `.wk-turn-tail-compact` 紧凑态）与 `.wk-turn-tail-actions`，确认只需以纯容器查询（`container-type: inline-size`）与弹性换行即可在不影响宽屏 R16 视觉的前提下彻底修复所有窄分栏。

## 修复方案与范围

- 为 `.wk-turn-tail` 加上 `container-type: inline-size; min-width: 0; box-sizing: border-box;`；
- `.wk-turn-tail-main` 改为 `flex: 1 1 160px; min-width: 0;`，`.wk-turn-tail-actions` 加上 `flex-wrap: wrap; min-width: 0;` 且 `.wk-turn-tail-actions button { white-space: nowrap; }`；
- 新增 `@container (max-width: 280px)` 规则：在极窄分栏（如双分栏子会话）下自动隐藏 40px 装饰瓦片 `.wk-turn-tail-tile`（把 50px 水平空间还给正文）、收紧内边距为 `8px 10px`、纵向紧凑排布 `.wk-turn-tail`，杜绝一字一行竖排。
- 补充 `BUG-590` 单测（先红后绿）。

## 已修判定

- 新增 `BUG-590` CSS 契约单测验证 `.wk-turn-tail` 具备 `container-type: inline-size`、`.wk-turn-tail-actions` 具备 `flex-wrap: wrap` 与按钮 `white-space: nowrap` 及 `@container (max-width: 280px)` 窄栏规则；先红后绿；
- `pnpm exec vitest run tests/client/ui/client-css.spec.ts` 全绿；真浏览器 `1024×800` 双分栏子会话截图确认回合尾卡清晰可读零竖排。

## 修复证据

- 改动面：`packages/company-pack/src/client/ui/styles.ts`、`tests/client/ui/client-css.spec.ts`
- 红：改前实跑 `npx vitest run tests/client/ui/settings-narrow-layout.spec.ts tests/client/ui/client-css.spec.ts tests/client/wiring/dock-tab-strip-in-view.spec.ts tests/client/cultivation/cultivation-board.spec.ts` → 5 failed（`BUG-590`：`.wk-turn-tail` 缺容器查询与按钮不换行约束，在窄分栏压成一字一行）
- 绿：补 `.wk-turn-tail` `container-type: inline-size`、`white-space: nowrap` 与 `@container (max-width: 280px)` 纵向堆叠后复跑 `npx vitest run tests/client/ui/settings-narrow-layout.spec.ts tests/client/ui/client-css.spec.ts tests/client/wiring/dock-tab-strip-in-view.spec.ts tests/client/cultivation/cultivation-board.spec.ts` → 84/84 PASS；真浏览器 1024px 实测按钮单行 `82×28`/`80×28`
- 提交：commit b0114c90
