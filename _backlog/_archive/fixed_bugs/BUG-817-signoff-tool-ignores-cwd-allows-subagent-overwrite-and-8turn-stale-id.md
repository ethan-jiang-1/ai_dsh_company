---
status: 已修
severity: P1
opened: 2026-12-20
---

# BUG-817：`request_signoff` 忽略 `session.header.cwd`、允许子代理 `never` 覆写人类签核，且回扫 8 轮旧消息

> 严重级别：P1（重要）｜发现：2026-12-20｜状态：已修｜授权：用户 2026-12-20「终极目标所有bug都要修好」｜审查：agent（独立盲审）— Batch B 三轮盲审：BLOCKERS 0（2026-12-20）
>
> **留痕**：Note [2026-12-20-multi-node-hub-duty-and-docs-hardening.md](../../../../notes/implemented/bug-fix/2026-12-20-multi-node-hub-duty-and-docs-hardening.md)

## 症状
`signoff-tool.ts` 存在三处耦合缺陷：
1. **忽略 `session.header.cwd` 与目标写闸**：副工作区 B 或未锚定目录（`$HOME`）中的 `cfo` 调 `request_signoff` 时，`resolveCompanySessionRoot` 未传 `cwd`，永远落到启动工作区 A 写入 `signoffs/<role>.md`、关闭 A 的 `collaboration-inbox.json` 并发出 A 的 Hub 回执（也不检查 `targetWorkspaceWriteBlockReason`）；
2. **委派子代理静默销毁人类签核**：子代理继承角色 preset 且 `approvalPolicy: 'never'`（`child-agent.ts:244`），`ctx.approval.request()` 直接返回 `'rejected'`；`signoff-tool.ts` 未要求 `delegationDepth === 0` 且把 `'rejected'`/`'cancelled'`/`'unavailable'` 同样落盘覆写已有 `allowed-once` 文件，并关闭待审批请求发送拒绝回执；
3. **回扫 8 轮旧用户消息误判/丢弃审批**：持久化会话中后续 7 轮无关本地签核仍会提取 Turn 1 的 `[signoff-request: ...]`——若已结案则 `ctx.approval.request()` 获批后被判 `stale-request-id` 丢弃；若仍 open 则误将无关签核当成旧请求批准并广播错误 Hub 回执。

## 运行面
`host`（`packages/company-pack/src/host/commands/signoff-tool.ts` 与 `vendor/dsh` `subagent` / `user-approval` 契约）。

## 复现
静态核对（源码实证，未在本轮起真 HITL 审批流复跑）：
```sh
rg -n -C 5 "resolveCompanySessionRoot|recentUserMessageTexts|matchOpenSignoffRequest" packages/company-pack/src/host/commands/signoff-tool.ts
rg -n "approvalPolicy:" vendor/dsh/packages/subagent/subagent/src/child-agent.ts
rg -n "effectivePolicy" vendor/dsh/packages/interaction/user-approval/src/index.ts
```
核对结果：`signoff-tool.ts:204-206` 省略 `cwd`；`:51-75` 回扫最多 8 条历史 `user/message`；`:202` 在校验 `match.kind` 之前就先调 `ctx.approval.request()`；`:231-267` 无 `delegationDepth === 0` 校验且全分支落盘覆写。

## 根因与证据
- `packages/company-pack/src/host/commands/signoff-tool.ts:51-75, 187-267`：缺失 `cwd` 锚点、缺失 `targetWorkspaceWriteBlockReason`、缺失 `delegationDepth === 0` 与非批准结果保护、先弹窗审批再校验 `match.kind`、跨 8 轮盲搜 `[signoff-request:]`。
- `vendor/dsh/packages/subagent/subagent/src/child-agent.ts:244`：子代理默认 `approvalPolicy: 'never'`。
- `vendor/dsh/packages/interaction/user-approval/src/index.ts:294`：策略为 `'never'` 时直接返回 `'rejected'`。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#4`（工具契约）与 `#6`（签核记录与收件箱持久化）。
- 同类排查：现有 `tests/host/commands/signoff-file.spec.ts` 仅单工作区、单轮 `user/message`、桩定返回 `'allowed-once'`，未覆盖副工作区 `header.cwd`、子代理 `'rejected'` 与多轮会话。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码）：`resolveCompanySessionRoot` 传入 `cwd: exec.agent.session?.header?.cwd` 并校验 `targetWorkspaceWriteBlockReason(root)`；禁止 `delegationDepth > 0` 调用（或拒写）；将 `matchOpenSignoffRequest` 校验移至 `ctx.approval.request()` 之前；`requestId` 仅从显式参数或当前最新一轮用户消息提取且校验 `line`/slug 一致；区分 `'cancelled'`/`'unavailable'` 与人类显式决策，禁止覆写已批准记录。不改 `vendor/dsh/`。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（跨工作区签核污染、人类审批被子代理覆写或静默丢弃）。

## 已修判定
- 副工作区 `cfo` 签核仅落盘副工作区且受 `targetWorkspaceWriteBlockReason` 阻断；
- 委派子代理调 `request_signoff` 被拒绝且不覆写已有 `allowed-once` 或关闭 inbox 请求；
- Turn 2 无关签核不受 Turn 1 `[signoff-request:...]` 干扰；补齐三类单测。

## 修复证据

- 改动面：`packages/company-pack/src/host/commands/signoff-tool.ts`
- 改动面：`packages/company-pack/src/host/company-node/collaboration-copy.ts`
- 红：修复前同一 `pnpm test tests/host/commands/signoff-file.spec.ts` 对应 BUG 回归断言为红（旧实现忽略 session.header.cwd 与写闸、允许子代理覆写人类签核、先弹窗再验请求且回扫 8 轮旧消息。）。
- 绿：修复后同一 `pnpm test tests/host/commands/signoff-file.spec.ts` 通过（传入 header.cwd 与写闸校验、阻断子代理、前置 matchOpenSignoffRequest、仅扫最新一轮且 cancelled/rejected 不破坏既有 allowed-once。）。
- 提交：commit 9bd4117a930dd64c2a04e4d0baa5df93cef0573c
