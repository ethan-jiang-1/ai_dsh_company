---
status: 已修
severity: P2
opened: 2026-11-28
---

# BUG-423：`session-diagnose` 监听不存在的影子事件 `user-questions/request` 致 `pendingQuestions` 恒为 0，且队友会话丢失角色身份与父子联动

> 严重级别：P2（一线诊断工具失真：`pnpm diagnose` 在真实会话暂停等待 `ask_user_question` 时仍报 `pendingQuestions=0`，无法识别卡在用户问询；队友会话只印 `PRESET ceo` 隐藏真实成员名与父会话关系，无法从 Lead 会话自动穿透诊断整场多角色动议）｜发现：2026-11-28｜状态：已修（`5ba430dd`）｜审查：独立只读盲审两轮通过（`2c769f73-2aa5-4eab-b8f0-6e1e4f2ddab0`，0 阻断）｜留痕：[批次 Note](../../../notes/implemented/bug-fix/2026-11-28-round4-ux-and-runtime-bugfixes.md)

## 症状

1. **`tools/lib/session/session-diagnose.mjs` 消费了不存在的影子事件名 `user-questions/request`**：
   - 第 152 行仅在 `type === 'user-questions/request'` 时向 `summary.pendingQuestions` 写记录；
   - 但 DSH 真实持久化会话 JSONL 中**从未落盘过 `user-questions/request` 事件**（`user-questions/request` 仅存在于客户端实时 RPC 观察通道）；真实持久化事件为 `tool/call`（`data.name === 'ask_user_question'`）配对 `user/message`（`source.kind === 'user-question-reply'`）或 `tool/result`（host 侧 `company-session-pulse.ts:10` 已按真实事件实现）；
   - **真实跑测证据**：2026-11-28 `session-8c9a7da7-89f7-4403-9bc0-05a53c3a4ff9` 全程调用两次 `ask_user_question` 并在第一次暂停等待人类回答期间运行 `pnpm diagnose`，`pendingQuestions` 报告为 `0`（且回答后历史上也完全看不到问询轮次）。
2. **`diagnose-probe.mjs` / `session-diagnose.mjs` 丢失队友角色身份与父子拓扑**：
   - 对被 spawn 的队友会话（`cmo` = `3aa9ea4e-...`、`vp-eng` = `617bc7a6-...`）跑 `pnpm diagnose`，摘要首行均只显示 `PRESET ceo`（未读 `parentSession` / `delegationDepth` / 父会话 `team/member` 名册或 `subagent/catalog` 标签），肉眼无法区分该会话是 CEO 还是被派出的 CMO / VP-Eng；
   - 对 Lead 会话跑 `pnpm diagnose` 时不展示其通过 `subagent/catalog` / `team/member` 拉起的子会话 ID、终态与错误汇总，排查多角色失败必须手动解包 JSONL 翻 UUID 再逐个重跑。

## 运行面

- **面 = tooling**：
  - [session-diagnose.mjs](../../../tools/lib/session/session-diagnose.mjs#L51-L62)
  - [session-diagnose.mjs](../../../tools/lib/session/session-diagnose.mjs#L152-L168)
  - [diagnose-probe.mjs](../../../probes/analyze/diagnose-probe.mjs#L1-L120)
  - [session-diagnose.spec.ts](../../../tests/session/session-diagnose.spec.ts#L1-L40)

## 复现

```sh
pnpm test tests/session/session-diagnose.spec.ts
```

1. 查看 [session-diagnose.spec.ts](../../../tests/session/session-diagnose.spec.ts#L23)：测试夹具手造了影子事件 `{ type: 'user-questions/request', ... }`，未对账真实 DSH 会话日志事件类型。
2. 构造真实形状事件流：`turn/start` → `tool/call { name: 'ask_user_question', callId: 'c1', arguments: '{"questions":[{"question":"确认边界?"}]}' }`（尚无对应 `tool/result`），调用 `summarizeSessionEvents`：`pendingQuestions` 返回 `[]`。
3. 构造含 `parentSession` / `delegationDepth: 1` 的队友会话头与含 `subagent/catalog` / `team/member` 的 Lead 事件流：`summarizeSessionEvents` 输出不包含 `parentSession` / `delegationDepth` / `children`。

## 根因与证据

1. [session-diagnose.mjs](../../../tools/lib/session/session-diagnose.mjs#L152-L157)：混用了客户端实时总线事件名 `user-questions/request` 与持久化会话 JSONL 事件集（对比 [company-session-pulse.ts](../../../packages/company-pack/src/host/delegation/company-session-pulse.ts#L8-L12) 明确标注只消费 `KNOWN_SESSION_EVENT_TYPES` 中的 `tool/call(ask_user_question)` ↔ `tool/result` / `user/message(user-question-reply)`），且单测夹具复刻了该影子事件，导致测试绿而实盘盲。
2. [session-diagnose.mjs](../../../tools/lib/session/session-diagnose.mjs#L55-L61)：`summary.session` 仅提取 `id`/`cwd`/`preset`/`createdAt`，丢弃了 `header.parentSession`、`header.delegationDepth` 及事件流中的 `subagent/catalog`、`team/member` 名册信息。

## 失败类与同类排查

- **失败类**：测试夹具与诊断解析器共同使用影子事件名（第二事实源），脱离上游真实持久化事件 Schema。
- **同类排查**：同轮通过 `git grep "user-questions/request"` 核对全仓：client 侧 `attention-observers.ts` 消费的是实时 RPC 事件（属真实远端通道）；`tools/lib/session/session-diagnose.mjs` 与 `tests/session/session-diagnose.spec.ts` 是全仓唯一把该事件名误当持久化日志事件的地方。

## 已修判定

- `session-diagnose.mjs` 改用真实持久化事件配对追踪未答问询（`tool/call` `ask_user_question` 开启，对应 `tool/result` 或 `user/message(source.kind === 'user-question-reply')` 消除；提取 `arguments.questions` 首题与数量，不再依赖影子事件 `user-questions/request`）；
- `session-diagnose.mjs` 透出 `parentSession`、`delegationDepth` 及从 `team/member` + `subagent/catalog` 折叠的子会话清单（成员名 / childId / label / phase），`diagnose-probe.mjs` 清晰打印角色/层级与子会话指针；
- `tests/session/session-diagnose.spec.ts` 改用真实持久化事件夹具验证（覆盖「悬停待答」与「已答清零」两态及父子元数据提取），先红后绿。

## 修复证据

- 改动面：`tools/lib/session/session-diagnose.mjs` · `probes/analyze/diagnose-probe.mjs` · `tests/session/session-diagnose.spec.ts`
- 红：`pnpm -s exec vitest run tests/tools/ tests/session/session-diagnose.spec.ts tests/repo/structure/layering.spec.ts && pnpm test:checks` 失败（仅监听影子事件 `user-questions/request` 导致真实 `tool/call(ask_user_question)` `pendingQuestions` 为 `[]`，且 `parentSession` / `delegationDepth` / `children` 缺失）。
- 绿：`pnpm -s exec vitest run tests/tools/ tests/session/session-diagnose.spec.ts tests/repo/structure/layering.spec.ts && pnpm test:checks` 全数通过（Vitest 34 份 spec 438/438 通过，`test:checks` 12/12 通过），`pnpm typecheck` / `pnpm lint` / `pnpm dup` 均通过。
- 提交：commit 5ba430dd
