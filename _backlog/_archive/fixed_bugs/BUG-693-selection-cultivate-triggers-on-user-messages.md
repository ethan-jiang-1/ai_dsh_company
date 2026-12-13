---
status: 已修
severity: P1
opened: 2026-12-14
---

# BUG-693：`company-cultivate-selection`（`BUG-669` 共存条目）未区分助手回复与人类用户气泡，划选人类自己的提问同样弹出「培养 `<角色>`」并预填用户原话为高管事故依据

> 严重级别：P1（重要）｜发现：2026-12-14｜状态：已修｜授权：用户 2026-12-14（全批）｜审查：agent（独立盲审）— d-f-g1-blind-review 4+2 blocker 已逐条收口（208b4e7f）
>
> **留痕**：commit 6ed9fa81

## 症状

在真实 `company` profile 启动的 Chromium 浏览器中（测试于 CEO 会话，预期该入口按注释只在「已完成的助手回复里」出现）：

1. 当人类用户在**自己发出的消息气泡**（用户提问 `UserMessageBubble`）中划选文本时，选区上方同样弹出 `[data-cultivate-selection]`（`培养 CEO` / `Cultivate CEO`），与官方 `引用文本` 并列；
2. 点击 `培养 CEO` 后，打开的 `InlineCoachingOverlay` 直接把用户自己发的那句话预填进 `引用现场（Scene excerpt）` 并提交为 `--work=` 事故证据；
3. 同理，展开后的助手推理折叠块（`ReasoningRow` 内部思考过程）同样带 `data-text-interaction-source=""`，划选也会触发「培养 `<角色>`」；
4. 另发现 `useCultivateRole`（`cultivation-selection-action.tsx:61`）非响应式直读 `isEmbeddedWorkshopSession(sessionId)`，未像同仓 `contextual-actions.tsx:75-81` 与 `huddle-ribbon.tsx:152` 那样订阅 `subscribeEmbeddedWorkshopSessions`。

## 运行面

client + upstream ui-chat（`packages/company-pack/src/client/ux/register-s4-ux.ts`、`packages/company-pack/src/client/ux/cultivation-selection-action.tsx` 与 `vendor/dsh/packages/client/ui-chat/src/client/chat/UserContent.tsx:47`、`ReasoningRow.tsx:79`）。

## 复现

启动隔离观察窗（`pnpm window --detach --home <repo>/runtime/exp-home-browser --workspace <tmp-ws>`）并在真实 Chromium 中向 CEO 会话发送包含 `SELECT_ME_FROM_USER_BUBBLE` 的消息，仅划选**用户自己的消息气泡文本**：

```text
User bubble selection info: {
  found: true,
  hasInteractionSourceAttr: true,
  msgClass: 'pgVdga_userStack',
  rect: { x: 655.140625, y: 79, w: 231.15625, h: 17 }
}
On USER message selection -> cultivate count: 1 text: [ '培养 CEO' ]
On USER message selection -> quote count: 1 text: [ '引用文本' ]
Clicked Cultivate on USER message -> prefilled sceneText: SELECT_ME_FROM_USER_BUBBLE
```

## 根因与证据

1. 上游 `vendor/dsh/packages/client/ui-chat/src/client/chat/UserContent.tsx:47` 在 `<UserMessageBubble data-message-bubble="" data-text-interaction-source="">` 上同样挂载 `data-text-interaction-source=""`（`ReasoningRow.tsx:79` 在展开的推理块上也同样挂载），用于支持官方的「引用文本」功能。
2. `packages/company-pack/src/client/ux/register-s4-ux.ts:59-72` 与 `packages/company-pack/src/client/ux/cultivation-selection-action.tsx:53-64, 157-211` 的 `CompanyQuoteSelectionAction` 仅凭会话级别 `sessionId` 的 preset 判断就渲染 `[data-cultivate-selection]`，完全未检查当前选区（`window.getSelection()` / 交互触发宿主范围）是否落在助手正文节点内而非用户气泡或思维链推理块。
3. 同时 `cultivation-selection-action.tsx:61` 的 `useCultivateRole` 未订阅 `subscribeEmbeddedWorkshopSessions`，若内嵌培养工坊会话在首帧渲染后登记，已渲染槽位不会自动隐藏。

## 失败类与同类排查

- **失败类**：#9 客户端交互作用域未锚定消息发送者身份（用户气泡 vs 助手正文）。
- **同类排查**：同仓在消息下方渲染的按钮（`register-s1-ux.ts:436` `conversation.chat.assistant.footer`）天然只挂载在助手消息尾部槽位；唯独借用 `conversation.chat.text-interaction` 的 `BUG-669` 划选共存槽位同时覆盖了用户气泡与助手正文而未作 DOM/上下文隔离。

## 修复方案与范围

- **改动面**：`packages/company-pack/src/client/ux/cultivation-selection-action.tsx`、`packages/company-pack/src/client/ux/register-s4-ux.ts` 与 `tests/client/`（真实浏览器或 DOM 选区用例）。
  - 判断当前选区所属 `[data-text-interaction-source]` 祖先时，排除用户气泡（如含 `[data-message-bubble]` 等用户内容容器，核对上游 `UserContent.tsx` 与助手消息容器特征）以及推理过程区；仅当选区位于助手正式回复文本内才展示 `[data-cultivate-selection]`，同时在用户气泡选区上保留官方 `引用文本` 按钮不丢失；并为 `useCultivateRole` 接入 `subscribeEmbeddedWorkshopSessions` 响应式订阅。
- **不改面**：`vendor/dsh/` 零字节不碰；不破坏用户气泡上官方 `引用文本` 动作。
- **材料性判断**：破坏 `BUG-669`「仅划选已完成的助手回复触发培养」的产品语义，把用户自身提问当高管回复培养，待分诊置入 `修复就绪`。

## 已修判定

- 在真实 Chromium 的公司会话里：划选用户自己发出的消息文本时只弹出官方 `引用文本 / Quote text`（不出现 `培养 <角色>`）；划选助手正式回复文本时并列弹出 `引用文本` 与 `培养 <角色>`。

## 修复证据

- 改动面：`packages/company-pack/src/client/ux/cultivation-selection-action.tsx`
- 红：去掉用户气泡/推理块的选区作用域判断 → 用户提问也出培养入口断言红 → `pnpm test tests/client/ux/cultivation-selection-action.spec.ts`
- 绿：接回修复 → `pnpm test tests/client/ux/cultivation-selection-action.spec.ts` 全绿
- 提交：commit 6ed9fa81
