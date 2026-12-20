---
status: 已修
severity: P1
opened: 2026-12-20
---

# BUG-777：`lastNoticeSeq` 与 Hub 实例/序号纪元解耦：Hub 序号回退后新通知被全部静默跳过

> 严重级别：P1（重要）｜发现：2026-12-20｜状态：已修｜授权：用户 2026-12-20「终极目标所有bug都要修好」｜审查：agent（独立盲审）— blind-review-2b-fixes：复审 BLOCKERS 0（2026-12-20）
>
> **留痕**：Note [2026-12-20-part2-2b-reliability-hardening.md](../../../notes/implemented/bug-fix/2026-12-20-part2-2b-reliability-hardening.md)

## 症状
节点把“已处理到的 Hub 通知序号”持久化在 `.dsh-company/collaboration-inbox.json` 的 `lastNoticeSeq`，但该值没有绑定 Hub 的 database identity / 实例代号。Hub 换库、从旧备份恢复、或把一个节点改指向另一个 Hub 后，`messages.seq` 从低位重新开始；节点仍用旧的高水位做 `message.seq <= lastNoticeSeq` 早退，于是**新到达的 signoff-request / suggestion / duty-correction / owner-answer 全被跳过，且不发任何告警**。用 `lastNoticeSeq: 500` 的 inbox 接收 `seq: 1` 的 signoff-request 得到 `requests:0` 且 inbox 仍为空。

## 运行面
`host`（`packages/company-pack/src/host/company-node/notice-router.ts:34-36`、`collaboration-inbox.ts:287-290`）。

## 复现
```sh
node --import tsx/esm -e "
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { EMPTY_COLLABORATION_INBOX, encodeHubNoticePayload } from './packages/company-pack/src/lib/company/collaboration-inbox.ts'
import { readCollaborationInbox } from './packages/company-pack/src/host/company-node/collaboration-inbox-store.ts'
import { routeIncomingHubNotice } from './packages/company-pack/src/host/company-node/notice-router.ts'
const ws = mkdtempSync(join(tmpdir(), 'r1-seq-reset-'))
mkdirSync(join(ws, '.dsh-company'), { recursive: true })
writeFileSync(join(ws, '.dsh-company', 'collaboration-inbox.json'), JSON.stringify({ ...EMPTY_COLLABORATION_INBOX, lastNoticeSeq: 500 }))
routeIncomingHubNotice({
  workspace: ws, self: 'ceo',
  message: { id: 'n1', seq: 1, fromSeat: 'cfo', toSeat: 'ceo', threadKey: 't', kind: 'notice', state: 'sent',
    body: encodeHubNoticePayload({ kind: 'signoff-request', requestId: 'r', line: 'l', summary: 's' }) },
  deliverOwnerAnswer: () => {},
})
console.log({ requests: readCollaborationInbox(ws).signoffRequests.length, lastNoticeSeq: readCollaborationInbox(ws).lastNoticeSeq })
"
```
实跑输出：
```text
{ requests: 0, lastNoticeSeq: 500 }
```

## 根因与证据
- `notice-router.ts:34`：`message.seq > 0 && message.seq <= readCollaborationInbox(workspace).lastNoticeSeq` 直接 `return`，不区分消息来源的 Hub。
- `collaboration-inbox.ts:287-290` 的 `advanceNoticeSeq` 只接受更大的 seq，无法自愈；`HubStore` 的 `seq` 是 SQLite `AUTOINCREMENT`（`hub-store.ts:641-647`），换库/恢复即可从低位开始。
- Hub `postNotice` 的 `dedupKey` 虽防重复，但节点在路由前就早退，连去重都没走到；旧消息的 seq 变小后也不会重新触发。
- 证据：复现命令给出 `requests:0` 且 `lastNoticeSeq` 滞留 500。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#6`（持久化 / 迁移 / 事件契约）。
- 同类排查：`hub-duty.ts:104` 的 cursor 从 0 开始（同一类“序号纪元”问题）；`hub-docs` 按 sha 无版本水位；`lastNoticeSeq` 在 boss/公司重置场景同样出错。`advanceNoticeSeq` 不是唯一消费者，`verify` 只查形状不查语义。

## 修复方案与范围
- 根因方向（找 bug 阶段暂不动代码）：给 inbox 存 Hub identity（例如 companyId + 一个 DB instance id），不匹配时清零重放；或使用 Hub 提供的不可回退游标（instance token + seq）；`seq` 回退时明确报错而不是静默跳过。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（跨节点协议/升级恢复契约）。

## 已修判定
- `HubStore` 生成持久 `hubInstanceId`（`hub_meta`；同 DB 重启稳定、换库重置），`/messages` 每条消息带 `hubInstanceId`；inbox 记 `hubInstanceId`，不同 epoch（或旧快照无该字段）时清空 `seenNoticeIds`/`lastNoticeSeq` 并按新消息处理，同 epoch 才按 `seenNoticeIds` 去重（上限 2000）。不再用 seq 水位 skip；
- 旧 inbox 没有 `hubInstanceId` 时无法证明同一纪元：按新纪元保守处理（已知边界：升级首轮可能重放历史一次）；旧水位不再作为跳过依据；
- 新增同 epoch 新 id 即使 seq 小也投递、换 `hubInstanceId` 后新 Hub 恰好到达旧水位 seq 仍投递、旧 inbox 无实例 id 的 seq1 投递、同 id 重放仍跳过的回归。

## 修复证据

- 改动面：`packages/company-pack/src/host/company-node/notice-router.ts`
- 改动面：`packages/company-pack/src/host/hub/hub-store.ts`
- 改动面：`packages/company-pack/src/host/hub/hub-server.ts`
- 改动面：`packages/company-pack/src/lib/company/collaboration-inbox.ts`
- 红：修复前同一 `pnpm test tests/host/company-node/collaboration-inbox-store.spec.ts` 中 BUG-777 的回归断言为红（旧逻辑见本卡复现）。
- 绿：修复后同一 `pnpm test tests/host/company-node/collaboration-inbox-store.spec.ts` 通过。
- 提交：commit 4e83e893cc5ce8b7b2773868451256be8c6726b1
