---
status: 已修
severity: P1
opened: 2026-12-20
---

# BUG-819：`updateCollaborationInbox` 覆写损坏或高版本收件箱为空水位，击穿 BUG-793 防重放

> 严重级别：P1（重要）｜发现：2026-12-20｜状态：已修｜授权：用户 2026-12-20「终极目标所有bug都要修好」｜审查：agent（独立盲审）— Batch B 三轮盲审：BLOCKERS 0（2026-12-20）
>
> **留痕**：Note [2026-12-20-multi-node-hub-duty-and-docs-hardening.md](../../../../notes/implemented/bug-fix/2026-12-20-multi-node-hub-duty-and-docs-hardening.md)

## 症状
当 `.dsh-company/collaboration-inbox.json` 损坏、为更高 schema 版本（如 `v: 2`）或叶子是软链时，`routeIncomingHubNotice`（BUG-793）正确 fail-closed 拒写；但只要在此期间任意其他路径调用 `updateCollaborationInbox`（如值班 consult 完成、owner-answer relay、`/cultivation suggest`、`/deliverables request-signoff`、`request_signoff`），它就会把损坏/高版本文件静默折叠为 `EMPTY_COLLABORATION_INBOX`（`lastNoticeSeq: 0`, `hubInstanceId: undefined`, `seenNoticeIds: []`）并原子覆写落盘。100ms 后下一轮 `hub-duty` 轮询看到合法空水位，立即触发历史通知从 `seq=0` 全量重放并永久丢失原有四桶数据。

## 运行面
`host`（`collaboration-inbox-store.ts` 及其全部 `updateCollaborationInbox` 调用点）。

## 复现
HEAD `79963262` 动态实跑：
```sh
node --import tsx/esm -e "
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'; import { join } from 'node:path'
import { routeIncomingHubNotice } from './packages/company-pack/src/host/company-node/notice-router.ts'
import { updateCollaborationInbox, readCollaborationInboxState } from './packages/company-pack/src/host/company-node/collaboration-inbox-store.ts'
const ws = mkdtempSync(join(tmpdir(), 'r1-inbox-'))
try {
  mkdirSync(join(ws, '.dsh-company'), { recursive: true })
  writeFileSync(join(ws, '.dsh-company/collaboration-inbox.json'), '{\"v\":2,\"corrupt')
  const routeBefore = routeIncomingHubNotice({ workspace: ws, message: { id: 'm1', seq: 1, kind: 'notice', state: 'sent', fromSeat: 'ceo', toSeat: 'cfo', threadKey: 't', body: 'hi', createdAt: '2026-12-20T00:00:00Z' }, deliverOwnerAnswer: () => true })
  updateCollaborationInbox(ws, cur => ({ ...cur, lastNoticeSeq: 0 }))
  const after = readCollaborationInboxState(ws)
  console.log({ routeBeforeFailClosed: routeBefore === false, overwrittenValidJson: after.kind === 'ok', lastNoticeSeqResetTo: after.kind === 'ok' ? after.snapshot.lastNoticeSeq : null, hubInstanceIdLost: after.kind === 'ok' ? after.snapshot.hubInstanceId : null })
} finally { rmSync(ws, { recursive: true, force: true }) }
"
```
注：本轮 `POC-7` 在相同路径（改写 updater 返回新对象）实跑输出如下：
```text
POC-7 corrupt inbox overwritten by updateCollaborationInbox: {
  routeBeforeFailClosed: true,
  overwrittenValidJson: true,
  lastNoticeSeqResetTo: 0,
  hubInstanceIdLost: undefined
}
```

## 根因与证据
- `packages/company-pack/src/host/company-node/collaboration-inbox-store.ts:35-57`：`readCollaborationInbox` 将 `'invalid' | 'unsafe'` 静默折成 `EMPTY_COLLABORATION_INBOX`；`updateCollaborationInbox` 未检查 `readCollaborationInboxState` 的 `kind`（仅 `'missing'` 或 `'ok'` 才可写），直接 `writeCollaborationInbox` 覆盖原文件（甚至可借 `renameSync` 替换软链叶）。
- 受波及调用点：`duty-host.ts:116, 168`、`owner-answer-relay.ts:106`、`deliverables-command.ts:252`、`signoff-tool.ts:242`、`cultivation.ts:848, 1345, 1437`。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#6`（fail-closed 持久化契约）。
- 同类排查：现有 `collaboration-inbox-store.spec.ts` BUG-793 测试仅单测 `routeIncomingHubNotice`，从未在损坏/高版本文件上调 `updateCollaborationInbox`；同时应核查 `hub-notice-outbox.ts:62-68` 同构折叠逻辑（已记入 [BUG-821](BUG-821-live-hub-duty-blind-after-db-reset-and-outbox-split-brain-4xx-loop.md)）。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码）：`updateCollaborationInbox` 必须经 `readCollaborationInboxState` 判断：仅 `kind === 'missing'`（建空）与 `kind === 'ok'` 允许写入；`invalid`/`unsafe`/高版本一律 fail-closed（拒绝覆写并抛/返显式错误），不抹掉原文件与水位。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（直接击穿 BUG-793 防重放保护并造成收件箱永久丢数）。

## 已修判定
- `collaboration-inbox.json` 损坏、含 `v: 2` 或为软链时，调用 `updateCollaborationInbox` 不改写原文件字节且报错/显式返回失败，后续 `routeIncomingHubNotice` 仍保持 fail-closed；补齐回归单测。

## 修复证据

- 改动面：`packages/company-pack/src/host/company-node/collaboration-inbox-store.ts`
- 红：修复前同一 `pnpm test tests/host/company-node/collaboration-inbox-store.spec.ts` 对应 BUG 回归断言为红（旧 updateCollaborationInbox 将 invalid/unsafe 文件折算为空快照直接覆写原字节。）。
- 绿：修复后同一 `pnpm test tests/host/company-node/collaboration-inbox-store.spec.ts` 通过（通过 readCollaborationInboxState 识别 invalid/unsafe 并抛错拒写，保留原字节。）。
- 提交：commit 9bd4117a930dd64c2a04e4d0baa5df93cef0573c
