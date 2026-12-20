---
status: 已修
severity: P0
opened: 2026-12-20
---

# BUG-810：超过 2,000 条通知后每次节点重启引发 100% 历史通知雪崩重放

> 严重级别：P0（阻断）｜发现：2026-12-20｜状态：已修｜授权：用户 2026-12-20「终极目标所有bug都要修好」｜审查：agent（独立盲审）— Batch B 三轮盲审：BLOCKERS 0（2026-12-20）
>
> **留痕**：Note [2026-12-20-multi-node-hub-duty-and-docs-hardening.md](../../../../notes/implemented/bug-fix/2026-12-20-multi-node-hub-duty-and-docs-hardening.md)

## 症状
某席位累计接收超过 `SEEN_NOTICE_ID_LIMIT`（2,000）条 Hub 通知后，节点每次重启都会把全部历史通知从头到尾 100% 重新处理一遍：
1. 超出 50 条窗口的历史 `suggestion` 会重新生成重复 `.md` 培养记录文件；
2. 已结案的旧 `suggestion`/`signoff` 被重新打开，把最新真实待办挤出 50 条 `capRecent` 桶；
3. 历史 `owner-answer` 再次灌入 `pendingOwnerAnswers` 或唤醒活体 requester 会话。

## 运行面
`host` + `lib`（`duty-host.ts`、`hub-duty.ts`、`notice-router.ts` 与 `collaboration-inbox.ts`）。

## 复现
HEAD `79963262` 动态实跑（模拟 2,001 条通知入窗后从 `seq=1` 顺序重放）：
```sh
node --import tsx/esm -e "
import { EMPTY_COLLABORATION_INBOX, advanceNoticeSeq, noticeAlreadySeen } from './packages/company-pack/src/lib/company/collaboration-inbox.ts'
let snap = { ...EMPTY_COLLABORATION_INBOX, hubInstanceId: 'hub-1' }
for (let i = 1; i <= 2001; i++) snap = advanceNoticeSeq(snap, i, 'n' + i)
let replayed = 0
for (let i = 1; i <= 2001; i++) {
  const id = 'n' + i
  if (!noticeAlreadySeen(snap, id)) { replayed++; snap = advanceNoticeSeq(snap, i, id) }
}
console.log({ total: 2001, replayed })
"
```
实跑输出：
```text
{ total: 2001, replayed: 2001 }
```

## 根因与证据
- `packages/company-pack/src/host/company-node/duty-host.ts:160-163`：启动 `startHubDutyWorker` 时从未传 `initialCursor`，导致每次重启固定从 `cursor = 0` 拉取 `ORDER BY seq ASC`。
- `packages/company-pack/src/host/company-node/notice-router.ts:53-55`：BUG-777（`a34ec61f`）移除 `lastNoticeSeq` 判重后，仅靠 `seenNoticeIds` 判断重复，`lastNoticeSeq` 沦为死状态。
- `packages/company-pack/src/lib/company/collaboration-inbox.ts:366-380`：`seenNoticeIds` 是固定 2,000 条 FIFO 滑窗；重启回放 `n1` 时 `n1` 已被挤出 → 重放并追加 `n1` → 正好挤出 `n2` → 归纳法导致 **2,001 / 2,001 全部漏判雪崩重放**。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#6`（游标持久化与幂等契约）。
- 同类排查：现有测试仅注入 1–10 条通知，从未测试超过 `SEEN_NOTICE_ID_LIMIT`（2,000）的重启重放场景；另见 [BUG-821](BUG-821-live-hub-duty-blind-after-db-reset-and-outbox-split-brain-4xx-loop.md)（运行期 Hub DB 重置时 `cursor` 不归零）。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码）：在 `hubInstanceId` 匹配同一 Hub 实例时，重新启用单调水位 `seq <= lastNoticeSeq` 去重并向 `startHubDutyWorker` 传入 `initialCursor = lastNoticeSeq`（仅在 `hubInstanceId` 变更即 Hub 重置/换库时才归零并重建窗口）；保留 `seenNoticeIds` 作为乱序/边界双保险。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（长运行节点每次重启引发历史通知全量雪崩重放）。

## 已修判定
- 上述 2,001 条通知同一 `hubInstanceId` 重启复现中 `replayed === 0`（且 `duty-host` 以 `initialCursor = lastNoticeSeq` 启动拉取）；
- `hubInstanceId` 变化时仍能按 BUG-777 语义重置水位拉取新实例通知；补齐 `> SEEN_NOTICE_ID_LIMIT` 回归单测。

## 修复证据

- 改动面：`packages/company-pack/src/host/company-node/notice-router.ts`
- 改动面：`packages/company-pack/src/host/company-node/duty-host.ts`
- 红：修复前同一 `pnpm test tests/host/company-node/collaboration-inbox-store.spec.ts` 对应 BUG 回归断言为红（旧实现仅依赖 2000 条 seenNoticeIds 窗口，超窗重启后旧通知会全量雪崩重放。）。
- 绿：修复后同一 `pnpm test tests/host/company-node/collaboration-inbox-store.spec.ts` 通过（同 hubInstanceId 下叠加 seq <= lastNoticeSeq 单调去重，旧无 instanceId 快照启动游标归零。）。
- 提交：commit 9bd4117a930dd64c2a04e4d0baa5df93cef0573c
