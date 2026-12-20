---
status: 已修
severity: P1
opened: 2026-12-20
---

# BUG-778：`owner-answer` 通知在请求方会话不在线时仍推进 `lastNoticeSeq`，回答永久丢失

> 严重级别：P1（重要）｜发现：2026-12-20｜状态：已修｜授权：用户 2026-12-20「终极目标所有bug都要修好」｜审查：agent（独立盲审）— blind-review-2b-fixes：复审 BLOCKERS 0（2026-12-20）
>
> **留痕**：Note [2026-12-20-part2-2b-reliability-hardening.md](../../../notes/implemented/bug-fix/2026-12-20-part2-2b-reliability-hardening.md)

## 症状
`routeIncomingHubNotice` 处理 `owner-answer` 时先调 `deliverOwnerAnswer`，然后无条件 `advanceNoticeSeq`。真实回调 `deliverOwnerAnswerNotice` 只看 `services.agents.get(message.threadKey)`：请求方根会话不在内存（合盖、换机、重启、会话归档等）时只写一条 warn 然后返回，**没有把 owner answer 存进收件箱**。但序号已经推进到该 notice 的 seq，之后即使请求方会话恢复，同一通知也会在 `message.seq <= lastNoticeSeq` 处被永久跳过——owner 的回答丢失，且无任何恢复入口。

## 运行面
`host`（`packages/company-pack/src/host/company-node/notice-router.ts:45-51` 与 `duty-host.ts:276-287`）。

## 复现
```sh
node --import tsx/esm -e "
import { mkdirSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readCollaborationInbox } from './packages/company-pack/src/host/company-node/collaboration-inbox-store.ts'
import { routeIncomingHubNotice } from './packages/company-pack/src/host/company-node/notice-router.ts'
import { encodeHubNoticePayload } from './packages/company-pack/src/lib/company/collaboration-inbox.ts'
const ws = mkdtempSync(join(tmpdir(), 'r1-owner-answer-lost-'))
mkdirSync(join(ws, '.dsh-company'), { recursive: true })
const message = { id: 'notice-1', seq: 7, fromSeat: 'cfo', toSeat: 'ceo', threadKey: 'offline-root-session', kind: 'notice', state: 'sent',
  body: encodeHubNoticePayload({ kind: 'owner-answer', text: 'the owner answer', consultId: 'c1' }) }
let deliveries = 0
// 第一轮：真实 deliverOwnerAnswerNotice 找不到 live session -> 静默 return（这里用 no-op 回调代表）
routeIncomingHubNotice({ workspace: ws, self: 'ceo', message, deliverOwnerAnswer: () => {} })
// 第二轮：即使会话恢复、deliver 现在能成功，也被 lastNoticeSeq 早退跳过
routeIncomingHubNotice({ workspace: ws, self: 'ceo', message, deliverOwnerAnswer: () => { deliveries += 1 } })
console.log({ lastNoticeSeq: readCollaborationInbox(ws).lastNoticeSeq, deliveries })
"
```
实跑输出：
```text
{ lastNoticeSeq: 7, deliveries: 0 }
```

## 根因与证据
- `packages/company-pack/src/host/company-node/notice-router.ts:45-51`（实际路径 `notice-router.ts`）的 `owner-answer` 分支先 `input.deliverOwnerAnswer(message, payload.text)` 再 `updateCollaborationInbox(... advanceNoticeSeq(current, message.seq))`；`deliverOwnerAnswer` 返回 void，没有任何“已成功送达”的可判结果。
- `duty-host.ts:281-285`：`const agent = services.agents.get(message.threadKey as SessionId); if (agent === undefined) { log warn; return }`——丢失写入不可恢复的路径。
- 同文件 `routeIncomingHubNotice` 的其它子类型（suggestion/signoff）都原子存进 inbox，只有 `owner-answer` 纯即时投递、无 inbox 副本，所以一丢就是永久。
- 证据：上面用与真实回调同样语义的 no-op 回调模拟“请求方会话不在线”，`deliveries` 保持 0 且水位变成 7。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#6`（事件契约 / 持久化）与 `#5`（模型可见回推）。
- 同类排查：`routeIncomingHubNotice` 的 `owner-answer` 唯此一路；`owner-answer-relay` 与 `DutyShell.onOwnerAnswer` 发出的通知最终都经过它。修复时需同时考虑重复投递（另一根因）与重启后重放。

## 修复方案与范围
- 根因方向（找 bug 阶段暂不动代码）：在 `deliverOwnerAnswer` 失败/找不到 live session 时**不**推进 `lastNoticeSeq` 并把该 owner-answer 持久化到收件箱（带 consultId/dutySessionId）以便下轮或重启重试；或由 watcher 确认投递成功后再落水位。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（owner-answer 投递语义）。

## 已修判定
- 请求方会话不在线时 owner-answer 不会丢失（持久化待投递，恢复后补投）；`lastNoticeSeq` 只在确认投递后推进；
- 回归用例覆盖“离线收到 owner-answer → 会话恢复 → 仍能收到且不重复”。

## 修复证据

- 改动面：`packages/company-pack/src/host/company-node/notice-router.ts`
- 改动面：`packages/company-pack/src/host/company-node/duty-host.ts`
- 红：修复前同一 `pnpm test tests/host/company-node/collaboration-inbox-store.spec.ts` 中 BUG-778 的回归断言为红（旧逻辑见本卡复现）。
- 绿：修复后同一 `pnpm test tests/host/company-node/collaboration-inbox-store.spec.ts` 通过。
- 提交：commit 4d41d8bc4e3b458b7956e2df68d440dc24656445
