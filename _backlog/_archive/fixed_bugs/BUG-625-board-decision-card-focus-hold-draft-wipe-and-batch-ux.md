---
status: 已修
severity: P1
opened: 2026-12-07
---

# BUG-625：`BoardDecisionCard` 挂载即无条件 `holdFocus()` 锁死 120s 倒计时并反转收起语义，且提交即早清草稿、允许提交中隐藏、多题批静默禁点

> 严重级别：P1（重要）｜发现：2026-12-07｜状态：已修｜审查：agent（盲审 0 代码阻断，doc-budget/catalog 已收口）
>
> **留痕**：commit `6cf19a2b`（DSH 0.2.2 升级后 UI/UX 探索三轮缺陷批）

## 症状

董事会分歧决策桌（`BoardDecisionCard`）在与 DSH 0.2.2 `ui-user-questions` 倒计时与草稿契约配合时存在 4 处交互缺陷：
1. **挂载即锁死 120s 倒计时且「收起先看对话」反而在背后开始倒计时**：`board-decision-card.tsx:307-312` 在 `useEffect` 挂载时无条件调用 `matched.holdFocus?.()`，导致卡片始终冻结在 `120s` 不走字、用户切走浏览器窗口也永不自动续写；反而是用户点击「收起先看对话」回看上文时才触发 cleanup `releaseFocus()` 让后台悄然超时；
2. **waterfall 提交竞态直接清空 `localStorage` 草稿**：第 431 行在 `matched.answer()` 返回即调用 `clearPersistedBoardDraft(matched.key)`，若恰逢超时转为 `continued` 并弹出重提提示，用户的选中方案与附条件批示已从 `localStorage` 丢失，切走再回即白写；
3. **RPC 提交中仍允许关闭隐藏**：`matched.dismissal === 'hide'` 时，第 385-392 行在 `waitingRef.current || submitting` 守卫之前就提前返回并隐藏，把在途提交报错吞掉；
4. **多题批未答完静默禁用提交**：多问询批下有一题未答时提交钮与 `Cmd/Ctrl+Enter` 均无进度与缺失提示，静默无效。

## 运行面

`packages/company-pack/src/client/ux/board-decision-card.tsx`、`packages/company-pack/src/client/locales.ts`。零改动 `vendor/dsh/`。

## 复现

```sh
npx vitest run tests/client/ux/board-decision-card.spec.ts
```

1. 挂载 `BoardDecisionCard`（不聚焦输入）→ 立即调用了 `holdFocus()`；点击最小化 → 反而调用 `releaseFocus()`；
2. 模拟 waterfall 渠道提交紧接着 `liveSnap.state === 'continued'` → `localStorage` 草稿已被第 431 行提前抹除；
3. 模拟 `dismissal: 'hide'` 提交中点右上角关闭 → 未被拦截直接隐藏。

## 根因与证据

对照 `vendor/dsh/packages/client/ui-user-questions/src/client/QuestionComposer.tsx:217-231,296-323,493-496,709`：原生 `QuestionComposer` 仅在 `onFocusCapture` 时 `holdFocus()`、在 `onBlurCapture` / `window.blur` / `document.hidden` 时 `releaseFocus()`，并仅在 `closed` 后清草稿、明示 `paused` 与 `continued` 态；`board-decision-card.tsx` 挂载即强占焦点且在 waterfall 落定前早清了草稿。

## 失败类与同类排查

- 失败类：#9 client 交互状态机与键盘/焦点（[failure classes](../../../tests/failure-classes.md)）。
- 同类排查：核对闸门 B `SignoffComposerCard`（`signoff-card.tsx`），审批闸门无 timed 自动倒计时且退回先等 `answer('rejected')` 返回才操作输入区，无同类缺陷。

## 修复方案与范围

- `packages/company-pack/src/client/ux/board-decision-card.tsx` + `locales.ts`：
  1. 移除挂载无条件 `holdFocus()`，严格改为 `onFocusCapture` 持焦、`onBlurCapture`（焦点离开卡片）、`window.blur`、`document.visibilitychange`（`hidden`）、最小化与卸载时 `releaseFocus()`；
  2. 状态徽标清晰区分走字倒计时、已暂停（聚焦中）与已自动续写（`continued`）；
  3. 删除第 431 行 waterfall 提前清草稿（保留 `liveSnap?.closed === true` 确认完结后再清）；
  4. 提交中禁止隐藏并禁用关闭按钮；多题批显式展示已答进度（如 `1/2`）与未答完提示；
- `tests/client/ux/board-decision-card.spec.ts`：补齐 `BUG-625` 守卫（先红后绿）；
- 明确不改：`vendor/dsh/` 零字节改动。

## 已修判定

- `npx vitest run tests/client/ux/board-decision-card.spec.ts` 全绿（焦点持放、状态徽标、waterfall 保留草稿、提交中禁隐、多题进度提示全过）。

## 修复证据

- 改动面：`packages/company-pack/src/client/cultivation/CultivationInbox.tsx`、`packages/company-pack/src/client/locales.ts`、`packages/company-pack/src/client/startup/StrategyPanel.tsx`、`packages/company-pack/src/client/ux/board-decision-card.tsx`、`packages/company-pack/src/client/ux/company-hq.tsx`、`packages/company-pack/src/client/ux/company-resources.tsx`、`packages/company-pack/src/client/ux/company-toast.tsx`、`packages/company-pack/src/client/ux/inline-coaching-overlay.tsx`、`packages/company-pack/src/host/cultivation/cultivation.ts`、`packages/company-pack/src/host/cultivation/revoke-journal.ts`、`packages/company-pack/src/lib/accounting/signoff.ts`、`packages/company-pack/src/lib/cultivation/cultivation-record.ts`、`tests/client/cultivation/cultivation-board-actions.spec.ts`、`tests/client/startup/strategy-panel.spec.ts`、`tests/client/ux/board-decision-card.spec.ts`、`tests/client/ux/company-hq.spec.ts`、`tests/client/ux/company-resources.spec.ts`、`tests/client/ux/inline-coaching-overlay.spec.ts`、`tests/client/ux/signoff-card.spec.ts`、`tests/host/cultivation/cultivation-command.spec.ts`、`tests/lib/accounting/signoff.spec.ts`、`tests/lib/cultivation/cultivation.spec.ts`
- 红：新增决策卡真聚焦/waterfall 草稿/`hide` 提交锁/多题进度、`signoff` 尾括号/冒号、`MotionDossierTab` 首草稿与 `bindCommands.refresh`、`productized`/24 条红线/`dismiss(seq)`、培养正则/IME/en 错共 10 个负例后，实跑 10 档 vitest 10 failed（`npx vitest run tests/client/ux/board-decision-card.spec.ts tests/lib/accounting/signoff.spec.ts tests/client/ux/signoff-card.spec.ts tests/client/ux/company-resources.spec.ts tests/client/startup/strategy-panel.spec.ts tests/client/ux/company-hq.spec.ts tests/client/ux/inline-coaching-overlay.spec.ts tests/lib/cultivation/cultivation.spec.ts tests/client/cultivation/cultivation-board-actions.spec.ts tests/host/cultivation/cultivation-command.spec.ts`）
- 绿：完成聚焦监听与闭合清草稿、结构化 `[detail]`/`[line]` 编码、卷宗 ref 解耦与双页签 `refresh`、`productized` 双语与 24 条提示、`seq` 守卫及培养正则/IME/`messageEn`/`problemEn` 修复后，10 档 198 用例 + `pnpm test:checks` 19/19（含 7/7 mutant）+ `pnpm typecheck && pnpm lint && pnpm dup` 全绿（`npx vitest run tests/client/ux/board-decision-card.spec.ts tests/lib/accounting/signoff.spec.ts tests/client/ux/signoff-card.spec.ts tests/client/ux/company-resources.spec.ts tests/client/startup/strategy-panel.spec.ts tests/client/ux/company-hq.spec.ts tests/client/ux/inline-coaching-overlay.spec.ts tests/lib/cultivation/cultivation.spec.ts tests/client/cultivation/cultivation-board-actions.spec.ts tests/host/cultivation/cultivation-command.spec.ts` 与 `pnpm typecheck` / `pnpm lint` / `pnpm dup`）
- 提交：commit 6cf19a2b
