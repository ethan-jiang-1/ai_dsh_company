---
status: 已修
severity: P1
opened: 2026-12-07
---

# BUG-617：`TeamToolCard` 跨 `standard` 会话全局强行将 `lead` 译为 `CEO`，误把超时的 `wait_agent` 标成「已完成」，且展开裸吐原始 JSON

> 严重级别：P1（重要）｜发现：2026-12-07｜状态：已修｜审查：agent（盲审 0 代码阻断，doc-budget/catalog 已收口）
>
> **留痕**：commit `34644c26`（DSH 0.2.2 升级后 UI/UX 探索三轮缺陷批）

## 症状

1. **`standard` 非公司会话被注入公司人设**：`registerToolCards` 无会话类型门控地以 `priority: -1` 全局覆盖 9 个团队工具槽位，且 `TeamToolCard` 通过 `memberRoleText` 无条件将 DSH 0.2.2 通用根名 `ROOT_AGENT_NAME = 'lead'` 映射为 **`CEO`**；普通 `standard` 会话调用 `send_message({ agent: 'lead' })` 或 `team_task_update({ owner: 'lead' })` 时主对话流竟然露出 **`发消息 · → CEO`** / **`指派 CEO`**（且在 `ja`/`es` 等 6 国语言下丢失内置翻译）；
2. **`wait_agent` 超时假报「已完成」**：当 `wait_agent` 返回 `{"timedOut":true}` 或 `noProgress` 时，`TeamToolCard` 显示 **`等成员收工 · 已完成`**；
3. **团队工具展开裸露 JSON**：`team_task_create`/`list`/`get`/`update`、`list_agents`、`wait_agent` 在 DSH 0.2.2 均返回结构化 JSON，但 `TeamToolCard` 展开直接把未格式化的 JSON 串塞进 `<pre>`。

## 运行面

`packages/company-pack/src/client/index.ts`（`registerToolCards`）、`packages/company-pack/src/client/ui/TeamToolCard.tsx`、`packages/company-pack/src/client/locales.ts`。零改动 `vendor/dsh/`。

## 复现

```sh
npx vitest run tests/client/ui/team-tool-card.spec.ts
```

1. 将 `send_message({ agent: 'lead', message: 'done' })` 传给 `TeamToolCard`（`isCompanySession: false`）→ 当前仍输出 `→ CEO`；
2. 将 `wait_agent` 结果 `{"timedOut":true}` 传给 `TeamToolCard` → 当前仍输出 `已完成`（`Completed`）并在展开态裸露 `{"timedOut":true}`。

## 根因与证据

1. `packages/company-pack/src/client/index.ts:739-742` 注册 `TeamToolCard` 时未注入 `sessions` 以判断当前会话（及子代理父链）是否属于公司角色；
2. `TeamToolCard.tsx:141,155,176` 直接调 `memberRoleText(name, t)` 把 `'lead'` 死译成 `'CEO'`；
3. `TeamToolCard.tsx:212-241` 未按 `vendor/dsh/packages/client/ui-tool/src/client/tool/models/control-details-model.ts:161-205` 解析 `wait_agent`（`timedOut`/`noProgress`）、`team_task_*` 与 `list_agents` 的 0.2.2 结构化 JSON。

## 失败类与同类排查

- 失败类：#4 工具结果渲染 + #9 会话隔离与多语兼容（[failure classes](../../../tests/failure-classes.md)）。
- 同类排查：`tool.call.toolview` 为 `kind: 'keyed'`（不能返回 `null`，否则工具行变空白），因此对非公司 `standard` 会话须继续渲染中性文案而不做 `lead → CEO` 公司映射。`DelegationCard` 的 5 个工具名仅公司角色持有，已在 `BUG-616` 收口。

## 修复方案与范围

- `packages/company-pack/src/client/index.ts`：为 `TeamToolCard` 注册增加 `isCompanySession: () => boolean` 注入（沿 `parentId` 回溯 `agentPreset` 是否属于公司角色，保持 `DelegationCard` 仅依赖 `['slots']` 不受影响）；
- `packages/company-pack/src/client/ui/TeamToolCard.tsx` + `locales.ts`：
  1. 当 `isCompanySession?.() === false` 时，保留 `'lead'`/`agent` 原名，禁用 `lead → CEO` 映射；
  2. 解析 `wait_agent` 的 `timedOut: true`（显示「等待超时」/「Timed out」与提醒色态而非「已完成」）及 `noProgress.message`；
  3. 为 `team_task_*`、`send_message`、`list_agents` 解析结构化 JSON，展示人话任务条目/状态/负责人摘要而非 `<pre>` 裸 JSON（非 JSON 旧日志保留原文降级）；
- `tests/client/ui/team-tool-card.spec.ts`：补齐 `BUG-617` 三项守卫（先红后绿）；
- 明确不改：`vendor/dsh/` 零字节改动。

## 已修判定

- `npx vitest run tests/client/ui/team-tool-card.spec.ts` 全绿；
- 非公司 `standard` 会话渲染 `lead` 零 `CEO` 泄漏、`wait_agent` 超时显示「等待超时」而非「已完成」、`team_task_list` 展示结构化摘要无裸 JSON。

## 修复证据

- 改动面：`packages/company-pack/src/client/index.ts`、`packages/company-pack/src/client/locales.ts`、`packages/company-pack/src/client/ui/DelegationCard.tsx`、`packages/company-pack/src/client/ui/TeamToolCard.tsx`、`packages/company-pack/src/client/ui/styles.ts`、`packages/company-pack/src/client/ux/company-guide.tsx`、`packages/company-pack/src/client/ux/company-triggers-shortcuts.ts`、`packages/company-pack/src/client/ux/register-s2-ux.ts`、`packages/company-pack/src/lib/presence/tool-card.ts`、`tests/client/ui/delegation-card.spec.ts`、`tests/client/ui/team-tool-card.spec.ts`、`tests/client/ux/company-guide.spec.ts`、`tests/client/ux/company-triggers-shortcuts.spec.ts`、`tests/client/ux/register-s2-ux.spec.ts`
- 红：新增 `DelegationCard` 异步激活、`TeamToolCard` 跨 `standard` 隔离与结构化 `wait_agent`/超时解析、`CompanyGuideHub` 替换切页与快捷建门控负例后，实跑 `delegation-card`/`team-tool-card`/`company-triggers-shortcuts`/`company-guide`/`register-s2-ux` 失败（含 Chromium 实测委派完成卡片误标已交稿），实跑 5 档失败（`npx vitest run tests/client/ui/delegation-card.spec.ts tests/client/ui/team-tool-card.spec.ts tests/client/ux/company-triggers-shortcuts.spec.ts tests/client/ux/company-guide.spec.ts tests/client/ux/register-s2-ux.spec.ts`）
- 绿：拆出 `dispatched` 蓝态、`isCompanySession` 隔离、结构化回执/超时降级、`canOpen` 门控与 `replaceTab` 后，7 档 87 用例与 `pnpm typecheck && pnpm lint && pnpm dup` 全绿（`npx vitest run tests/client/ui/delegation-card.spec.ts tests/client/ui/team-tool-card.spec.ts tests/client/ux/company-triggers-shortcuts.spec.ts tests/client/ux/company-guide.spec.ts tests/client/ux/register-s2-ux.spec.ts` 与 `pnpm typecheck` / `pnpm lint` / `pnpm dup`）
- 提交：commit 34644c26
