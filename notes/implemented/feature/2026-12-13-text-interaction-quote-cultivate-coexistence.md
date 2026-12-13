# Agent Note: 与官方 `message-quotes` 共享 `text-interaction` 槽的共存规则

Status: implemented

> Owns: `packages/company-pack/src/client/ux/cultivation-selection-action.tsx#CompanyQuoteSelectionAction`
> Pin: `tests/client/ux/cultivation-selection-action.spec.ts`
> Supersedes: 部分 notes/implemented/feature/2026-12-09-cultivation-drilldown-and-scene-bubble.md（其决定 3 的「再注册一条自己的 selection 交互 + 自己的 `entryKey`」实现前提）

> （2026-12-13）；现行合同 = [`docs/contracts/client-ui.md`](../../../docs/contracts/client-ui.md)。问题卡 = `BUG-669`。

## 问题

`conversation.chat.text-interaction` 是**单胜者**座位，而它前面还有一层单胜者派发：

- `ConversationInteractionRegistry.dispatch()` 按注册顺序遍历，某个 `TextInteractionDefinition` 在 `onInteraction` 里同步 `request.open()` 后立刻 `return definition.id`，后面的注册者根本不会被调用；
- `ChatView` 只渲染这个胜出 `entryKey` 的 keyed 槽条目。

官方 `message-quotes` 先在组合里注册 `id: 'quote'`，且对「未删除根会话 + `continuable` 子代理会话」无条件 `open()`。因此本包另注册一条自己的 selection 交互（`company-cultivate-selection`）在真实组合下**永远轮不到打开**，「培养 <角色>」入口命中数恒为 0——而只注入手写 `uiConversation` 替身的单测看不见这条派发链，形成假绿。

## 决定

**同 key 遮蔽 + 条目内并存**，不改 `vendor/dsh/`、不关官方插件：

1. 本包在 `conversation.chat.text-interaction` 上以 **`key: 'quote'`、`priority: -1`** 注册 `CompanyQuoteSelectionAction`。槽位规则是 priority 最低者渲染，因此官方条目被遮蔽，而派发仍由官方 `quote` 交互完成（胜出 `entryKey` 正好是 `quote`）。注意这是**单向依赖**：渲染影子与派发顺序无关，但影子能否出现取决于官方 `quote` 先 `open()` 胜出（当前组合顺序保证；`company-client-composition.spec.ts` 用真 roster + 真 `dispatch()` 钉住这条前提）。
2. 被遮蔽后引用能力由本组件自己保住：复用 `inputActions.insertQuote(text)`，只有插入成功才 `clearSelection()` + `dismiss()`；会话不可写（`removed` / 非 `continuable` 子代理）时与官方同样收起气泡。
3. 「培养 <角色>」只在**公司角色会话**、非内嵌培养工坊帧、且浮层仓已接时出现；`standard` 会话只渲染引用按钮，绝不劫持官方选区 UI。
4. 保留 `CULTIVATION_SELECTION_ID` 的交互与槽条目作**兜底**：组合里没有 `message-quotes` 时由它打开选区气泡。其 `onInteraction` 补齐前置判断（`selection` 手势、非空选区、非内嵌工坊帧、会话解析得出公司角色），否则会在无 `quote` 的组合下抢走 `standard` 的选区。

## 备选方案

- **在 `cordis.patch.yml` 里禁用 `@deepseek-ai/dsh-message-quotes`**：连 `standard` 会话的原生引用一起删掉，且要改组合面；否。
- **与官方争 `interactions.register` 的先后（把自己的注册提前）**：注册顺序由组合装配决定，本包无法稳定抢先；即使抢先也会让官方引用在公司会话里消失，否。
- **自造第二套选区气泡（绝对定位浮层）**：平台已提供选区锚定与翻转，自写会重复实现并偏离原生交互；否。
- **改 `vendor/dsh` 让派发支持多动作**：触碰只读铁律；否。

## 后果

- **买到**：真实组合下「引用文本」与「培养 <角色>」并列可达；`standard` 会话仍只有引用（文案同官方 `引用文本/Quote text`，气泡 token 与官方一致：`corner-shape: round` + `--dsw-elevation-stroke-color`），不需要在组合层做任何裁剪。
- **付出**：引用按钮的渲染由本包承担（逐条复刻官方选区气泡的文案与 token），官方 `QuoteSelectionAction` 在本 profile 不再渲染；`message-quotes` 若未来改 key 或 priority，本包需同步（由本 Note 的 Pin、组合测试与 `docs/contracts/client-ui.md` 的指针兜住）。

## 验证

- `tests/client/ux/cultivation-selection-action.spec.ts`：同 key 两条目并存、`priority: -1` 遮蔽官方条目、公司会话并列两按钮且引用/培养各自生效、`standard` 会话只剩引用、兜底交互不劫持非公司会话与空选区。
- `tests/client/company-client-composition.spec.ts`：真 `WEB_PROFILE_BUNDLES` + 官方 `message-quotes` + 真 `uiConversation.interactions.dispatch()` 返回 `quote`，同一 key 上本包影子条目并列渲染两个按钮。
- 真浏览器组合面：`checks/lanes/client-load.entry.ts`（客户端装配零异常）与 `checks/lanes/ui-scene.entry.ts --isolated --audit-layout --slash-check` / `--isolated --lang en`。
