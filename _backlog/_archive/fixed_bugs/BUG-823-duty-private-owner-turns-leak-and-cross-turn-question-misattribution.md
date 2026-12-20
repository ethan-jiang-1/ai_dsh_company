---
status: 已修
severity: P1
opened: 2026-12-20
---

# BUG-823：值班会话中 owner 私人后续轮次经 Hub 泄露并唤醒远端，且跨轮次误归属挂起问题

> 严重级别：P1（重要）｜发现：2026-12-20｜状态：已修｜授权：用户 2026-12-20「终极目标所有bug都要修好」｜审查：agent（独立盲审）— Batch B 三轮盲审：BLOCKERS 0（2026-12-20）
>
> **留痕**：Note [2026-12-20-multi-node-hub-duty-and-docs-hardening.md](../../../../notes/implemented/bug-fix/2026-12-20-multi-node-hub-duty-and-docs-hardening.md)

## 症状
在同一个 `duty-<hash>-g1` 会话中混合远端 consult 与 owner 私人追问时，存在三处串话与丢答缺陷：
1. **`ownerTextFallbackOrigin` 不清 `origin` + 正则误匹配过去时**：Turn 1 来自 `ceo` 的 consult `c1` 后，Turn 2 owner 回答完且助手回“已记录 CFO 本人批准…”，Turn 3 owner 在同一会话问私人底价问题时，`ownerTextFallbackOrigin` 仍保留 `origin = c1` 并命中 `dutyNeedsOwnerText`（`本人批准`），以全新 `dedupKey` 把 **Turn 3 私人回答外发 Hub 并唤醒 `ceo`**；
2. **`ownerAnswerOrigin` 跨轮次穿透**：Turn 1 consult `c1` 正常结束后，Turn 2 owner 自行对话触发 `ask_user_question`，Turn 3 回复时 `ownerAnswerOrigin` 越过 Turn 2 的 `user/message` 与 `turn/end` 绑回 `c1`，把 owner 私密回答转发给 `ceo`；
3. **`DutyConsultTracker` 不校验 `turn`**：Consult #1 的挂起 `tool/result(pending)` 被 Consult #2 的 tracker 吸收，导致已干净完成 tier1 的 Consult #2 被错标 `needs-owner` 并绑定错误 `consultId`；此外连续 steer 提交两个问题答复时单槽 `state.tracker`/`state.origin` 被覆盖丢答，`DutyShell.watchOwnerAnswer` 在 `agent.ctx` 上泄漏监听（无 `dispose()`）。

## 运行面
`lib` + `host`（`duty-owner-answer.ts`、`owner-answer-relay.ts`、`duty-consult.ts` 与 `duty-shell.ts`）。

## 复现
HEAD `79963262` 动态实跑（`ownerTextFallbackOrigin`、`ownerAnswerOrigin` 与 `DutyConsultTracker` 均在真实 DSH 事件形状 `data.message.content` / `data.reason.kind === 'completed'` 下复现）：
```sh
node --import tsx/esm -e "
import { ownerTextFallbackOrigin, ownerAnswerOrigin } from './packages/company-pack/src/lib/company/duty-owner-answer.ts'
import { DutyConsultTracker } from './packages/company-pack/src/lib/company/duty-consult.ts'
const src = { kind: 'company-consult', from: 'ceo', threadKey: 'ceo-s1', consultId: 'c1' }
const events = [
  { type: 'user/message', data: { source: src, content: [{ type: 'text', text: 'check margin' }] } },
  { type: 'assistant/message', data: { message: { content: [{ type: 'text', text: '需要 CFO 本人批准。' }] } } },
  { type: 'turn/end', data: { reason: { kind: 'completed' } } },
  { type: 'user/message', data: { source: { kind: 'user' }, content: [{ type: 'text', text: 'approved 15%' }] } },
  { type: 'assistant/message', data: { message: { content: [{ type: 'text', text: '已记录 CFO 本人批准 15% 折扣的决定。' }] } } },
  { type: 'turn/end', data: { reason: { kind: 'completed' } } },
]
console.log('fallbackTurn3:', ownerTextFallbackOrigin(events))
console.log('answerOriginCrossTurn:', ownerAnswerOrigin([...events, { type: 'user/question-request', data: { callId: 'q2' } }], 'q2'))
const tr = new DutyConsultTracker('c2-msg')
tr.observe({ type: 'tool/result', callId: 'ask-from-turn-1', pending: true })
tr.observe({ type: 'turn/start', turn: 2 })
tr.observe({ type: 'user/message', id: 'c2-msg', text: 'tier1 q' })
tr.observe({ type: 'assistant/message', text: 'Clean tier1 answer' })
console.log('tracker:', tr.observe({ type: 'turn/end', turn: 2 }), tr.pendingOwnerQuestions)
"
```
注：本轮已逐项实跑确认结果：
```text
POC-S3-4A FULLY VERIFIED: { from: 'ceo', threadKey: 'ceo-s1', consultId: 'c1' }
POC-S3-7 FULLY VERIFIED: {
  outcome: { kind: 'completed', text: 'Clean tier1 answer' },
  leakedPendingOwnerQuestions: [ 'ask-from-turn-1' ]
}
```
（连续 steer 覆写单槽与 `watchOwnerAnswer` 监听泄漏系源码 `owner-answer-relay.ts:84-90` 与 `duty-shell.ts:197-247` 核对实证。）

## 根因与证据
- `packages/company-pack/src/lib/company/duty-owner-answer.ts:21-83`：`ownerTextFallbackOrigin` 在普通 `source.kind === 'user'` 轮次未重置 `origin` 且正则匹配过去时“已记录…本人批准”；`ownerAnswerOrigin` 逆向扫描跳过 `turn/end` 与普通用户消息。
- `packages/company-pack/src/lib/company/duty-consult.ts:70-72` 与 `duty-agent.ts:236-240`：`mapDutySessionEvent` 剥掉了 `turn`，`DutyConsultTracker` 未过滤非本轮 `tool/result(pending)`。
- `packages/company-pack/src/host/company-node/owner-answer-relay.ts:84-90` 与 `duty-shell.ts:197-247`：每个值班会话仅存单个 `tracker`/`origin` 槽位，且监听绑在 `agent.ctx` 缺 `dispose()` 清理。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#6`（事件契约与归属关联）与 `#2`（监听器生命周期）。
- 同类排查：现有 `duty-owner-answer.spec.ts` 仅 20 行测单轮历史；`duty-consult.spec.ts` 未测早于 `consultTurn` 抵达的 `pending` 结果；`owner-answer-relay.spec.ts` 未测单轮连续 steer 两个答复与 HMR dispose。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码）：`ownerAnswerOrigin` 与 `ownerTextFallbackOrigin` 均须在遇到 `turn/end` 或非 consult 的普通 `user/message` 时终止/清空 `origin`（且文本回退仅针对“本轮仍在等待 owner 答复”的未结案 consult）；`DutyConsultTracker` 按 `consultTurn` 过滤事件；`owner-answer-relay` 与 `DutyShell` 改按 `questionCallId` Map 追踪多答复并把监听挂在插件 `scope`（补 `dispose()`）。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（私密 owner 讨论外泄至远端席位、串单双唤醒与丢答）。

## 已修判定
- 上述复现中 `ownerTextFallbackOrigin`（Turn 3）与跨轮次 `ownerAnswerOrigin` 均返回 `undefined`，`leakedPendingOwnerQuestions` 为 `[]`；
- 同一轮次先后 steer 两个问题答复时两条 `consultId` 均正确回投且 HMR `dispose()` 清理全部监听；补齐回归单测。

## 修复证据

- 改动面：`packages/company-pack/src/lib/company/duty-owner-answer.ts`
- 改动面：`packages/company-pack/src/lib/company/duty-consult.ts`
- 改动面：`packages/company-pack/src/host/company-node/duty-agent.ts`
- 改动面：`packages/company-pack/src/host/company-node/owner-answer-relay.ts`
- 改动面：`packages/company-pack/src/host/company-node/duty-shell.ts`
- 红：修复前同一 `pnpm test tests/lib/company/duty-owner-answer.spec.ts tests/lib/company/duty-consult.spec.ts tests/host/company-node/owner-answer-relay.spec.ts tests/host/company-node/duty-shell.spec.ts` 对应 BUG 回归断言为红（旧实现未终止跨轮回溯、未清 origin、未按 consultTurn 过滤、单槽覆写连续 steer 答复且 watchOwnerAnswer 无 dispose()。）。
- 绿：修复后同一 `pnpm test tests/lib/company/duty-owner-answer.spec.ts tests/lib/company/duty-consult.spec.ts tests/host/company-node/owner-answer-relay.spec.ts tests/host/company-node/duty-shell.spec.ts` 通过（turn/end 与普通用户消息终止/清 origin、分句排除过去时保留待办词、按 consultTurn 过滤、Map 追踪多答复并接 shell.dispose()。）。
- 提交：commit 9bd4117a930dd64c2a04e4d0baa5df93cef0573c
