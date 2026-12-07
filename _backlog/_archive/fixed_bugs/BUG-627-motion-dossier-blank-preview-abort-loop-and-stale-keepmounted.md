---
status: 已修
severity: P1
opened: 2026-12-07
---

# BUG-627：`MotionDossierTab` 无终稿仅草稿时正文白屏、`draftCache` 依赖导致取消重发死循环、`keepMounted: true` 无法刷新过期卷宗

> 严重级别：P1（重要）｜发现：2026-12-07｜状态：已修｜审查：agent（盲审 0 代码阻断，doc-budget/catalog 已收口）
>
> **留痕**：commit `6cf19a2b`（DSH 0.2.2 升级后 UI/UX 探索三轮缺陷批）

## 症状

1. **有草稿无终稿时卷宗正文区完全空白**：从 `LedgerTab` 或 `RoleProfileTab` 打开尚在推进中、仅有 `drafts/*.md` 而 `finalPath === null` 的动议卷宗时，文档切换栏仍高亮选中「终稿」，但下方 `.wk-resource-preview` 渲染为 `null` 一片空白，也不自动切到第一份草稿；
2. **`draftCache` 状态作依赖导致切稿请求被自中断/失败 `ceo.md` 无限重发**：Preload `ceo.md` 与点击某位高管草稿的 `useEffect` 都把 `draftCache` 放进依赖数组，前者结算/失败写入或未写入缓存都会触发后者 cleanup `abort()` 并发起重复读取；若 `ceo.md` 读败且未写缓存占位，每次切稿都会重打失败的 `ceo.md` 请求；
3. **`keepMounted: true` 下卷宗与高管档案永久过期且不支持刷新**：两页签 `open` 生成器只产出一帧并结束，组件也未绑定 `tab.actions.bindCommands({ refresh })`，后续 `final.md` 落盘或首读瞬时报错后，`Cmd+R` / 刷新命令无响应，只能关掉重开。

## 运行面

`packages/company-pack/src/client/ux/company-resources.tsx`、`packages/company-pack/src/client/locales.ts`。零改动 `vendor/dsh/`。

## 复现

```sh
npx vitest run tests/client/ux/company-resources.spec.ts
```

1. 传入 `finalPath: null, finalPreview: null, drafts: [{ role: 'vp-eng', path: 'drafts/vp-eng.md' }]` 给 `MotionDossierTab` → 首屏正文区无内容且 `final` 呈选中态（真 Chromium `explore2.mjs` 打开 `wip-dossier` 实测 `activeSwitcher: ["终稿"], previewText: ""`）；
2. 点击草稿读取过程中完成或失败 `ceo.md` 预读 → 触发 `AbortController.abort()` 重发；
3. 检查 `MotionDossierTab` / `RoleProfileTab`：未注册 `tab.actions.bindCommands({ refresh })`。

## 根因与证据

1. `company-resources.tsx:351,740-747,795-808` 把 `activeDoc` 初始化写死为 `'final'`，无终稿分支缺回落或空态文案；
2. `company-resources.tsx:403-446` 将持续变更的 `draftCache` state 直接用作两个加载 `useEffect` 的依赖并在 `.catch` 吞掉占位写入；
3. `company-resources.tsx:1125-1345` 设了 `keepMounted: true` 却未调用 `tab.actions.bindCommands`（对比 `vendor/dsh/packages/client/ui-sidebar-right` `TextPreview.tsx:198`）。

## 失败类与同类排查

- 失败类：#9 client 异步效应、保活刷新与空白兜底（[failure classes](../../../tests/failure-classes.md)）。
- 同类排查：`DeliverablesTab` / `LedgerTab` 已自带手动刷新钮与 `useWorkspaceText` 定时器；仅 `company-resources.tsx` 下的 `MotionDossierTab` 与 `RoleProfileTab` 缺刷新命令与无终稿兜底。

## 修复方案与范围

- `packages/company-pack/src/client/ux/company-resources.tsx` + `locales.ts`：
  1. 当 `data.finalPath === null && data.finalPreview === null` 且 `data.drafts.length > 0` 时自动默认选中第一份草稿（若草稿也为空则展示明确双语空态提示，不再留空白）；
  2. 用 ref（含已失败/已尝试路径标记）解除 `draftCache` 对两个加载 `useEffect` 的自扰依赖，消除中止重发与失败死循环；
  3. 在 `MotionDossierTab` 与 `RoleProfileTab` 经 `tab.actions?.bindCommands?.({ refresh })` 暴露真实刷新能力，重新拉取资源数据与草稿预览；
- `tests/client/ux/company-resources.spec.ts`：补齐 `BUG-627` 三场景单测（先红后绿）；
- 明确不改：`vendor/dsh/` 零字节改动。

## 已修判定

- `npx vitest run tests/client/ux/company-resources.spec.ts` 全绿（无终稿自动显示首份草稿、切稿不被预读中止且失败不循环、`bindCommands.refresh()` 真实重新读取落盘内容）。

## 修复证据

- 改动面：`packages/company-pack/src/client/cultivation/CultivationInbox.tsx`、`packages/company-pack/src/client/locales.ts`、`packages/company-pack/src/client/startup/StrategyPanel.tsx`、`packages/company-pack/src/client/ux/board-decision-card.tsx`、`packages/company-pack/src/client/ux/company-hq.tsx`、`packages/company-pack/src/client/ux/company-resources.tsx`、`packages/company-pack/src/client/ux/company-toast.tsx`、`packages/company-pack/src/client/ux/inline-coaching-overlay.tsx`、`packages/company-pack/src/host/cultivation/cultivation.ts`、`packages/company-pack/src/host/cultivation/revoke-journal.ts`、`packages/company-pack/src/lib/accounting/signoff.ts`、`packages/company-pack/src/lib/cultivation/cultivation-record.ts`、`tests/client/cultivation/cultivation-board-actions.spec.ts`、`tests/client/startup/strategy-panel.spec.ts`、`tests/client/ux/board-decision-card.spec.ts`、`tests/client/ux/company-hq.spec.ts`、`tests/client/ux/company-resources.spec.ts`、`tests/client/ux/inline-coaching-overlay.spec.ts`、`tests/client/ux/signoff-card.spec.ts`、`tests/host/cultivation/cultivation-command.spec.ts`、`tests/lib/accounting/signoff.spec.ts`、`tests/lib/cultivation/cultivation.spec.ts`
- 红：新增决策卡真聚焦/waterfall 草稿/`hide` 提交锁/多题进度、`signoff` 尾括号/冒号、`MotionDossierTab` 首草稿与 `bindCommands.refresh`、`productized`/24 条红线/`dismiss(seq)`、培养正则/IME/en 错共 10 个负例后，实跑 10 档 vitest 10 failed（`npx vitest run tests/client/ux/board-decision-card.spec.ts tests/lib/accounting/signoff.spec.ts tests/client/ux/signoff-card.spec.ts tests/client/ux/company-resources.spec.ts tests/client/startup/strategy-panel.spec.ts tests/client/ux/company-hq.spec.ts tests/client/ux/inline-coaching-overlay.spec.ts tests/lib/cultivation/cultivation.spec.ts tests/client/cultivation/cultivation-board-actions.spec.ts tests/host/cultivation/cultivation-command.spec.ts`）
- 绿：完成聚焦监听与闭合清草稿、结构化 `[detail]`/`[line]` 编码、卷宗 ref 解耦与双页签 `refresh`、`productized` 双语与 24 条提示、`seq` 守卫及培养正则/IME/`messageEn`/`problemEn` 修复后，10 档 198 用例 + `pnpm test:checks` 19/19（含 7/7 mutant）+ `pnpm typecheck && pnpm lint && pnpm dup` 全绿（`npx vitest run tests/client/ux/board-decision-card.spec.ts tests/lib/accounting/signoff.spec.ts tests/client/ux/signoff-card.spec.ts tests/client/ux/company-resources.spec.ts tests/client/startup/strategy-panel.spec.ts tests/client/ux/company-hq.spec.ts tests/client/ux/inline-coaching-overlay.spec.ts tests/lib/cultivation/cultivation.spec.ts tests/client/cultivation/cultivation-board-actions.spec.ts tests/host/cultivation/cultivation-command.spec.ts` 与 `pnpm typecheck` / `pnpm lint` / `pnpm dup`）
- 提交：commit 6cf19a2b
