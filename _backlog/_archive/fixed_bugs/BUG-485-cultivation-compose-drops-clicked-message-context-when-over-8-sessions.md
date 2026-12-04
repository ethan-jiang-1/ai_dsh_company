---
status: 已修
severity: P1
opened: 2026-12-04
---

# BUG-485：`CultivationCompose` 因 `(result.capped ?? 0) === 0` 门控在工作区超过 8 个非空会话时静默丢弃点中的 `messageId` 上下文

> 严重级别：P1（重要）｜发现：2026-12-04｜状态：已修｜审查：agent（独立盲审）— 0 阻断
>
> **留痕**：commit f3c73ffd

## 症状

当同一工作区内的非空白会话总数超过 8 个（`CONTEXT_CANDIDATE_CAP = 8`，且 `projectContextSessions` 目前未过滤已归档会话与培养工坊会话，极易超出 8 条）时：
用户在某条高管回复下点击「纠正 / 沉淀方法」（`AssistantCultivateAction`）：
- 系统仍弹出绿色成功 Toast：「已进入培养工坊（来源：`<messageId>`）」；
- 但打开 HQ →「培养工坊」表单后，参考背景栏却是空的，用户必须手动重新点选会话并失去刚才点击的精准消息定位。

## 运行面

`client`（`packages/company-pack/src/client/cultivation/CultivationCompose.tsx`、`packages/company-pack/src/client/cultivation/cultivation-context-data.ts`）。

## 复现

```sh
git grep -n -C 8 "CONTEXT_CANDIDATE_CAP\|result.capped" packages/company-pack/src/client/cultivation/
```

1. 核对 `packages/company-pack/src/client/cultivation/cultivation-context-data.ts:197, 221-228`：`CONTEXT_CANDIDATE_CAP = 8`，排序显式把 `left.current === true` 放在第 0 位，所以即便 `capped > 0`，`current` 行也必在 `result.value` 中。
2. 核对 `packages/company-pack/src/client/cultivation/CultivationCompose.tsx:199-205`：
   ```ts
   if (intent.messageId !== undefined && sources !== undefined && currentSessionId !== undefined && currentSessionId !== '') {
     const result = sources.listSessions(currentSessionId, props.viewerRole)
     if (result.ok && (result.capped ?? 0) === 0) {
       const current = result.value.find(row => row.current)
       if (current !== undefined) void pickSession(current, true, intent.messageId)
     }
   }
   ```
   `if (result.ok && (result.capped ?? 0) === 0)` 因 `capped > 0` 直接跳过，把用户明确点击的 `messageId` 静默扔掉。

## 根因与证据

从 `openForm()`（手点「发起培养」且禁止在截断时自动猜背景，`BUG-340`）复制 `(result.capped ?? 0) === 0` 条件到 `applyIntent()` 中的明确点击 `messageId` 路径，误伤了“用户明示指定当前会话与消息 ID”的意图。

## 失败类与同类排查

- 失败类：**安全兜底条件误套到显式用户意图分支造成功能静默失灵**。
- 同类排查：`openForm()`（第 236 行）按 `BUG-340` 语义保留 `capped === 0`；仅 `applyIntent()`（第 201 行）用户明示带 `intent.messageId` 时不应受无关兄弟会话截断影响。

## 修复方案与范围

- `CultivationCompose` 处理 `intent.messageId` 时不再要求 `(result.capped ?? 0) === 0`（只要在 `result.value` 找到 `row.current` 即执行 `pickSession(current, true, intent.messageId)`），并在 `projectContextSessions` 中合理排除已归档/内嵌工坊等无关会话免挤占名额。
- 零改 `vendor/dsh/`。

## 已修判定

- 同工作区存在 10 个非空会话时，点击高管某条回复的「纠正 / 沉淀方法」，打开的培养表单准确携带并展示对应消息参考卡，绝不空白静默丢弃。

## 修复证据

- 改动面：`packages/company-pack/src/client/cultivation/CultivationCompose.tsx`、`packages/company-pack/src/client/cultivation/cultivation-context-data.ts`
- 红：超过 8 个会话（`capped > 0`）时丢弃明确点击的 `messageId` 上下文，且候选未排除归档/工坊会话；运行 `npx vitest run tests/client/cultivation/cultivation-compose-context.spec.ts tests/client/cultivation/cultivation-context-data.spec.ts` 中 `BUG-485` 相关断言红
- 绿：移除 `intent.messageId` 路径的 `capped === 0` 门控并从 `projectContextSessions` 剔除归档与工坊会话；同一命令 `npx vitest run tests/client/cultivation/cultivation-compose-context.spec.ts tests/client/cultivation/cultivation-context-data.spec.ts` 全绿
- 提交：commit f3c73ffd
