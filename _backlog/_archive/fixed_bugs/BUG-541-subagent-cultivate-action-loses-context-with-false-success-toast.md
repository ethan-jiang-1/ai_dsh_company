---
status: 已修
severity: P1
opened: 2026-12-05
---

# BUG-541：子会话（或非主会话）消息点击「培养方法」丢失 `sessionId` 与角色、弹假绿成功提示并静默丢弃上下文

> 严重级别：P1（重要）｜发现：2026-12-05｜状态：已修｜审查：agent（独立盲审）— 确认 vendor 零改动与全批 0 阻断通过
>
> **留痕**：commit 46bc57a1（培养动作补全子会话上下文、目标角色与真实加载回执）

## 症状

在任意高管/subagent 会话（或非主选 Lead 会话）的消息上点击「提取为培养方法」（`AssistantCultivateAction`）：
1. 右上角立刻弹出绿色成功 Toast（`已打开培养工坊（来源：msg-vp-1）`）；
2. 打开的 HQ 培养工坊却**没有绑定任何消息上下文卡片**（`context === null`，且零错误提示），目标角色也错误落到主会话默认角色（如 `CEO` 而非实际发消息的 `VP-Eng`）。

## 运行面

- `client`：
  - `packages/company-pack/src/client/ux/contextual-actions.tsx:42-74`
  - `packages/company-pack/src/client/ux/register-s1-ux.ts`（第 167-188、253-261 行）
  - `packages/company-pack/src/client/ux/company-hq.tsx`（第 274-279、711-715、1190-1212 行）
  - `packages/company-pack/src/client/cultivation/CultivationCompose.tsx`（第 143-163、168-216 行）

## 复现

```sh
npx vitest run tests/client/ux/contextual-actions.spec.ts tests/client/cultivation/cultivation-compose-context.spec.ts -t BUG-541
```

DOM 复现（在 `@vp-eng` 子会话消息 `msg-vp-1` 点击培养按钮）：输出 `toast: success Opened Cultivation Workshop (source: msg-vp-1)`、`followedAddresses: [{"kind":"session","sessionId":"lead-ceo"}]`、`contextCard: null`、`activeRolePill: CEO`。

## 根因与证据

1. `AssistantCultivateAction` 仅调用 `openCultivation({ messageId })`，丢弃了所在会话 `sessionId` 与角色 `roleId`；
2. `CompanyHqPage:276` 把 `origin === 'subagent'` 排除在 `sessionSummaryList` 之外，导致 `CultivationCompose` 仅拿到主 Lead 会话（`lead-ceo`）；
3. `CultivationCompose:199-214` 仅对 `lead-ceo` 调用 `follow` 查找 `msg-vp-1`，找不到返回 `{ ok: false }` 后因 `auto === true`（第 158 行 `if (!auto) setContextProblem(...)`）静默吞掉失败，与先发的绿色成功 Toast 形成假绿。

## 失败类与同类排查

- 失败类：**动作入口未传源会话/角色标识 + 自动附着上下文失败时静默吞错配假绿 Toast**。
- 同类排查：同时覆盖非主选 Lead 会话与 subagent 会话两条消息培养入口。

## 修复方案与范围

- `AssistantCultivateAction` 透传源消息的 `sessionId`（含子会话结构化地址）与 `roleId` 给 `openCultivation` / `composeIntentStore`；`CultivationCompose` 按意图的源会话拉取上下文并在失败时显式告警，不再先发无条件假绿 Toast。
- 零改 `vendor/dsh/`。

## 已修判定

- 在 `@vp-eng` 子会话消息点击培养按钮后，HQ 培养工坊切到 `VP-Eng` 并真实加载出 `msg-vp-1` 上下文卡片。

## 修复证据

- 改动面：`packages/company-pack/src/client/cultivation/compose-intent-store.ts`、`packages/company-pack/src/client/cultivation/cultivation-context-data.ts`、`packages/company-pack/src/client/cultivation/CultivationCompose.tsx`、`packages/company-pack/src/client/ux/contextual-actions.tsx`、`packages/company-pack/src/client/ux/register-s1-ux.ts`、`packages/company-pack/src/client/locales.ts`、`packages/company-pack/src/client/index.ts`
- 红：旧版丢弃子会话 `sessionId`/`parentSessionId`/`mode`/`roleId` 且无条件先发成功 toast 形成假绿丢上下文；运行 `npx vitest run tests/client/ux/contextual-actions.spec.ts tests/client/cultivation/cultivation-compose-context.spec.ts -t BUG-541` 红
- 绿：透传完整子会话与目标角色、选定目标角色并显式消费拉取错误及 outcome 回执后再发提示；同一命令 `npx vitest run tests/client/ux/contextual-actions.spec.ts tests/client/cultivation/cultivation-compose-context.spec.ts -t BUG-541` 全绿
- 提交：commit 46bc57a1
