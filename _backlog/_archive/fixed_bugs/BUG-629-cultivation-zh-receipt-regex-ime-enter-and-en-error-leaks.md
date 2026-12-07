---
status: 已修
severity: P1
opened: 2026-12-07
---

# BUG-629：培养链路 3 处中英/输入法/解析契约断裂（中文回执正则吞句致「刚记下」失效、`CultivationInbox` IME 选词回车误提交、英文模式下两条宿主错漏中文）

> 严重级别：P1（重要）｜发现：2026-12-07｜状态：已修｜审查：agent（盲审 0 代码阻断，doc-budget/catalog 已收口）
>
> **留痕**：commit `6cf19a2b`（DSH 0.2.2 升级后 UI/UX 探索三轮缺陷批）

## 症状

1. **中文界面提交培养记录后「刚记下（justSaved）」高亮永久不亮**：Host 中文回执（`cultivation.ts:603`）输出 `已提交培养记录 <id>（纠正，待你采纳）。培养页可查收件箱。`，`id` 后紧贴全角 `（` 无空格；`extractSubmittedRecordId()`（`cultivation-record.ts:25`）使用 `\S+` 把整句中文都吞进 `id`，导致永远匹配不到 `record.id`；
2. **`CultivationInbox` 拒绝输入法（IME）选词按回车直接误提交**：`CultivationInbox.tsx:279-290` 未校验 `!event.nativeEvent.isComposing && event.keyCode !== 229`，中文输入法按回车确认拼音候选字时立刻触发 `/cultivation reject` 提交残缺文本或误报错；
3. **英文界面下两处 `/cultivation` Host 报错泄漏中文原文**：
   - `unsafeCultivationErrorText`（`cultivation.ts:345-349`）在英文模板中误插值中文 `error.message` 而非 `error.messageEn`；
   - `recoverPendingRevoke()`（`revoke-journal.ts:95-122`）仅返回中文 `problem` 串，导致 `commandRevoke` 英文回执直接拼出 `An unfinished revoke must be handled first (revoke 恢复日志损坏，未自动处理)...`。

## 运行面

`packages/company-pack/src/lib/cultivation/cultivation-record.ts`、`packages/company-pack/src/client/cultivation/CultivationInbox.tsx`、`packages/company-pack/src/host/cultivation/cultivation.ts`、`packages/company-pack/src/host/cultivation/revoke-journal.ts`。零改动 `vendor/dsh/`。

## 复现

```sh
npx vitest run tests/client/cultivation/cultivation-board.spec.ts tests/host/cultivation/cultivation-command.spec.ts
```

1. 调用 `extractSubmittedRecordId('已提交培养记录 20261207-050214-ab12（纠正，待你采纳）。培养页可查收件箱。')` → 返回含中文整句而非 `'20261207-050214-ab12'`；
2. 在 `CultivationInbox` 拒绝输入框派发 `isComposing: true` 的 `Enter` 按键 → 立即触发拒绝提交；
3. 在 `lang: 'en'` 下向 `/cultivation` 触发不安全路径或损坏 `.pending-revoke.json` → 回执包含中文字符。

## 根因与证据

1. `cultivation-record.ts:25` 的 `SUBMITTED_RECORD_ID_RE` 用 `\S+` 未在全角 `（` / 句号处截断；
2. `CultivationInbox.tsx:280` 漏写 `isComposing` 守卫（对照 `company-hq.tsx:1810`、`StrategyPanel.tsx:173`、`inline-coaching-overlay.tsx:266` 均已守卫）；
3. `cultivation.ts:348` 错用 `error.message` 且 `revoke-journal.ts` 未给 `problem` 配 `problemEn`。

## 失败类与同类排查

- 失败类：#1 解析契约 + #9 中文 IME 交互 + #5 英文零中文契约（[failure classes](../../../tests/failure-classes.md)）。
- 同类排查：全局检查 `cultivation.ts` 全部 `UnsafeCultivationPathError` 与 `revoke-journal` 插值点，其余 6 处 `UnsafeCompanyPathError` 已用 `error.messageEn`，仅上述 2 处泄漏中文；全局检查 `client/` 内 `event.key === 'Enter'` 处理，余处已守 `isComposing`。

## 修复方案与范围

- `cultivation-record.ts:25`：收紧正则捕获组为 `[^\s（(。.,，；;]+`；
- `CultivationInbox.tsx:280`：增加 `if (event.nativeEvent.isComposing || event.keyCode === 229) return`；
- `cultivation.ts:345-349,767-770` + `revoke-journal.ts:95-122`：`unsafeCultivationErrorText` 英文分支使用 `error.messageEn`，`recoverPendingRevoke()` 补齐 `problemEn` 字段并在 `commandRevoke` 英文分支消费 `recovered.problemEn`；
- 补齐 `lib`、`client`、`host` 三层 `BUG-629` 单测（先红后绿）；
- 明确不改：`vendor/dsh/` 零字节改动。

## 已修判定

- `npx vitest run tests/lib/cultivation/ tests/client/cultivation/cultivation-board.spec.ts tests/host/cultivation/cultivation-command.spec.ts` 全绿（中文回执精确抽出 ID、IME Enter 不误提交、英文两条错误回执零中文字符）。

## 修复证据

- 改动面：`packages/company-pack/src/client/cultivation/CultivationInbox.tsx`、`packages/company-pack/src/client/locales.ts`、`packages/company-pack/src/client/startup/StrategyPanel.tsx`、`packages/company-pack/src/client/ux/board-decision-card.tsx`、`packages/company-pack/src/client/ux/company-hq.tsx`、`packages/company-pack/src/client/ux/company-resources.tsx`、`packages/company-pack/src/client/ux/company-toast.tsx`、`packages/company-pack/src/client/ux/inline-coaching-overlay.tsx`、`packages/company-pack/src/host/cultivation/cultivation.ts`、`packages/company-pack/src/host/cultivation/revoke-journal.ts`、`packages/company-pack/src/lib/accounting/signoff.ts`、`packages/company-pack/src/lib/cultivation/cultivation-record.ts`、`tests/client/cultivation/cultivation-board-actions.spec.ts`、`tests/client/startup/strategy-panel.spec.ts`、`tests/client/ux/board-decision-card.spec.ts`、`tests/client/ux/company-hq.spec.ts`、`tests/client/ux/company-resources.spec.ts`、`tests/client/ux/inline-coaching-overlay.spec.ts`、`tests/client/ux/signoff-card.spec.ts`、`tests/host/cultivation/cultivation-command.spec.ts`、`tests/lib/accounting/signoff.spec.ts`、`tests/lib/cultivation/cultivation.spec.ts`
- 红：新增决策卡真聚焦/waterfall 草稿/`hide` 提交锁/多题进度、`signoff` 尾括号/冒号、`MotionDossierTab` 首草稿与 `bindCommands.refresh`、`productized`/24 条红线/`dismiss(seq)`、培养正则/IME/en 错共 10 个负例后，实跑 10 档 vitest 10 failed（`npx vitest run tests/client/ux/board-decision-card.spec.ts tests/lib/accounting/signoff.spec.ts tests/client/ux/signoff-card.spec.ts tests/client/ux/company-resources.spec.ts tests/client/startup/strategy-panel.spec.ts tests/client/ux/company-hq.spec.ts tests/client/ux/inline-coaching-overlay.spec.ts tests/lib/cultivation/cultivation.spec.ts tests/client/cultivation/cultivation-board-actions.spec.ts tests/host/cultivation/cultivation-command.spec.ts`）
- 绿：完成聚焦监听与闭合清草稿、结构化 `[detail]`/`[line]` 编码、卷宗 ref 解耦与双页签 `refresh`、`productized` 双语与 24 条提示、`seq` 守卫及培养正则/IME/`messageEn`/`problemEn` 修复后，10 档 198 用例 + `pnpm test:checks` 19/19（含 7/7 mutant）+ `pnpm typecheck && pnpm lint && pnpm dup` 全绿（`npx vitest run tests/client/ux/board-decision-card.spec.ts tests/lib/accounting/signoff.spec.ts tests/client/ux/signoff-card.spec.ts tests/client/ux/company-resources.spec.ts tests/client/startup/strategy-panel.spec.ts tests/client/ux/company-hq.spec.ts tests/client/ux/inline-coaching-overlay.spec.ts tests/lib/cultivation/cultivation.spec.ts tests/client/cultivation/cultivation-board-actions.spec.ts tests/host/cultivation/cultivation-command.spec.ts` 与 `pnpm typecheck` / `pnpm lint` / `pnpm dup`）
- 提交：commit 6cf19a2b
