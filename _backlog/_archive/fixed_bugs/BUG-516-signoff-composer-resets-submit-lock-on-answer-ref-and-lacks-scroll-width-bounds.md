---
status: 已修
severity: P1
opened: 2026-12-04
---

# BUG-516：`SignoffComposerCard` 因 `matched.answer` 引用变化重置提交锁，且缺失宽度与滚动限高容器

> 严重级别：P1（重要）｜发现：2026-12-04｜状态：已修｜审查：agent（独立盲审）— 0 阻断
>
> **留痕**：commit a6ce9253

## 症状

[signoff-card.tsx:184-189](../../../packages/company-pack/src/client/ux/signoff-card.tsx#L184-L189) 与 [styles.ts:997-1010](../../../packages/company-pack/src/client/ui/styles.ts#L997-L1010) 存在两处交互与布局缺陷：
1. **重复提交竞态**：第 184-189 行的 `useEffect` 依赖 `[matched.key, matched.answer]`。在等待审批提交 `await matched.answer(outcome)` 尚未返回期间，只要父组件或 `approvals` 投影重渲染产生一个新的内联 `matched.answer` 包装函数引用（哪怕 `matched.key` 仍是同一条未决审批），`useEffect` 立即执行 `waitingRef.current = false; setSubmitting(null)`，重新解锁两个签核按钮与 `Enter`/`Escape` 快捷键，允许重复提交批准或驳回。
2. **容器宽度与滚动溢出**：对比原生 `ApprovalPanel.module.css`（使用 `calc(var(--dsh-composer-side-clearance) + 16px)`、`max-width: var(--dsh-chat-content-width)` 以及 `max-height: var(--dsh-composer-text-max-height); overflow-y: auto`），`.wk-signoff-composer` 直接挂载于 `conversation.composer` 且无宽/高约束，导致卡片满宽贴边拉伸；展开较长的 `<details className="wk-signoff-details">` 原文后还会把底部的 `.wk-signoff-actions` 顶出固定高度的对话底栏外造成按钮被裁切不可点。

## 运行面

`client`（`packages/company-pack/src/client/ux/signoff-card.tsx`、`packages/company-pack/src/client/ui/styles.ts`）。

## 复现

```sh
sed -n '184,213p' packages/company-pack/src/client/ux/signoff-card.tsx
sed -n '997,1010p' packages/company-pack/src/client/ui/styles.ts
```

1. 核对 [signoff-card.tsx:189](../../../packages/company-pack/src/client/ux/signoff-card.tsx#L189)：重置 `waitingRef.current = false` 与 `submitting = null` 的依赖数组包含会每次重渲染变化的函数引用 `matched.answer`。
2. 核对 [styles.ts:997-1005](../../../packages/company-pack/src/client/ui/styles.ts#L997-L1005) 与 `vendor/dsh/packages/client/ui-approval/src/client/ApprovalPanel.module.css`：前者缺少聊天内容居中限宽与内部滚动裁切约束。

## 根因与证据

将重置防重入锁的 `useEffect` 绑定到了函数属性 `matched.answer` 而非审批唯一键 `matched.key`，且自定义 `.wk-signoff-composer` CSS 未沿用 DSH 原生 `ApprovalPanel` 的侧栏留白、内容限宽与最大高度内滚契约。

## 失败类与同类排查

- 失败类：**React 闭包函数依赖重置锁状态 + 自定义 Composer 替代面板漏接宿主 CSS 变量**。
- 同类排查：对照 `vendor/dsh/packages/client/ui-approval/src/client/ApprovalPanel.tsx`，原生面板只按 `approval.key` 区分审批实例。

## 修复方案与范围

- 将重置 `useEffect` 的依赖收敛为仅 `[matched.key]`；为 `.wk-signoff-composer`（及其正文/详情区块）补上对齐 `ApprovalPanel` 的侧留白、内容最大宽度居中与内部垂直滚动限高，确保操作按钮始终固定可见。
- 零改 `vendor/dsh/`。

## 修复证据

- 改动面：`packages/company-pack/src/client/ux/signoff-card.tsx`、`packages/company-pack/src/client/ui/styles.ts`
- 红：`matched.answer` 引用变重置提交锁导致重复审批，且 `.wk-signoff-composer` 缺限宽与内滚容器；运行 `npx vitest run tests/client/ux/signoff-card.spec.ts tests/client/ui/client-css.spec.ts` 中 `BUG-516` 相关断言红
- 绿：锁重置依赖收敛为仅 `[matched.key]` 并用 `.wk-signoff-body` 限高滚动与居中限宽对齐 `ApprovalPanel`；同一命令 `npx vitest run tests/client/ux/signoff-card.spec.ts tests/client/ui/client-css.spec.ts` 全绿
- 提交：commit a6ce9253
