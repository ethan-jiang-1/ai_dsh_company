---
status: 已修
severity: P1
opened: 2026-12-20
---

# BUG-793：inbox 文件损坏/未知版本即被判 EMPTY，`lastNoticeSeq` 归零后旧 `owner-answer` 通知被重放

> 严重级别：P1（重要）｜发现：2026-12-20｜状态：已修｜授权：用户 2026-12-20「终极目标所有bug都要修好」｜审查：agent（独立盲审）— blind-review-2b-fixes：复审 BLOCKERS 0（2026-12-20）
>
> **留痕**：Note [2026-12-20-part2-2b-reliability-hardening.md](../../../notes/implemented/bug-fix/2026-12-20-part2-2b-reliability-hardening.md)

## 症状
`parseCollaborationInbox` 在 JSON 解析失败、顶层非对象或 `v !== 1` 时一律返回 `EMPTY_COLLABORATION_INBOX`，其中 `lastNoticeSeq: 0`。下一次 hub-duty worker 轮询（重启后 cursor=0，或任何重新投递）会把**历史上已经处理过的 `owner-answer` 通知重新交给 `deliverOwnerAnswer`**（只有 owner-answer 会唤醒活体会话）；旧答案/旧指示可被当作新消息再次注入根会话，而 inbox 里本来记录的其他未处理条目也全部丢失。损坏文件（人工改坏、旧 schema、部分外部写入）把一个“持久去重水位”变成 fail-open 的重放开关。

## 运行面
`host`（`packages/company-pack/src/lib/company/collaboration-inbox.ts:375-402` 的 parse fallback；`notice-router.ts:34-51`）。

## 复现
```sh
node --import tsx/esm -e "
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readCollaborationInbox } from './packages/company-pack/src/host/company-node/collaboration-inbox-store.ts'
import { routeIncomingHubNotice } from './packages/company-pack/src/host/company-node/notice-router.ts'
import { EMPTY_COLLABORATION_INBOX, encodeHubNoticePayload } from './packages/company-pack/src/lib/company/collaboration-inbox.ts'
const ws = mkdtempSync(join(tmpdir(), 'r1-corrupt-replay-')); mkdirSync(join(ws, '.dsh-company'), { recursive: true })
const p = join(ws, '.dsh-company/collaboration-inbox.json')
const message = { id: 'n-old', seq: 5, fromSeat: 'cfo', toSeat: 'ceo', threadKey: 'ceo-root', kind: 'notice', state: 'sent', body: encodeHubNoticePayload({ kind: 'owner-answer', text: 'OLD ANSWER' }) }
let delivered = 0
writeFileSync(p, JSON.stringify({ ...EMPTY_COLLABORATION_INBOX, lastNoticeSeq: 5 }))
routeIncomingHubNotice({ workspace: ws, self: 'ceo', message, deliverOwnerAnswer: () => { delivered += 1 } })
const before = delivered
writeFileSync(p, '{broken')
const parsed = readCollaborationInbox(ws)
routeIncomingHubNotice({ workspace: ws, self: 'ceo', message, deliverOwnerAnswer: () => { delivered += 1 } })
console.log({ beforeCorruption: before, afterCorruptionLastSeq: parsed.lastNoticeSeq, delivered })
"
```
实跑输出：
```text
{ beforeCorruption: 0, afterCorruptionLastSeq: 0, delivered: 1 }
```

## 根因与证据
- `collaboration-inbox.ts:375-402`：JSON 解析 catch（`381`）、`v !== 1`（`384`）都返回 `EMPTY_COLLABORATION_INBOX`；`EMPTY.lastNoticeSeq = 0`（`133-141`）。
- `notice-router.ts:34-36` 只按 `message.seq <= lastNoticeSeq` 去重；0 水位于是全部通过；`45-51` 对 owner-answer 直接 `deliverOwnerAnswer`。worker 启动时 `hub-duty.ts:104` 的 cursor 也固定从 0 开始，所以重启后一定会重新扫描全部历史通知。
- 证据：正常 state 下旧 seq 被跳过（before=0）；文件损坏后 `lastNoticeSeq=0`，同一条旧消息立刻被交付（delivered=1）。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#6`（持久化/事件契约）＋ `#5`（模型可见回灌）。
- 同类排查：`parseCollaborationInbox` 的每个列表 parser 对坏条目静默丢弃（同文件 404-579 各 `continue`）；未知 `v` 无迁移/报错路径。`hub-duty` 的 cursor 不回退，但 `lastNoticeSeq` 一归零就等于全量重放。

## 修复方案与范围
- 根因方向（找 bug 阶段暂不动代码）：损坏/未知版本 fail-loud 并保留旧 `lastNoticeSeq`（或备份原文件后从安全起点处理）；解析失败不能默认“没处理过任何通知”；可把水位放到独立文件/数据库并用校验。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**否**（持久化健壮性修复型）。

## 已修判定
- inbox 损坏或未知 v 时不会把 `lastNoticeSeq` 重置成 0 后重放旧 owner-answer；错误可观察且既有数据不静默丢；
- 新增 corrupt-inbox 回归：旧 seq 仅交付一次，损坏后不重新交付。

## 修复证据

- 改动面：`packages/company-pack/src/host/company-node/notice-router.ts`
- 改动面：`packages/company-pack/src/host/company-node/hub-duty.ts`
- 改动面：`packages/company-pack/src/host/company-node/collaboration-inbox-store.ts`
- 红：修复前同一 `pnpm test tests/host/company-node/collaboration-inbox-store.spec.ts` 中 BUG-793 的回归断言为红（旧逻辑见本卡复现）。
- 绿：修复后同一 `pnpm test tests/host/company-node/collaboration-inbox-store.spec.ts` 通过。
- 提交：commit 4d41d8bc4e3b458b7956e2df68d440dc24656445
