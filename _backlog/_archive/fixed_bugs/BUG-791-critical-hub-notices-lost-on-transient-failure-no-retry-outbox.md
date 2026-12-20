---
status: 已修
severity: P1
opened: 2026-12-20
---

# BUG-791：关键异步通知（owner-answer / 回执）只发一次，Hub 5xx/超时后直接丢弃、无 outbox/重试

> 严重级别：P1（重要）｜发现：2026-12-20｜状态：已修｜授权：用户 2026-12-20「终极目标所有bug都要修好」｜审查：agent（独立盲审）— blind-review-2b-fixes：复审 BLOCKERS 0（2026-12-20）
>
> **留痕**：Note [2026-12-20-part2-2b-reliability-hardening.md](../../../notes/implemented/bug-fix/2026-12-20-part2-2b-reliability-hardening.md)

## 症状
多条关键协作通知走 `postHubNotice` 单次请求，调用端 catch 后只写 warn 日志，没有持久 outbox、没有重试、没有失败状态：`owner-answer-relay`（`owner-answer-relay.ts:104-119`）与 `DutyShell.onOwnerAnswer`（`duty-host.ts:138-157`）、`request_signoff` 的 `signoff-receipt`（`signoff-tool.ts:213-236`）、`emitSuggestionReceipt`（`cultivation.ts`）都如此。Hub 短暂 5xx/网络中断（或 30s 超时）就会永久丢掉 owner 的答复/签字回执/建议回执；其中 owner-answer 丢的是发给请求方的真实决定。实测 relay 的 fetch 失败一次后 `onError` 1 次、再等 150ms 无任何重试。

## 运行面
`host`（`packages/company-pack/src/host/company-node/owner-answer-relay.ts:104-119`、`duty-host.ts:136-158`、`signoff-tool.ts:213-236`、`cultivation.ts` 的 `emitSuggestionReceipt`）。

## 复现
```sh
node --import tsx/esm -e "
import { startOwnerAnswerRelay } from './packages/company-pack/src/host/company-node/owner-answer-relay.ts'
let listener; let fetches = 0; let errors = 0
const stop = startOwnerAnswerRelay({ subscribe: (fn) => { listener = fn; return () => {} }, seat: 'cfo', hubUrl: 'http://hub.local', token: 'tok', fetchImpl: async () => { fetches += 1; throw new Error('hub down') }, onError: () => { errors += 1 } })
const prior = [
  { type: 'user/message', data: { source: { kind: 'company-consult', from: 'ceo', threadKey: 'ceo-root', consultId: 'c-1' } } },
  { type: 'tool/call', data: { name: 'ask_user_question', callId: 'call-9' } },
]
const session = { id: 'duty-cfo-1', snapshotEvents: () => prior }
listener(session, { type: 'turn/start', data: { turn: 1 }, seq: 1 })
listener(session, { type: 'user/message', data: { id: 'owner-msg', source: { kind: 'user-question-reply', callId: 'call-9' } }, seq: 2 })
listener(session, { type: 'assistant/message', data: { turn: 1, message: { content: [{ type: 'text', text: 'Yes, approved.' }] } }, seq: 3 })
listener(session, { type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } }, seq: 4 })
await new Promise(r => setTimeout(r, 150))
console.log({ fetches, errors })
stop()
"
```
实跑输出：
```text
{ fetches: 1, errors: 1 }
```

## 根因与证据
- `owner-answer-relay.ts:104-119` 用 `void postHubNotice(...).catch(...)`，失败只回调 `onError`；`ownerAnswerRelay` 不保存待重试项，后续重试只有在 **下一个** owner-answer 事件发生才可能（且不会重发旧的）。
- `postHubNotice` 自身（`hub-duty.ts:48-65`）只 `if (!response.ok) throw`；没有 outbox；调用方 `duty-host.ts:153-157`、`signoff-tool.ts:231-235`、`cultivation.ts` 的 receipt 分支都把错误吞为 warn。
- 实测一次 5xx 失败后 150ms 无重试，`fetches` 仍为 1。
- （对比：命令型 `/deliverables request-signoff` 与 `duty-correct` 返回 error 让用户重试；这里列举的发送方没有用户可重试的入口。）

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#8`（并发/网络韧性）＋ `#6`（持久化事件）。
- 同类排查：所有 `postHubNotice` 调用点：`duty-host.ts` 的 owner-answer、`owner-answer-relay`、`signoff-tool` 的 receipt、`cultivation.ts` 的 suggestion-receipt/duty-correct 等。`hub-duty` worker 的 `postResult` 也只在 handleConsult 的 promise 里 catch，无重试。应统一做一个持久 outbox（至少 owner-answer/receipts）。

## 修复方案与范围
- 根因方向（找 bug 阶段暂不动代码）：为关键通知写入持久 outbox（含 dedupKey）并重试直到 ack/成功；或由 Hub 的幂等 dedup 承接客户端重试；失败时保留 pending 状态并给 UI 可见。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（owner-answer 事件交付契约）。

## 已修判定
- `postHubNotice` 对 5xx/abort 传输失败做有界重试（最多 3 次、固定退避 150/450ms），同 `dedupKey` 幂等；最终失败由 `postHubNoticeDurably` 写入 `.dsh-company/collaboration-notice-outbox.json`（按 dedupKey 去重、上限 100），duty-host 每 5s `flushHubNoticeOutbox` 重发；全部 `postHubNotice` 调用点（owner-answer、suggestion/receipt、duty-correction、request-signoff、signoff-receipt）走 durable；
- 回归：fetch 先 503 后 200 同 dedupKey 成功；durable 失败入 outbox → 后续 flush 用同 dedupKey 送达并清空。

## 修复证据

- 改动面：`packages/company-pack/src/host/company-node/hub-duty.ts`
- 改动面：`packages/company-pack/src/host/company-node/hub-notice-outbox.ts`
- 改动面：`packages/company-pack/src/host/company-node/duty-host.ts`
- 红：修复前同一 `pnpm test tests/host/company-node/hub-duty.spec.ts` 中 BUG-791 的回归断言为红（旧逻辑见本卡复现）。
- 绿：修复后同一 `pnpm test tests/host/company-node/hub-duty.spec.ts` 通过。
- 提交：commit 30c1004c2767980949c268f2fdd20572feba68a9
