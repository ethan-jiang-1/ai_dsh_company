---
status: 已修
severity: P1
opened: 2026-12-04
---

# BUG-448：`company-user-text` 未隔离非公司 `standard` 会话，普通对话中的 `@ceo` / `REQ-001` 仍被渲染为公司可点击芯片

> 严重级别：P1（重要）｜发现：2026-12-04｜状态：已修｜审查：agent — 0 阻断
>
> **留痕**：commit abe11223

## 症状

在非公司预设会话（如 DSH 原生 `standard` 会话）中，用户发送普通文本如 `普通 @ceo 和 REQ-001 对话` 时，`@ceo` 与 `REQ-001` 仍会被扩展规则替换成公司专属芯片按钮（显示 `CEO` 圆点芯片和 `REQ-001` 芯片）；点击后者会触发公司档案室/成品定位侧栏跳转，违反非公司会话隔离（白纸安静、不渗入公司概念）契约。

## 运行面

`client`（`packages/company-pack/src/client/ux/company-user-text.tsx`）。

## 复现

```sh
git grep -n "agentPreset\|isRoleId" packages/company-pack/src/client/ux/company-user-text.tsx
```

1. Playwright E2E 实测：在同一工作区建立 `agentPreset: 'standard'` 会话 `stdActive`，发送消息 `普通 @ceo 和 REQ-001 对话` 并打开该会话。
2. 检查消息气泡 DOM：`.wk-role-chip-wrap` 命中 `["CEO"]`，`.wk-req-chip-wrap` 命中 `["REQ-001"]`。
3. 核对源码 `packages/company-pack/src/client/ux/company-user-text.tsx:53-104, 162-193`：两条 `userText` 规则注册完全未读取会话的 `agentPreset`，无任何公司角色门控。

## 根因与证据

`registerCompanyUserText` 向全局 `scoped.uiConversation.userText` 注册 `companyRoleUserTextRule`（`company-user-text.tsx:53-104`）与 `companyReqUserTextRule`（`:162-193`）时，既未在内嵌工作坊检查之外校验会话 `agentPreset` 是否属于公司角色（`isRoleId`），也未向渲染组件注入会话 preset 判别函数，导致所有对话类型均无条件命中规则。

## 失败类与同类排查

- 失败类：**非公司会话隔离漏网**（同批 `BUG-439` / `BUG-446` 同属此类，但发生在 `conversation.message.userText` 扩展点）。
- 同类排查：`MotionCommandDock`、`StrategyButton`、`AssistantCultivateAction`、`ComposerStatusPill` 与 `CompanyTurnTailCard` 均已校验 `isRoleId(presetRaw)`；仅 `company-user-text.tsx` 两条规则遗漏。

## 修复方案与范围

- 仅改 `packages/company-pack/src/client/ux/company-user-text.tsx` 与 `client/index.ts` 相关注入接线（如需要）：在匹配或组件渲染入口依据会话 `projectionsBySession[sessionId]?.values.agentPreset` 校验 `isRoleId`，对非公司会话（`standard` 等）直接透传原文本。
- 零改 `vendor/dsh/`。

## 已修判定

- `agentPreset: 'standard'` 会话包含 `@ceo`、`@vp-eng`、`REQ-001`、`MR-002` 时保持纯文本渲染，无 `.wk-role-chip-wrap` / `.wk-req-chip-wrap`；
- 公司角色会话（如 `ceo`、`vp-eng`）中对应文本仍正常渲染芯片与可点击导航，新增单测红→绿通过。

## 修复证据

- 改动面：`packages/company-pack/src/client/ux/company-user-text.tsx`
- 红：未校验 `isRoleId` 时 `standard` 会话仍把 `@ceo`/`REQ-001` 渲染为 `.wk-role-chip-wrap`/`.wk-req-chip-wrap`，运行 `npx vitest run tests/client/ux/company-user-text.spec.ts` 中 `BUG-448` 用例红
- 绿：增加 `useCompanyUserTextAllowed` 对非公司预设退回纯文本 `<UserTextRun />`，同一命令 `npx vitest run tests/client/ux/company-user-text.spec.ts` 全绿
- 提交：commit abe11223
