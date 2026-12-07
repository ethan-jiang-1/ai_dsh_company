---
status: 已修
severity: P1
opened: 2026-12-07
---

# BUG-626：`parseSignoffReason` 误将无 `detail` 摘要末尾括号剥入折叠 `<details>` 且首冒号劈裂含冒号签字线，导致审批面板漏掉关键红线数字

> 严重级别：P1（重要）｜发现：2026-12-07｜状态：已修｜审查：agent（盲审 0 代码阻断，doc-budget/catalog 已收口）
>
> **留痕**：commit `6cf19a2b`（DSH 0.2.2 升级后 UI/UX 探索三轮缺陷批）

## 症状

调用 `request_signoff` 时若省略 `detail`、而 `summary` 自然以括号收尾（如 `"批准 8.8 折年付方案（毛利率 22%，低于 25% 红线）"` 或 `"Approve 12% discount (22% margin vs 25% floor)"`），`signoffReason()` 把它拼成纯首行文本，随后 `parseSignoffReason()` 误把末尾括号当成 `detail` 抽走，导致 `SignoffComposerCard` 主视图上的摘要只剩前半句，**「毛利率 22%，低于 25% 红线」关键数字被藏进默认折叠的「展开补充上下文」里面**，而对话流 `SignoffToolView` 却展示完整原文、两处摘要不一致；若 `line` 自身带冒号（如 `"红线：毛利底线"`），还会从第一个冒号被劈裂污染 `summary` 与退回预填词。

## 运行面

`packages/company-pack/src/lib/accounting/signoff.ts`。零改动 `vendor/dsh/`。

## 复现

```sh
npx vitest run tests/lib/accounting/signoff.spec.ts tests/client/ux/signoff-card.spec.ts
```

执行 `parseSignoffReason(signoffReason({ line: '折扣线双签', summary: '批准 8.8 折（毛利率 22%）' }))`：当前返回的 `summary` 被截成 `'批准 8.8 折'`，`'毛利率 22%'` 掉入 `detail`。

## 根因与证据

`signoff.ts:52,126-131` 早已定义 `[detail] ` 结构化前缀并在解析侧支持它，但 `signoffReason()`（`signoff.ts:84-87`）仍只用首行末尾括号 `（detail）`/`(detail)` 拼接，且 `parseSignoffReason()` 对末尾成对括号与首冒号做无歧义性剥离。

## 失败类与同类排查

- 失败类：#1 纯逻辑/往返编解码失配（[failure classes](../../../tests/failure-classes.md)）。
- 同类排查：`tests/lib/accounting/signoff.spec.ts` 与 `tests/checks/src-lib-mutation.test.mjs:39-40` 守住了普通无括号摘要的 `折扣线双签：…（…）` / `Margin line: … (…)` 格式，因此普通输入必须严格保持原输出，仅对 `summary` 以 `)`/`）` 结尾或 `line` 含冒号的歧义输入启用无损结构化 `[detail] ` / `[line] ` 编码。

## 修复方案与范围

- `packages/company-pack/src/lib/accounting/signoff.ts`：
  1. 普通输入（`summary` 不以 `)`/`）` 结尾且 `line` 不含 `：`/`: `）输出 100% 不变；
  2. 当 `summary` 以 `)`/`）` 结尾时，通过显式结构行 `[detail] <detail>`（无 `detail` 时写空 `[detail] `）输出，`parseSignoffReason` 遇到 `[detail]` 结构标记时不再对首行剥末尾括号；
  3. 当 `line` 含 `：`/`: ` 时用结构化前缀无损编码/还原；
- `tests/lib/accounting/signoff.spec.ts` & `tests/client/ux/signoff-card.spec.ts`：新增 `BUG-626` 往返与卡片渲染测试（先红后绿），并验证 `pnpm test:checks` 变异测试全绿；
- 明确不改：`vendor/dsh/` 零字节改动。

## 已修判定

- `npx vitest run tests/lib/accounting/signoff.spec.ts tests/client/ux/signoff-card.spec.ts` 与 `pnpm test:checks` 全绿（末尾括号摘要完整留在 `summary` 不掉入折叠区，常规单测与变异基线零回归）。

## 修复证据

- 改动面：`packages/company-pack/src/client/cultivation/CultivationInbox.tsx`、`packages/company-pack/src/client/locales.ts`、`packages/company-pack/src/client/startup/StrategyPanel.tsx`、`packages/company-pack/src/client/ux/board-decision-card.tsx`、`packages/company-pack/src/client/ux/company-hq.tsx`、`packages/company-pack/src/client/ux/company-resources.tsx`、`packages/company-pack/src/client/ux/company-toast.tsx`、`packages/company-pack/src/client/ux/inline-coaching-overlay.tsx`、`packages/company-pack/src/host/cultivation/cultivation.ts`、`packages/company-pack/src/host/cultivation/revoke-journal.ts`、`packages/company-pack/src/lib/accounting/signoff.ts`、`packages/company-pack/src/lib/cultivation/cultivation-record.ts`、`tests/client/cultivation/cultivation-board-actions.spec.ts`、`tests/client/startup/strategy-panel.spec.ts`、`tests/client/ux/board-decision-card.spec.ts`、`tests/client/ux/company-hq.spec.ts`、`tests/client/ux/company-resources.spec.ts`、`tests/client/ux/inline-coaching-overlay.spec.ts`、`tests/client/ux/signoff-card.spec.ts`、`tests/host/cultivation/cultivation-command.spec.ts`、`tests/lib/accounting/signoff.spec.ts`、`tests/lib/cultivation/cultivation.spec.ts`
- 红：新增决策卡真聚焦/waterfall 草稿/`hide` 提交锁/多题进度、`signoff` 尾括号/冒号、`MotionDossierTab` 首草稿与 `bindCommands.refresh`、`productized`/24 条红线/`dismiss(seq)`、培养正则/IME/en 错共 10 个负例后，实跑 10 档 vitest 10 failed（`npx vitest run tests/client/ux/board-decision-card.spec.ts tests/lib/accounting/signoff.spec.ts tests/client/ux/signoff-card.spec.ts tests/client/ux/company-resources.spec.ts tests/client/startup/strategy-panel.spec.ts tests/client/ux/company-hq.spec.ts tests/client/ux/inline-coaching-overlay.spec.ts tests/lib/cultivation/cultivation.spec.ts tests/client/cultivation/cultivation-board-actions.spec.ts tests/host/cultivation/cultivation-command.spec.ts`）
- 绿：完成聚焦监听与闭合清草稿、结构化 `[detail]`/`[line]` 编码、卷宗 ref 解耦与双页签 `refresh`、`productized` 双语与 24 条提示、`seq` 守卫及培养正则/IME/`messageEn`/`problemEn` 修复后，10 档 198 用例 + `pnpm test:checks` 19/19（含 7/7 mutant）+ `pnpm typecheck && pnpm lint && pnpm dup` 全绿（`npx vitest run tests/client/ux/board-decision-card.spec.ts tests/lib/accounting/signoff.spec.ts tests/client/ux/signoff-card.spec.ts tests/client/ux/company-resources.spec.ts tests/client/startup/strategy-panel.spec.ts tests/client/ux/company-hq.spec.ts tests/client/ux/inline-coaching-overlay.spec.ts tests/lib/cultivation/cultivation.spec.ts tests/client/cultivation/cultivation-board-actions.spec.ts tests/host/cultivation/cultivation-command.spec.ts` 与 `pnpm typecheck` / `pnpm lint` / `pnpm dup`）
- 提交：commit 6cf19a2b
