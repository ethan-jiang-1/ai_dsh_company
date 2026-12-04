---
status: 已修
severity: P1
opened: 2026-12-04
---

# BUG-468：消息级「纠正 / 沉淀方法」无视点击的具体 `messageId`，总是强行载入会话最后一轮

> 严重级别：P1（重要）｜发现：2026-12-04｜状态：已修｜审查：agent — 0 阻断
>
> **留痕**：commit 98aad91d

## 症状

在一条多轮高管会话中，用户向上滚动到第 2 轮（或任意历史轮次）某条具体高管回复下点击「纠正 / 沉淀方法」（`AssistantCultivateAction`）：
1. 系统弹出成功 Toast 明确写着「已进入培养工坊（来源：`<messageId>`）」；
2. 跳转打开 HQ →「培养工坊」后，自动展开的发起表单预填的参考背景却是**会话最新最后一轮**对话内容，而非用户刚才点击的那一条回复，导致针对早先失误发起方法沉淀时引用彻底张冠李戴。

## 运行面

`client`（`packages/company-pack/src/client/cultivation/CultivationCompose.tsx`、`client/ux/contextual-actions.tsx`、`client/ux/register-s1-ux.ts`、`client/cultivation/cultivation-context-data.ts`）。

## 复现

```sh
git grep -n -C 12 "intent\.messageId" packages/company-pack/src/client/cultivation/CultivationCompose.tsx packages/company-pack/src/client/ux/
```

1. 核对 `packages/company-pack/src/client/ux/contextual-actions.tsx:68`：点击传递 `{ messageId }` 给 `openCultivation`。
2. 核对 `packages/company-pack/src/client/ux/register-s1-ux.ts:165-176`：发出带 `messageId` 的 `composeIntent` 并提示 `(来源：{ref})`。
3. 核对 `packages/company-pack/src/client/cultivation/CultivationCompose.tsx:199-205`：
   ```ts
   if (intent.messageId !== undefined && sources !== undefined && currentSessionId !== undefined && currentSessionId !== '') {
     const result = sources.listSessions(currentSessionId, props.viewerRole)
     if (result.ok && (result.capped ?? 0) === 0) {
       const current = result.value.find(row => row.current)
       if (current !== undefined) void pickSession(current, true)
     }
   }
   ```
   `intent.messageId` 在检查非空后**从未再被传入或使用**，`pickSession(current, true)` 调 `readSessionPreview(follow, row.ref)` 不带 `turn` / `messageId`，只截取最新快照尾轮。

## 根因与证据

`composeIntentStore` 定义并透传了 `messageId`，但消费侧 `CultivationCompose` 与 `cultivation-context-data` 的预览接口仅支持「按会话取默认最后一轮 / 指定 turn 编号」，从未按 `messageId` 定位对应 `assistant/message` 所属轮次与摘录。

## 失败类与同类排查

- 失败类：**UI 上下文参数半截透传（生产了 `messageId` 消费侧丢弃）**。
- 同类排查：`intent.filePath` 在第 182-194 行有实际提取路径与 slug；唯 `intent.messageId` 被架空。

## 修复方案与范围

- 让 `cultivation-context-data` / `CultivationCompose` 根据 `intent.messageId` 在会话历史记录中精准匹配目标消息与轮次并生成该轮参考卡片（或明确提示目标消息不在最近滑窗内），不再无脑覆盖成最后一轮。
- 零改 `vendor/dsh/`。

## 已修判定

- 在含 3 轮以上对话的 CEO 会话里点击第 1 轮高管消息的「纠正 / 沉淀方法」，培养表单预填的参考背景准确为第 1 轮内容与轮次，而非第 3 轮；单测红→绿通过。

## 修复证据

- 改动面：`packages/company-pack/src/lib/cultivation/cultivation-context.ts`、`packages/company-pack/src/client/cultivation/cultivation-context-data.ts`、`packages/company-pack/src/client/cultivation/CultivationCompose.tsx`
- 红：`CultivationCompose` 与 `readPreview` 丢弃 `intent.messageId` 仅截取最新尾轮，运行 `npx vitest run tests/client/cultivation/cultivation-context-data.spec.ts tests/client/cultivation/cultivation-compose-context.spec.ts` 中 `BUG-468` 用例红
- 绿：新增 `pickSessionTurnByMessageId` 并从 `CultivationCompose` 透传 `{ messageId }` 至 `sources.readPreview`，同一命令 `npx vitest run tests/client/cultivation/cultivation-context-data.spec.ts tests/client/cultivation/cultivation-compose-context.spec.ts` 全绿
- 提交：commit 98aad91d
