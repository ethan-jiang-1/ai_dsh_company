---
status: 已修
severity: P1
opened: 2026-12-13
---

# BUG-679：`registerSubagentChatTitle` 冷启标题永不随投影刷新，且双重嵌套 `slots.inject` 在槽位重挂时抛未捕获异常

> 严重级别：P1（重要）｜发现：2026-12-13｜状态：已修｜审查：agent（独立盲审）— 9234c6b9 判据 B 通过
>
> **留痕**：commit 9234c6b9

## 症状

在真实 `SlotTestRuntime` / `SlotRegistry` + `LocaleRuntime` + React DOM 环境下运行 `BUG-668` 现行修法 `registerSubagentChatTitle`（`packages/company-pack/src/client/ux/subagent-chat-title.tsx`），复现两处实测故障：
1. **冷启后页签标题永久停留在中性词，不随 `subagent.label` / 标题更新**：当子代理会话最初处于冷启无标签态（渲染为 `成员对话` / `Member chat`）后，真实 `sessions` store 写入子会话 `projectionValues.subagent.label = "VP-Eng Follow-up Audit"` 并通知全部订阅者，`SubagentChatTitleChip` 渲染的 DOM 文本仍死锁在 `"Member chat"`，不会刷新为角色标签；
2. **宿主右栏重建 / HMR 重声明 `sidebar.right.pane.tab.title` 时泄漏监听并抛出未捕获异常**：`registerSubagentChatTitle` 将已经内含 `slots.inject` 的 `registerCompanySlot` 再次套在外层 `scoped.slots.inject('sidebar.right.pane.tab.title', ...)` 回调内并丢弃内层 disposer（`return []`）。只要宿主右栏（`sidebar.right.pane.tab.title`）折叠销毁并重新声明，泄漏的内层 `slots.inject` 会与外层同时向同一 keyed 槽位重注 `@deepseek-ai/dsh-client-ui-subagent`，在 `queueMicrotask` 中连续抛出未捕获异常 `Error: keyed slot "sidebar.right.pane.tab.title" already has an entry for key "@deepseek-ai/dsh-client-ui-subagent" at priority 0`。

## 运行面

client `sidebar.right.pane.tab.title` 槽位注册与响应式渲染（`packages/company-pack/src/client/ux/subagent-chat-title.tsx`、`packages/company-pack/src/client/index.ts`）。

## 复现

使用真实 `SlotTestRuntime`、`SlotRegistry`、`LocaleRuntime` 与 `renderSlot` 在 happy-dom 下实测：

`pnpm exec vitest run --reporter=verbose --config runtime/tmp/exp-2026-12-13/vitest.tmp.config.ts`

实测输出：

```text
TEST_A_RESULT: count1=1 afterCollapse=0 count2=1 count3=1
...
TEST_B_RESULT: initial="成员对话" afterEn="Member chat" afterProj="Member chat"

Vitest caught 2 unhandled errors during the test run.
Error: keyed slot "sidebar.right.pane.tab.title" already has an entry for key "@deepseek-ai/dsh-client-ui-subagent" at priority 0 (registered by root) — register at a different priority to shadow it (lowest renders)
  at SlotCore.register (vendor/dsh/packages/client/ui-slots/src/index.ts:1288:17)
  ...
  at packages/company-pack/src/client/contract/company-slot-register.ts:131:45
```

## 根因与证据

1. **`SubagentChatTitleChip` 未经 `useSessions` 订阅 React store**：`packages/company-pack/src/client/ux/subagent-chat-title.tsx:106-112` 仅消费 `useTabInfo()` 与注入的 `resolveSubagentChatTitle(tab.contentId)`，后者在 `subagent-chat-title.tsx:121` 闭包调用 `sessions.getSnapshot()`（非响应式快读），因此当异步投影 `projectionValues.subagent.label`、`subagentCatalog` 或子会话 `title` 到位时组件完全收不到重渲染信号（注：实测 `setLocale('en')` 因 `SlotRenderer` 重渲染加上 `locale.bind` 动态取词可切换到 `"Member chat"`，但 `sessions` 更新仍完全不触发刷新）。
2. **`registerSubagentChatTitle` 双重嵌套 `slots.inject` 且丢弃内层 disposer**：`packages/company-pack/src/client/ux/subagent-chat-title.tsx:122-133` 外层调用 `scoped.slots.inject('sidebar.right.pane.tab.title', ...)`，回调内又调用 `registerCompanySlot(...)`（见 `packages/company-pack/src/client/contract/company-slot-register.ts:131`，内部对 `slots.inject` 发起第二次注册且绑在 `SlotRegistry` 持有的插件根 `ctx` 上）并返回 `[]`。当 `'sidebar.right.pane.tab.title'` 声明折叠并重声明（例如右栏面板重建或 HMR 重载）时，每次重声明都会叠加一枚未清理的内层 `slots.inject` 控制器，并发重注同一 keyed 槽位直接触发 `SlotCore.register` 冲突异常。

## 失败类与同类排查

- **失败类**：#2 上游契约与生命周期失配（双重 `slots.inject` 泄漏 + 非响应式 store 快照导致运行时空白/错标与微任务崩溃）。
- **同类排查**：已全仓检索 `packages/company-pack/src/client/` 全部 `slots.inject(` 调用点，确认仅 `subagent-chat-title.tsx:122-133` 一处将 `registerCompanySlot`（内含 `slots.inject`）嵌套在另一层 `slots.inject` 回调内；其余如 `register-s1-ux.ts:190` 均为服务级 `ctx.inject(['slots', ...])` 后调用单层 `registerCompanySlot`（无嵌套问题）。另外 `tests/client/ux/subagent-chat-title.spec.ts:147-156` 此前仅测了静态 `sessions` 快照与纯函数返回值，未用真实 `useSessions` + 异步投影更新及声明折叠重挂验证组件面。

## 修复方案与范围

- **改动面**：`packages/company-pack/src/client/ux/subagent-chat-title.tsx`、`packages/company-pack/src/client/index.ts`（及 `tests/client/ux/subagent-chat-title.spec.ts`）。取消外层重复 `scoped.slots.inject`，直接调用一次 `registerCompanySlot`；在 `SubagentChatTitleChip` 中直接通过 `PropsRuntime` 提供的 `useSessions` 订阅 `byId` / `projectionsBySession`（与 `t` 取 `PropsLocale` 响应式翻译），在 React 渲染期驱动 `subagentChatTitle` 自动刷新。
- **不改面**：`vendor/dsh/` 零字节；不恢复 `sidebarRightTabs.register({ kind: 'subagentchat' })` 以免重犯 `BUG-668`。
- **材料性判断**：高可见 UX 标题冻结与右栏重挂时未捕获微任务崩溃（P1），修复需补真实 `SlotTestRuntime` 重声明无异常与异步 `setSessionProjection` 实时刷新回归用例。

## 已修判定

- 对 `sidebar.right.pane.tab.title` 执行多次折叠销毁与重声明后，槽位登记条数恒为 1 且零未捕获异常。
- 先渲染冷启无标签的 `SubagentChatTitleChip`（中性词），随后异步写入子会话 `projectionValues.subagent.label` 或父 `subagentCatalog`，组件 DOM 文本无需手动重开页签即自动更新为真实角色标题。

## 修复证据

- 改动面：`packages/company-pack/src/client/ux/subagent-chat-title.tsx`、`packages/company-pack/src/client/index.ts`
- 红：`pnpm test tests/client/ux/subagent-chat-title.spec.ts`（座位读一次性 `getSnapshot()` 时投影晚到后仍显示中性词；外层再套 `slots.inject` 时折叠重声明抛 `already has an entry for key`，运行报 2 个未捕获错误）
- 绿：`pnpm test tests/client/ux/subagent-chat-title.spec.ts`（同一命令；`useSessions` 订阅后 `VP-Eng Follow-up Audit`/`Q3 Audit Follow-up` 自动刷新，`root.release()` 两轮重声明后登记条数恒为 1 且零未捕获异常）
- 提交：commit 9234c6b9
