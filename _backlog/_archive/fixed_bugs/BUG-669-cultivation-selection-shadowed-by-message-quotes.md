---
status: 已修
severity: P1
opened: 2026-12-13
---

# BUG-669：划选助手回复入口（`company-cultivate-selection`）在真实 Web 组合下被官方 `message-quotes` 独占截断，完全不可达

> 严重级别：P1（重要）｜发现：2026-12-13｜状态：已修｜审查：agent（独立盲审）— 9234c6b9 报 2 项 blocker（缺真组合派发测试、standard 引用文案/描边被替换），28e01985 清零
>
> **留痕**：Note [2026-12-13-text-interaction-quote-cultivate-coexistence.md](../../../notes/implemented/feature/2026-12-13-text-interaction-quote-cultivate-coexistence.md)

## 症状

在真实 `company` profile 启动的 Web 观察窗中（`zh` 与 `en` 均复现），在任意高管（如 CEO）助手回复正文中划选文本后，选区旁只浮出官方引用按钮（`引用文本` / `Quote text`），本包在 2026-12-10 上线的「事故现场划选入口」（`培养 <角色>` / `Cultivate <role>`，`[data-cultivate-selection]`）**始终不渲染（命中数为 0）**。

## 运行面

client + composition（`packages/company-pack/src/client/ux/register-s4-ux.ts`、`packages/company-pack/src/client/ux/cultivation-selection-action.tsx` 与 `vendor/dsh/packages/bundle/web-app/cordis.patch.yml` 中 `@deepseek-ai/dsh-message-quotes` 的组合注册顺序，以及 `ui-conversation` `ConversationInteractionRegistry.dispatch()` 独占派发机制）。

## 复现

在隔离 `company` profile 启动真 Web 并对已完成的 CEO 回复执行文本选区（`zh` 与 `en` 各自验证）：

```sh
export PATH="$HOME/.nvm/versions/node/v24.23.0/bin:$PATH" && source tools/dev/env.sh
# 启动隔离 company profile（官方 web 模板 + plugin add packages/company-pack）并在 Chromium 中划选 CEO 助手消息正文
pnpm test tests/client/company-client-composition.spec.ts
```

实测关键输出（`en` 与 `zh` 同形全中）：

```text
[en] T1A normal selection: selected=true ariaHidden=false cultivateBtn=0 otherBtns=1 html=<div data-slot="conversation.chat.text-interaction" style="display: contents;"><button type="button" class="zuNV6q_action" aria-label="Quote text">Quote text</button></div>
[zh] T1A normal selection: selected=true ariaHidden=false cultivateBtn=0 otherBtns=1 html=<div data-slot="conversation.chat.text-interaction" style="display: contents;"><button type="button" class="zuNV6q_action" aria-label="引用文本">引用文本</button></div>
```

（在左栏打开任意公司根会话或右栏可续聊子代理会话的助手回复中划选文字，均可直接肉眼复现：只出现官方「引用文本 / Quote text」，找不到「培养 CEO / Cultivate CEO」。）

## 根因与证据

1. **上游交互注册表采用「首个 `open()` 胜出」独占派发**：`vendor/dsh/packages/client/ui-conversation/src/client/conversation/interaction-registry.ts:27-41` 的 `ConversationInteractionRegistry.dispatch()` 按注册顺序遍历 `this.entries()`，一旦某个 `TextInteractionDefinition` 在 `onInteraction` 中同步调用 `request.open()`，立即 `return definition.id`，后续注册者根本不会被调用；同一时刻 `ChatView.tsx:288-291` 也只渲染这一个 `entryKey` 的 `conversation.chat.text-interaction` keyed 槽位。
2. **官方 `message-quotes` 先于 `company-pack` 加载并覆盖全部可写会话**：`vendor/dsh/packages/bundle/web-app/cordis.patch.yml:355` 声明的 `@deepseek-ai/dsh-message-quotes`（`vendor/dsh/packages/session/message-quotes/src/client/index.ts:35-46`）在客户端装配期先注册 `id: 'quote'`；其 `onInteraction` 对所有未删除根会话及 `continuable` 子代理会话均无条件调用 `request.open()`，导致后注册的 `CULTIVATION_SELECTION_ID`（`company-cultivate-selection`，`packages/company-pack/src/client/ux/register-s4-ux.ts:44-50`）永远轮不到打开。
3. **测试盲区（false green）**：`tests/client/ux/cultivation-selection-action.spec.ts:40-46` 注入了手写 `fakeUiConversation`（无 `message-quotes` 且未走真实 `ConversationInteractionRegistry` + `WEB_PROFILE_BUNDLES` 装配顺序），因而单元绿灯遮蔽了真实组合 100% 不可达的故障。
4. **次生隐患（同缝）**：`register-s4-ux.ts:46-49` 的 `onInteraction` 未在调用 `request.open()` 前校验当前会话是否为非内嵌公司角色会话及非纯空白选区（`readText()?.trim() !== ''`）；若一旦排在 `quote` 之前或运行在无 `quote` 组合中，会在 `standard` 非公司会话上劫持选区交互使 `quote` 也失效而 `CultivationSelectionAction` 返回 `null`（空白结果）。

## 失败类与同类排查

- **失败类**：#10 配置 / profile / 组合（真实组合下插件注册先后冲突）与 #9 client UI（交互槽位独占竞争）。
- **同类排查**：扫描 `packages/company-pack/src/client/` 中所有 `uiConversation.*`、`slots.register` 注册点：其他覆盖上游的能力均通过 `priority: -1` 槽位覆盖或 `cordis.patch.yml` 显式禁用官方插件解决；唯独 `uiConversation.interactions.register` 无 priority 参数（`ConversationDefinitionRegistry` 按插入顺序遍历），因此与官方 `message-quotes` 共享 `conversation.chat.text-interaction` 槽时必须避开或与官方组合机制对齐，而本包目前仅此一处使用 `uiConversation.interactions.register`。

## 修复方案与范围

- **改动面**：`packages/company-pack/src/client/`（按产品期望择一收敛，**不改 `vendor/dsh/`**）：
  - 方案方向 A（保留原生引用并存）：不再与 `message-quotes` 争夺独占的 `selection` 选区单按钮槽位，改用非冲突交互（例如在原生引用气泡/右键上下文或通过消息下入口+选中文本读取，或研究上游是否支持多动作扩展）；或
  - 方案方向 B（在公司会话接管选区）：若产品决定在非 standard 公司会话中用 `培养 <角色>` 替代或仅在 `register-s4-ux.ts` 无法覆盖时调整组合（注：`cordis.patch.yml` 禁用 `ui-message-quotes` 会连带失去 `standard` 会话引用功能，不推荐）。具体交互形态如涉及变更产品设计，需同步由用户确认或转问题卡定夺。
- 同时必须为 `register-s4-ux.ts` 补齐会话角色与非空选区前置判断，并在 `tests/client/` 加入基于真 `createClientTest` + `WEB_PROFILE_BUNDLES`（含 `message-quotes`）的 whole-client 组合测试。
- **不改面**：`vendor/dsh/` 零字节不碰。
- **材料性判断**：属于公开交互入口变更且触及 `company-pack` 公开行为，属材料性修复，需用户拍板修复策略与交互归属（先保留 `调查中` 待分诊/请示）。

## 已修判定

- 在真实 `company` profile 启动的 Chromium 浏览器（`zh` 与 `en`）中，打开 CEO/VP-Eng 会话并划选已完成助手回复的文本，产品承诺的「事故现场划选入口」可实际渲染并点击打开 `InlineCoachingOverlay`（带入选中 `sceneText`），且 `standard` 非公司会话仍正常保留官方 `引用文本 / Quote text` 按钮不被劫持。
- 在 `tests/client/` 存在使用真实 `WEB_PROFILE_BUNDLES`（含 `message-quotes`）与真实 `uiConversation.interactions` 的组合测试，还原修复前实现即红、接回后绿。

## 修复证据

- 改动面：`packages/company-pack/src/client/ux/cultivation-selection-action.tsx`、`packages/company-pack/src/client/ux/register-s4-ux.ts`、`packages/company-pack/src/client/locales.ts`
- 红：`pnpm test tests/client/ux/cultivation-selection-action.spec.ts tests/client/company-client-composition.spec.ts`（只注册自带 `entryKey` 的条目时，官方 `quote` 抢先 `open()` ⇒ `quote` key 上只有官方条目，`quote key 必须同时有官方与本包条目` 与培养按钮断言红）
- 绿：`pnpm test tests/client/ux/cultivation-selection-action.spec.ts tests/client/company-client-composition.spec.ts`（同一命令；`key: 'quote'` + `priority: -1` 影子赢得渲染，条目内同时给出官方同词「引用文本」与「培养 <角色>」，真 roster + 真 `dispatch()` 返回 `quote`，`standard` 只留引用）
- 提交：commit 9234c6b9
