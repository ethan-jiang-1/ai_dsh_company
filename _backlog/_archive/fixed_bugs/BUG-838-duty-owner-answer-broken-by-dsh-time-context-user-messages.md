---
status: 已修
severity: P0
opened: 2026-12-21
---

# BUG-838：`BUG-823` 回归——真 DSH `time-context`/`runtime-context` 消息使 `ownerAnswerOrigin` 与文本回退 100% 失效

> 严重级别：P0（阻断）｜发现：2026-12-21｜状态：已修
>
> **留痕**：commit 00890da0a45c92fa709d0b7e679679b036b55153

## 症状
在每一轮真实 DSH 值班（`duty-*`）会话中，`agent-loop` 在提交 `company-consult` `user/message` 后会立即追加 `source.kind = 'time-context'` 与 `source.kind = 'runtime-context'`（以及可能出现的 `skill-catalog` / `agent-instructions`）合成 `user/message` 事件。提交 `9bd4117a`（`BUG-823`）在 `ownerAnswerOrigin` 与 `ownerTextFallbackOrigin` 中将**所有** `source.kind !== 'company-consult'` 的 `user/message` 一律视为“普通人类轮次”，导致生产环境下 100% 的 `ownerTextFallbackOrigin` 和 100% 的重启后 `ask_user_question` 迟到回复静默返回 `undefined`，远端请求方永远收不到本人拍板结果且 `dutyAnswered` 卡在 `needs-owner`。

## 运行面
`host` / `lib`（`packages/company-pack/src/lib/company/duty-owner-answer.ts` 消费 `vendor/dsh` 真实事件流）。

## 复现
用包含真 DSH `time-context` `user/message` 的事件序列调用 `ownerAnswerOrigin` 与 `ownerTextFallbackOrigin`：
```sh
node --import tsx/esm --input-type=module <<'EOF'
import { ownerAnswerOrigin, ownerTextFallbackOrigin } from './packages/company-pack/src/lib/company/duty-owner-answer.ts'
const events = [
  { type: 'turn/start', data: { turn: 1 } },
  { type: 'user/message', data: { source: { kind: 'company-consult', from: 'ceo', threadKey: 't1', consultId: 'c1' }, message: { content: [{ type: 'text', text: 'q' }] } } },
  { type: 'user/message', data: { source: { kind: 'time-context', form: 'snapshot' }, message: { content: [{ type: 'text', text: 'now' }] } } },
  { type: 'tool/call', data: { callId: 'q1', name: 'ask_user_question' } },
  { type: 'assistant/message', data: { message: { content: [{ type: 'text', text: '需 CFO 本人拍板' }] } } },
  { type: 'turn/end', data: { turn: 1, reason: 'completed' } },
]
console.log({ origin: ownerAnswerOrigin(events, 'q1'), fallback: ownerTextFallbackOrigin(events) })
EOF
```
实跑结果：`ownerAnswerOrigin` = `undefined`，`ownerTextFallbackOrigin` = `undefined`。

## 根因与证据
- `packages/company-pack/src/lib/company/duty-owner-answer.ts:33-45`：`ownerAnswerOrigin` 反向回溯时遇 `source?.kind !== 'company-consult'` 立即 `return undefined`，未跳过合成上下文消息。
- `packages/company-pack/src/lib/company/duty-owner-answer.ts:64-95`：`ownerTextFallbackOrigin` 在 `company-consult` 上设置 `origin` 后，紧接着在下一条 `time-context` 事件处把 `origin = undefined` 清空。
- `vendor/dsh/packages/core/agent-loop/src/agent.ts:446-460`、`vendor/dsh/packages/context/time-context/src/index.ts:215-225`、`vendor/dsh/packages/core/agent-loop/src/runtime-context.ts:86-90`：6 个高管 preset 均挂载 `dsh-time-context` 与 `working-directory-context`，每轮必然在模型响应前注入合成 `user/message`。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#6`（会话事件契约 / Producer-Consumer 偏差）。
- 同类排查：`BUG-823`（`9bd4117a`）引入该回归；同仓 `signoff-tool.ts`（`12b81d93`）此前已撞过合成 `<system-reminder>` 消息吞没人类轮次的同类问题但未同步修复 `duty-owner-answer.ts`（且 `signoff-tool.ts` 自身仍缺 `source.kind === 'user'` 判据，见 `BUG-843` 相关条目）。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码；不改 `vendor/dsh/`）：对照 `vendor/dsh` `user/message` 的 `source.kind` 契约，在 `ownerAnswerOrigin` 与 `ownerTextFallbackOrigin` 中只对真实人类输入轮次（`source.kind === 'user'`）清空/终止 `origin`，跳过 `time-context`/`runtime-context`/`skill-catalog`/`agent-instructions` 等合成上下文消息；并补齐含真实 DSH 事件流的单测。
- 材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（`BUG-823` 回归致生产值班回答回传 100% 失效）。

## 已修判定
- 事件流中夹杂 `time-context`、`runtime-context` 等合成 `user/message` 时，`ownerAnswerOrigin` 与 `ownerTextFallbackOrigin` 均准确归属到本轮 `company-consult`；
- 出现真实非 consult 人类输入轮次（`source.kind === 'user'`）时仍立即清空/终止回溯，不泄露私人轮次。

## 修复证据

- 改动面：`packages/company-pack/src/lib/company/duty-owner-answer.ts`
- 红：删除本轮修复/回归断言时，`pnpm test tests/lib/company/duty-owner-answer.spec.ts` 对应断言失败（红）。
- 绿：接回本轮修复后同一 `pnpm test tests/lib/company/duty-owner-answer.spec.ts` 通过（绿）。
- 提交：commit d76533fd65cb073f6c902db1b1cbb00890f99caa
