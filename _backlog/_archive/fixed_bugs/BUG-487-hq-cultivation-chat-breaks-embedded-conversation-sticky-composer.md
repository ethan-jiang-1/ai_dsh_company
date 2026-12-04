---
status: 已修
severity: P1
opened: 2026-12-04
---

# BUG-487：`.wk-hq-cultivation-chat` 缺有限高度 flex 容器布局，破坏内嵌 `ConversationContent` 输入框吸底与视口高度变量

> 严重级别：P1（重要）｜发现：2026-12-04｜状态：已修｜审查：agent（独立盲审）— 0 阻断
>
> **留痕**：commit 7235e2b6

## 症状

在桌面宽度（`> 820px`）打开 HQ →「培养工坊」并与右侧内嵌培养助手进行多轮对话直至聊天内容高度超过一屏（`calc(100vh - 140px)`）后：
- 底部输入框不会像正常对话界面那样始终吸附停靠在可见窗口底部；
- `.scrollBody` 撑开至完整对话总高度、转由外层 `.wk-hq-cultivation-chat` 滚动，导致输入框掉出第一屏可视区直达整篇记录最末尾，且 `--dsh-conversation-viewport-height` 算成整份长文高度而非可视区高度。

## 运行面

`client`（`packages/company-pack/src/client/ui/styles.ts`、`packages/company-pack/src/client/ux/company-hq.tsx`）。

## 复现

```sh
git grep -n -C 6 "wk-hq-cultivation-chat" packages/company-pack/src/client/ui/styles.ts packages/company-pack/src/client/ux/company-hq.tsx
```

1. 核对 `vendor/dsh/packages/client/ui-conversation/src/client/skeleton/ConversationRoot.module.css:413-475` 与 `vendor/dsh/packages/client/ui-subagent/src/client/sidebar-chat/SidebarChat.module.css:1-7`：`ConversationContent` 要求直接宿主容器提供有界的 `display: flex; flex-direction: column; height: 100%; min-height: 0` 盒模型，使 `.scrollBody` 承担滚动、`.composerSeat`（`position: sticky; bottom: 0`）贴住可视底部并由 `scroller.clientHeight` 更新 `--dsh-conversation-viewport-height`。
2. 核对 `packages/company-pack/src/client/ui/styles.ts:1379-1392`：`.wk-hq-cultivation-chat` 使用默认 `display: block` 且仅有 `max-height: calc(100vh - 140px)` 而没有显式有限 `height` 及 `display: flex; flex-direction: column`。因此当对话较长时，`min-height: 0` 的内嵌 `flex: 1` 子树无法收缩限高，外层成为滚筒，`.composerSeat` 失去可视吸底效果。

## 根因与证据

为 `.wk-hq-cultivation-chat` 设置 `max-height` 却未设置 `display: flex; flex-direction: column; height` 约束，破坏了 DSH 内嵌 `ConversationContent` 对有界 flex 父级容器的布局依赖。

## 失败类与同类排查

- 失败类：**外嵌容器 CSS 盒模型不满足被嵌入组件 flex 限高契约**。
- 同类排查：DSH 原生侧栏聊天样式表 `SidebarChat.module.css` 用了 `display: flex; height: 100%; min-height: 0`；`.wk-hq-cultivation-chat` 与 `.wk-cult-chat`（如还存在类似容器）需逐一核对。

## 修复方案与范围

- 将 `.wk-hq-cultivation-chat`（桌面视图）设置为 `display: flex; flex-direction: column; height: calc(100vh - 140px); min-height: 360px;` 并让内嵌槽位包裹层正确 `flex: 1; min-height: 0; overflow: hidden;`，由 DSH 原生 `.scrollBody` 承担滚动并保住 `.composerSeat` 可视吸底。
- 零改 `vendor/dsh/`。

## 已修判定

- 在 HQ「培养工坊」内嵌聊天中产生超长 20+ 条对话消息后，输入框始终停靠保持在培养面板右侧视口底部可见，`.scrollBody` 独立滚动且 `--dsh-conversation-viewport-height` 等于可见视口高度。

## 修复证据

- 改动面：`packages/company-pack/src/client/ui/styles.ts`
- 红：`.wk-hq-cultivation-chat` 缺有界 `height` 与 flex 列盒模型致内嵌对话输入框掉出可视底部；运行 `npx vitest run tests/client/ui/client-css.spec.ts` 中 `BUG-487` 相关断言红
- 绿：补齐 `display: flex; flex-direction: column; height: calc(100vh - 140px)` 及子包装 `flex: 1; min-height: 0`；同一命令 `npx vitest run tests/client/ui/client-css.spec.ts` 全绿
- 提交：commit 7235e2b6
