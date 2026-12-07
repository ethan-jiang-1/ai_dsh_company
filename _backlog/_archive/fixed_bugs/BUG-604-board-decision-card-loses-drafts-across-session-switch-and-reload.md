---
status: 已修
severity: P1
opened: 2026-12-07
---

# BUG-604：`BoardDecisionCard` 选型与附条件批示草稿在切会话、进 HQ 或刷新后全丢，违背 DSH 0.2.2 持久化草稿契约

> 严重级别：P1（重要）｜发现：2026-12-07｜状态：已修｜审查：agent（`4b344850` 三轮独立只读盲审 APPROVE，0 blocker）
>
> **留痕**：commit `01319ad8`（DSH 0.2.2 升级后 UI/UX 探索二轮缺陷修复）

## 症状

高管提交董事会决策卡（`BoardDecisionCard`，覆盖 `conversation.composer` 槽位）后，用户在卡上勾选了方案并填写了较长的附条件批示（`custom`），随后切去另一个会话核对数据、打开梦之队总部（HQ）查政策红线或刷新页面，切回该动议会话时，`BoardDecisionCard` 中已勾选选项和附条件批示**全部清空归零**，而 DSH 0.2.2 原生 `QuestionComposer` 已支持按 `matched.key` 跨切页/刷新保留草稿。

## 运行面

`packages/company-pack/src/client/ux/board-decision-card.tsx`。零改动 `vendor/dsh/`。

## 复现

```sh
npx vitest run tests/client/ux/board-decision-card.spec.ts
```

渲染活体 `BoardDecisionCard`（`matched.key = 'question:board-1'`），选中某选项并键入附条件批示，卸载组件模拟切往 HQ/其他会话或刷新，再以相同 `matched.key` 重新挂载 → 选项与自定义批示全部丢失。

## 根因与证据

1. `packages/company-pack/src/client/ux/board-decision-card.tsx:198` 仅将 `drafts` 存放在组件内局部 `useState(() => buildInitialDrafts(questions, matched.review))`，组件一旦卸载即彻底销毁；
2. 对照上游 DSH 0.2.2 `vendor/dsh/packages/client/ui-user-questions/src/client/draft-store.ts`，原生 `QuestionComposer` 按 `matched.key` 持久化草稿并在提交/取消时清理；`BoardDecisionCard` 接管了董事会结构化问询渲染却未实现同款持久化草稿能力。

## 失败类与同类排查

- 失败类：#9 client UI / 状态持久化与切页保活（[failure classes](../../../tests/failure-classes.md)）。
- 同类排查：核查 `signoff-card.tsx`（仅一次性批准/驳回按钮，无多步草稿）与 `board-decision-card.tsx`（多题选项 + 附条件批示），确认 `BoardDecisionCard` 是唯一接管 `PendingQuestion` 表单草稿的组件。

## 修复方案与范围

- 在 `board-decision-card.tsx`（或同级小模块）实现轻量、容错的 `localStorage` 草稿读写（键 `dsh.company.board-decision.drafts.v1`，按 `matched.key` 分桶，有界 LRU 最多保留 32 条防膨胀，所有 storage 读写/JSON 解析均有安全守卫兼容 SSR/隐私模式）：
  - 仅对**非只读（`!isReadOnly`）**活体决策卡在初始化时恢复同 `matched.key`（且题号/结构匹配）的已保存 `drafts` 与当前题索引 `index`；
  - 用户勾选或输入附条件批示时实时写回持久化草稿；
  - 决策卡成功提交或用户取消后立即清除该 `matched.key` 的草稿，不污染后续决策；只读回看态（`matched.review !== undefined`）永不读写持久化草稿；
- 补充 `BUG-604` 单测覆盖卸载重挂恢复、提交后清除、只读回看隔离及坏 JSON 容错（先红后绿）。
- 明确不改：`vendor/dsh/` 零字节改动。

## 已修判定

- 新增 `BUG-604` 用例验证：① 活体决策卡选型 + 输入附条件批示后卸载再重挂，选项与批示完整恢复；② 提交成功后草稿清除；③ 只读回看态不读不写持久化草稿；先红后绿；
- `npx vitest run tests/client/ux/board-decision-card.spec.ts` 全绿。

## 修复证据

- 改动面：`packages/company-pack/src/client/ux/board-decision-card.tsx`、`tests/client/ux/board-decision-card.spec.ts`
- 红：`BoardDecisionCard` 未持久化草稿导致卸载重挂后选型与附条件批示清零（1 failed），实跑 `npx vitest run tests/client/ux/board-decision-card.spec.ts` 失败
- 绿：按 `matched.key` 持久化容错草稿、提交或外部关闭即清且只读回看零读写（3/3 PASS），实跑 `npx vitest run tests/client/ux/board-decision-card.spec.ts` 全绿
- 提交：commit 01319ad8
