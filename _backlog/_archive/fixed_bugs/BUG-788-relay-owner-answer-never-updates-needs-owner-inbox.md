---
status: 已修
severity: P1
opened: 2026-12-20
---

# BUG-788：重启后经 `owner-answer-relay` 到达的迟答不更新本地 inbox，`needs-owner` 永远挂在桶 1

> 严重级别：P1（重要）｜发现：2026-12-20｜状态：已修｜授权：用户 2026-12-20「终极目标所有bug都要修好」｜审查：agent（独立盲审）— blind-review-2b-fixes：复审 BLOCKERS 0（2026-12-20）
>
> **留痕**：Note [2026-12-20-part2-2b-reliability-hardening.md](../../../notes/implemented/bug-fix/2026-12-20-part2-2b-reliability-hardening.md)

## 症状
2B-2 新增的 `dutyAnswered` inbox 在 `DutyShell.onOwnerAnswer` 里更新为 `owner-answered`；但**晚答的另一条路径** `startOwnerAnswerRelay`（Host 重启/原 consult 等待已结束后的 owner-answer，也是 design 里常驻的 relay）只 `postHubNotice` 纯文本通知，**没有 ownerWorkspace / inbox 参数，也不调用 updateCollaborationInbox**。因此：Host 重启后，用户对着值班会话里的 pending question 作答 → relay 成功通知了原请求方，但该节点自己的 inbox 里该 consult 的 `status` 仍为 `needs-owner`。HQ 的四桶（以及 `actionableCount`）会一直把这条旧问题当待办；owner 已经答过，却还提醒“待答”。

## 运行面
`host`（`packages/company-pack/src/host/company-node/owner-answer-relay.ts:100-120`；`duty-host.ts` 注册 relay 时只传 subscribe/seat/hubUrl/token/onError，没有 workspace/inbox 更新钩子）。

## 复现
```sh
node --import tsx/esm -e "
import { mkdirSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { startOwnerAnswerRelay } from './packages/company-pack/src/host/company-node/owner-answer-relay.ts'
import { readCollaborationInbox, writeCollaborationInbox } from './packages/company-pack/src/host/company-node/collaboration-inbox-store.ts'
import { EMPTY_COLLABORATION_INBOX } from './packages/company-pack/src/lib/company/collaboration-inbox.ts'
const ws = mkdtempSync(join(tmpdir(), 'r1-relay-inbox-')); mkdirSync(join(ws, '.dsh-company'), { recursive: true })
writeCollaborationInbox(ws, { ...EMPTY_COLLABORATION_INBOX, dutyAnswered: [{ consultId: 'c-1', dutySessionId: 'duty-cfo-1', fromSeat: 'ceo', threadKey: 'ceo-root', promptSummary: 'Should we sign?', replySummary: 'needs owner', status: 'needs-owner', updatedAt: 't' }] })
const prior = [
  { type: 'user/message', data: { source: { kind: 'company-consult', from: 'ceo', threadKey: 'ceo-root', consultId: 'c-1' } } },
  { type: 'tool/call', data: { name: 'ask_user_question', callId: 'call-9' } },
]
let listener; let notices = 0
const stop = startOwnerAnswerRelay({ subscribe: (fn) => { listener = fn; return () => {} }, seat: 'cfo', hubUrl: 'http://hub.local', token: 'tok', fetchImpl: async () => { notices += 1; return new Response(JSON.stringify({ ok: true, message: { id: 'n' } }), { status: 200 }) } })
const session = { id: 'duty-cfo-1', snapshotEvents: () => prior }
listener(session, { type: 'turn/start', data: { turn: 1 }, seq: 1 })
listener(session, { type: 'user/message', data: { id: 'owner-msg', source: { kind: 'user-question-reply', callId: 'call-9' } }, seq: 2 })
listener(session, { type: 'assistant/message', data: { turn: 1, message: { content: [{ type: 'text', text: 'Yes, approved.' }] } }, seq: 3 })
listener(session, { type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } }, seq: 4 })
await new Promise(r => setTimeout(r, 30))
console.log({ notices, status: readCollaborationInbox(ws).dutyAnswered[0].status })
stop()
"
```
实跑输出：
```text
{ notices: 1, status: 'needs-owner' }
```

## 根因与证据
- `owner-answer-relay.ts:100-120`：relay 构造 `owner-answer` body 并 postHubNotice，没有 `workspace` 或 inbox 参数，也无任何 `updateCollaborationInbox` 调用；`OwnerAnswerRelayOptions`（`36-47`）也没有 workspace。
- `duty-host.ts:229-244` 里 `startOwnerAnswerRelay({...})` 只传 subscribe/seat/hubUrl/token/onError；只有同一文件 `120-143` 的 `onOwnerAnswer`（DutyShell 内存 watcher）会写 inbox `status: 'owner-answered'`。
- 证据：模拟真实 owner-answer 事件序列（company-consult → ask_user_question → user-question-reply → turn end）后 relay 发了 1 条 notice，但 inbox 上的状态仍是 `needs-owner`。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#6`（事件/持久化一致性）＋ `#9`（四桶 UI 过期状态）。
- 同类排查：同样的 `needs-owner` 状态还会在 consult 超时、session 归档后遗留；`deriveFourBuckets` 没有 TTL/验证。`DutyShell.onOwnerAnswer` 与 relay 对同一事件双路径，状态更新只在其中一条。

## 修复方案与范围
- 根因方向（找 bug 阶段暂不动代码）：relay 成功发送 owner-answer 后（或统一在 owner-answer 事件出口）也按 consultId 更新本地 inbox `dutyAnswered` 为 owner-answered；或让 inbox 状态订阅者统一消费 owner-answer 成功事件。两条路径必须等价。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**否**（内部状态同步修复型）。

## 已修判定
- Host 重启后经 relay 的 owner-answer 成功时，本地 inbox 对应 consult 的状态变为 `owner-answered`、四桶不再把它算待办；与 DutyShell 路径效果一致；
- 回归用例覆盖 relay-only 路径（无内存 watcher）红→绿。

## 修复证据

- 改动面：`packages/company-pack/src/host/company-node/owner-answer-relay.ts`
- 改动面：`packages/company-pack/src/host/company-node/duty-host.ts`
- 红：修复前同一 `pnpm test tests/host/company-node/owner-answer-relay.spec.ts` 中 BUG-788 的回归断言为红（旧逻辑见本卡复现）。
- 绿：修复后同一 `pnpm test tests/host/company-node/owner-answer-relay.spec.ts` 通过。
- 提交：commit 4d41d8bc4e3b458b7956e2df68d440dc24656445
