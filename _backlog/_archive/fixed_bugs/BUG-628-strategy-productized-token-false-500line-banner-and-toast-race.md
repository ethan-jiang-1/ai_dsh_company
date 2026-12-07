---
status: 已修
severity: P1
opened: 2026-12-07
---

# BUG-628：策略界面裸露英文 `productized`、`policy-lines` 超 24 条却误报「前 500 行被截断」、`CompanyToastSource.dismiss()` 缺序号守卫误杀新提示

> 严重级别：P1（重要）｜发现：2026-12-07｜状态：已修｜审查：agent（盲审 0 代码阻断，doc-budget/catalog 已收口）
>
> **留痕**：commit `6cf19a2b`（DSH 0.2.2 升级后 UI/UX 探索三轮缺陷批）

## 症状

1. **项目策略下裸露英文机器码 `productized`**：Host `startup-store.ts:36,134` 把 `'productized'` 作为首个交付模式选项下发，但 `StrategyPanel.tsx:41-53` 映射表漏掉该项，导致 HQ 策略下拉选项、`StrategyButton` 胶囊（`策略：productized` / `Strategy: productized`）及 Tooltip 全部直接露出英文小写机器词；
2. **HQ 红线卡片把 24 条解析上限误报成 500 行截断**：当 `.dsh-company/kb/policy-lines.md` 短于 500 行（`eof === true`）但超过 24 条红线（`MAX_POLICY_LINES = 24`）时，HQ 底部却提示「只读取了前 500 行（文件更长）」；
3. **`CompanyToastSource.dismiss()` 无 `seq` 校对**：旧 Toast 淡出定时器或撤销点击在同帧调 `dismiss()` 会直接 `store.set(null)`，把刚弹出的新 Toast（含刚立规矩带「撤销」的 Toast）一并抹掉。

## 运行面

`packages/company-pack/src/client/startup/StrategyPanel.tsx`、`StrategyButton.tsx`、`packages/company-pack/src/client/ux/company-hq.tsx`、`company-toast.tsx`、`inline-coaching-overlay.tsx`、`locales.ts`。零改动 `vendor/dsh/`。

## 复现

```sh
npx vitest run tests/client/startup/strategy-panel.spec.ts tests/client/ux/company-hq.spec.ts tests/client/ux/inline-coaching-overlay.spec.ts
```

1. 真 Chromium 实测（`explore.mjs`）：26 条红线写入 `< 40` 行 `policy-lines.md` 后打开 HQ 底牌页，实测 `hqCharter: { hasFalse500Notice: true, policyItemCount: 24 }`；
2. 检查 `StrategyPanel.tsx:41-53` 缺 `'productized'`；检查 `company-toast.tsx:57-59` 无 `seq` 比对。

## 根因与证据

1. `StrategyPanel.tsx:41-53` 仅映射了 4 个目录型枚举（`business-software`/`hardware-software`/`project-services`/`managed-service`），漏掉隐式默认 `'productized'`；
2. `company-hq.tsx:973,1663-1667` 用布尔合并 `eof === false || parsedPolicy.truncated` 统一输出 500 行提示；
3. `company-toast.tsx:57-59,85` 的 `dismiss` 不接 `seq` 参数（对比 DSH `ui-settings-general:120` 按 `sequence` 关通知）。

## 失败类与同类排查

- 失败类：#9 client 文案映射、边界提示诚实性与 Toast 时序（[failure classes](../../../tests/failure-classes.md)）。
- 同类排查：全局核对 `STARTUP_OPTION_LABELS` 与 `content/`、`company-hq.tsx` 的 `READ_LIMIT` 横幅与 `company-toast.tsx` 消费者，全仓仅此三处缺口。

## 修复方案与范围

- `StrategyPanel.tsx`（及检查 `StrategyButton.tsx`）+ `locales.ts`：补齐 `'productized'` 中英双语人话标签（`标准产品化（默认）` / `Productized (default)`）；
- `company-hq.tsx` + `locales.ts`：拆分 `policyFileTruncated`（`eof === false` → 500 行提示）与 `policyItemsTruncated`（`parsedPolicy.truncated` → `hq.policy.itemsTruncated` 24 条提示）；
- `company-toast.tsx` + `inline-coaching-overlay.tsx`：`notify()` 返回 `seq`，`dismiss(expectedSeq?: number)` 仅在 `current?.seq === expectedSeq`（或未传 `expectedSeq` 手动全清时）清除，Overlay `onDone` 与「撤销」均传入对应 `seq`；
- 在 `tests/client/startup/strategy-panel.spec.ts`、`tests/client/ux/company-hq.spec.ts`、`tests/client/ux/inline-coaching-overlay.spec.ts`（或 `company-toast.spec.ts`）补 `BUG-628` 守卫（先红后绿）；
- 明确不改：`vendor/dsh/` 零字节改动。

## 已修判定

- `npx vitest run tests/client/startup/strategy-panel.spec.ts tests/client/ux/company-hq.spec.ts tests/client/ux/inline-coaching-overlay.spec.ts` 全绿（`productized` 人话翻译、26 条红线不报 500 行、旧 Toast `onDone` 不抹新 Toast）。

## 修复证据

- 改动面：`packages/company-pack/src/client/cultivation/CultivationInbox.tsx`、`packages/company-pack/src/client/locales.ts`、`packages/company-pack/src/client/startup/StrategyPanel.tsx`、`packages/company-pack/src/client/ux/board-decision-card.tsx`、`packages/company-pack/src/client/ux/company-hq.tsx`、`packages/company-pack/src/client/ux/company-resources.tsx`、`packages/company-pack/src/client/ux/company-toast.tsx`、`packages/company-pack/src/client/ux/inline-coaching-overlay.tsx`、`packages/company-pack/src/host/cultivation/cultivation.ts`、`packages/company-pack/src/host/cultivation/revoke-journal.ts`、`packages/company-pack/src/lib/accounting/signoff.ts`、`packages/company-pack/src/lib/cultivation/cultivation-record.ts`、`tests/client/cultivation/cultivation-board-actions.spec.ts`、`tests/client/startup/strategy-panel.spec.ts`、`tests/client/ux/board-decision-card.spec.ts`、`tests/client/ux/company-hq.spec.ts`、`tests/client/ux/company-resources.spec.ts`、`tests/client/ux/inline-coaching-overlay.spec.ts`、`tests/client/ux/signoff-card.spec.ts`、`tests/host/cultivation/cultivation-command.spec.ts`、`tests/lib/accounting/signoff.spec.ts`、`tests/lib/cultivation/cultivation.spec.ts`
- 红：新增决策卡真聚焦/waterfall 草稿/`hide` 提交锁/多题进度、`signoff` 尾括号/冒号、`MotionDossierTab` 首草稿与 `bindCommands.refresh`、`productized`/24 条红线/`dismiss(seq)`、培养正则/IME/en 错共 10 个负例后，实跑 10 档 vitest 10 failed（`npx vitest run tests/client/ux/board-decision-card.spec.ts tests/lib/accounting/signoff.spec.ts tests/client/ux/signoff-card.spec.ts tests/client/ux/company-resources.spec.ts tests/client/startup/strategy-panel.spec.ts tests/client/ux/company-hq.spec.ts tests/client/ux/inline-coaching-overlay.spec.ts tests/lib/cultivation/cultivation.spec.ts tests/client/cultivation/cultivation-board-actions.spec.ts tests/host/cultivation/cultivation-command.spec.ts`）
- 绿：完成聚焦监听与闭合清草稿、结构化 `[detail]`/`[line]` 编码、卷宗 ref 解耦与双页签 `refresh`、`productized` 双语与 24 条提示、`seq` 守卫及培养正则/IME/`messageEn`/`problemEn` 修复后，10 档 198 用例 + `pnpm test:checks` 19/19（含 7/7 mutant）+ `pnpm typecheck && pnpm lint && pnpm dup` 全绿（`npx vitest run tests/client/ux/board-decision-card.spec.ts tests/lib/accounting/signoff.spec.ts tests/client/ux/signoff-card.spec.ts tests/client/ux/company-resources.spec.ts tests/client/startup/strategy-panel.spec.ts tests/client/ux/company-hq.spec.ts tests/client/ux/inline-coaching-overlay.spec.ts tests/lib/cultivation/cultivation.spec.ts tests/client/cultivation/cultivation-board-actions.spec.ts tests/host/cultivation/cultivation-command.spec.ts` 与 `pnpm typecheck` / `pnpm lint` / `pnpm dup`）
- 提交：commit 6cf19a2b
