---
status: 已修
severity: P1
opened: 2026-12-20
---

# BUG-822：`boundCollaborationInbox` 跨桶连坐裁切删光待签核与待投递答复，且部分失败引发 3s 唤醒死循环

> 严重级别：P1（重要）｜发现：2026-12-20｜状态：已修｜授权：用户 2026-12-20「终极目标所有bug都要修好」｜审查：agent（独立盲审）— Batch B 三轮盲审：BLOCKERS 0（2026-12-20）
>
> **留痕**：Note [2026-12-20-multi-node-hub-duty-and-docs-hardening.md](../../../../notes/implemented/bug-fix/2026-12-20-multi-node-hub-duty-and-docs-hardening.md)

## 症状
收件箱配额与离线答复补投存在两处数据损失/放大缺陷：
1. **跨桶连坐裁切**：`COLLABORATION_INBOX_TEXT_LIMIT = 4000` 按 UTF-16 计（中文可达 12 KB/字段）；当 `suggestions` 攒下 30 条大中文载荷（>1 MB）时，`boundCollaborationInbox` 每轮循环对全部 7 个桶**同时 `.slice(1)`**，仅裁剪 `suggestions` 3 条就把原本只有 1 条的待批 `signoffRequests` 和未投递 `pendingOwnerAnswers` **直接删成 0 条**；
2. **`deliverPendingOwnerAnswers` 部分失败引发 3s 无限模型唤醒循环**：队列 `[A, B]` 中 `A` 已调 `agentA.followup(...)` 唤醒模型，但 `B` 抛异常或 `updateCollaborationInbox` 失败时，无逐条 `try/catch` 且 `dropPendingOwnerAnswers` 在循环结束后才落盘，导致 `A` 留在队列中每 3 秒再次唤醒 `agentA` 烧 token；且已归档会话的条目无 TTL 永久刷日志。

## 运行面
`lib` + `host`（`collaboration-inbox.ts`、`notice-router.ts` 与 `duty-host.ts`）。

## 复现
HEAD `79963262` 动态实跑（`boundCollaborationInbox` 跨桶裁切；`deliverPendingOwnerAnswers` 唤醒循环为源码实证）：
```sh
node --import tsx/esm -e "
import { EMPTY_COLLABORATION_INBOX, boundCollaborationInbox } from './packages/company-pack/src/lib/company/collaboration-inbox.ts'
const big = '中'.repeat(4000)
const snap = {
  ...EMPTY_COLLABORATION_INBOX,
  suggestions: Array.from({ length: 30 }, (_, i) => ({ hubMessageId: 'm' + i, suggestionId: 's' + i, fromSeat: 'cmo', work: big, expectation: big, body: big, status: 'pending', createdAt: '2026-12-20T00:00:00Z' })),
  signoffRequests: [{ hubMessageId: 'sg1', requestId: 'r1', fromSeat: 'ceo', line: 'Margin', summary: 'Approve', status: 'open', createdAt: '2026-12-20T00:00:00Z' }],
  pendingOwnerAnswers: [{ hubMessageId: 'pa1', fromSeat: 'cfo', threadKey: 's1', text: 'yes', createdAt: '2026-12-20T00:00:00Z' }],
}
const out = boundCollaborationInbox(snap)
console.log({ suggestionsLeft: out.suggestions.length, signoffsLeft: out.signoffRequests.length, pendingOwnerAnswersLeft: out.pendingOwnerAnswers.length })
"
```
实跑输出：
```text
{ suggestionsLeft: 27, signoffsLeft: 0, pendingOwnerAnswersLeft: 0 }
```

## 根因与证据
- `packages/company-pack/src/lib/company/collaboration-inbox.ts:318-364`：`while (inboxByteLength(next) > COLLABORATION_INBOX_MAX_BYTES)` 每次循环无差别对全部 7 个桶同时执行 `.slice(1)`，不按字节占比最大的桶或已结案状态优先淘汰。
- `packages/company-pack/src/host/company-node/notice-router.ts:193-221` 与 `duty-host.ts:250-264`：循环内缺单条 `try/catch` 与即时持久化剔除，一旦后面条目抛错则前面已投递条目不移出队列，下个 3s 定时器重复 `followup`。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#1`（纯函数裁剪算法）与 `#6`（重试投递幂等）。
- 同类排查：现有 `tests/lib/company/collaboration-inbox.spec.ts` 仅断言裁剪后总字节 `<= 1_000_000`，未断言小桶/待办桶不被误删；BUG-778 测试只测单条且永不抛错。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码）：`boundCollaborationInbox` 改为按 UTF-8 字节预算限制单字段，超总字节时优先裁最大桶内的已结案历史项，严禁连坐删光含 `open` 签核与 `pendingOwnerAnswers` 的小桶；`deliverPendingOwnerAnswers` 单条 `try/catch` 并立即记录/剔除已投递项（或加 `deliveryAttempt`/`ttl` 清理已归档会话）。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（吵闹席位可挤掉真实待审批签核与答复，局部异常触发无限烧 token 循环）。

## 已修判定
- 上述复现中 `signoffsLeft === 1` 且 `pendingOwnerAnswersLeft === 1`（仅淘汰大体积 `suggestions`）；
- `deliverPendingOwnerAnswers` 中 B 抛错时 A 已被移出队列，下次 tick 不再重复调用 `agentA.followup`；补齐单测。

## 修复证据

- 改动面：`packages/company-pack/src/lib/company/collaboration-inbox.ts`
- 改动面：`packages/company-pack/src/host/company-node/notice-router.ts`
- 红：修复前同一 `pnpm test tests/lib/company/collaboration-inbox.spec.ts tests/host/company-node/collaboration-inbox-store.spec.ts` 对应 BUG 回归断言为红（旧 boundCollaborationInbox 每轮对 7 桶同时 slice(1) 连坐删光小桶；deliverPendingOwnerAnswers 批量失败导致每 3s 重复唤醒。）。
- 绿：修复后同一 `pnpm test tests/lib/company/collaboration-inbox.spec.ts tests/host/company-node/collaboration-inbox-store.spec.ts` 通过（按字节权重仅裁最大桶（优先已结案项），deliverPendingOwnerAnswers 逐条隔离异常立即落盘剔除并清超 7d 项。）。
- 提交：commit 9bd4117a930dd64c2a04e4d0baa5df93cef0573c
