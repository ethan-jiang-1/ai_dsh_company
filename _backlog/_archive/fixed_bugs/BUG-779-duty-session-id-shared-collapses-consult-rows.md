---
status: 已修
severity: P1
opened: 2026-12-20
---

# BUG-779：把 `dutySessionId` 当唯一一条答复的 key——同值班会话的多条 `needs-owner` 被折叠，`duty-correct` 永远改第一条

> 严重级别：P1（重要）｜发现：2026-12-20｜状态：已修｜授权：用户 2026-12-20「终极目标所有bug都要修好」｜审查：agent（独立盲审）— blind-review-2b-fixes：复审 BLOCKERS 0（2026-12-20）
>
> **留痕**：Note [2026-12-20-part2-2b-reliability-hardening.md](../../../notes/implemented/bug-fix/2026-12-20-part2-2b-reliability-hardening.md)

## 症状
DutyShell 按 `(self, from, threadKey)` 复用同一个 `dutySessionId`（一次 generation 的会话处理该线程的多条 consult）。2B-2 的 inbox 因此会有**多条 `dutyAnswered` 共享同一个 `dutySessionId`**，但两处把 `dutySessionId` 当成单条答复的主键：
1. `deriveFourBuckets` 的 `seenDuty` 用 `dutySessionId` 去重：两条 `needs-owner` 只剩一条显示，`actionableCount` 少算，用户看不到第二个待答；
2. `/cultivation duty-correct <dutySessionId> :: ...` 的 `find(item => item.dutySessionId === dutySessionId)` 永远命中 inbox 里第一条（旧的），把 `parentId`/`threadKey`/`fromSeat` 都发给**另一条 consult 的请求方/线程**。UI 的 `correctingDutyId` 也按 `dutySessionId` 作为 key，同 id 的两行会同时进入编辑态。

## 运行面
`host`（`packages/company-pack/src/host/cultivation/cultivation.ts:1378`）＋ `lib` 纯派生（`collaboration-inbox.ts:641`）＋ `client`（`company-hq.tsx` 的 `correctingDutyId`/`data-hq-duty-correct-toggle`）。

## 复现
纯派生部分：
```sh
node --import tsx/esm -e "
import { deriveFourBuckets, EMPTY_COLLABORATION_INBOX } from './packages/company-pack/src/lib/company/collaboration-inbox.ts'
const inbox = { ...EMPTY_COLLABORATION_INBOX, dutyAnswered: [
  { consultId: 'c-old', dutySessionId: 'duty-1', fromSeat: 'ceo', threadKey: 't-old', promptSummary: 'OLD', replySummary: 'r', status: 'needs-owner', updatedAt: 't' },
  { consultId: 'c-new', dutySessionId: 'duty-1', fromSeat: 'ceo', threadKey: 't-new', promptSummary: 'NEW', replySummary: 'r', status: 'needs-owner', updatedAt: 't' },
] }
const v = deriveFourBuckets({ mode: 'multi-node', self: 'ceo', pendingAttention: [], inbox })
console.log({ hiddenByDedupe: inbox.dutyAnswered.length - v.pendingQuestions.length, visiblePending: v.pendingQuestions.length, actionableCount: v.actionableCount })
"
```
实跑输出：
```text
{ hiddenByDedupe: 1, visiblePending: 1, actionableCount: 1 }
```
命令部分（复跑把上写入 inbox，并以 cfo 身份运行 duty-correct）：
```sh
node --import tsx/esm -e "
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import { registerCultivation } from './packages/company-pack/src/host/cultivation/cultivation.ts'
import { writeCollaborationInbox } from './packages/company-pack/src/host/company-node/collaboration-inbox-store.ts'
import { EMPTY_COLLABORATION_INBOX } from './packages/company-pack/src/lib/company/collaboration-inbox.ts'
const base = mkdtempSync(join(tmpdir(), 'r1-duty-correct-'))
const ws = join(base, 'ws'); const methods = join(base, 'methods')
mkdirSync(join(ws, '.dsh-company', 'kb'), { recursive: true }); mkdirSync(methods, { recursive: true })
writeFileSync(join(ws, '.dsh-company', 'collaboration.json'), JSON.stringify({ enabled: true, self: 'cfo', seats: { ceo: { mode: 'remote', node: 'ceo-1', url: 'http://127.0.0.1:4100' } }, hub: { url: 'http://127.0.0.1:4100', companyId: 'co' } }))
let posted
const commands = new Map(); const ctx = new Context()
Object.assign(ctx, { tools: { register: () => () => {} }, commands: { register: (d) => { commands.set(d.name, d); return () => {} } } })
registerCultivation(ctx, { cultivationRoot: methods, hubCollaboration: { self: 'cfo', hubUrl: 'http://127.0.0.1:4100', hubToken: 't', fetchImpl: async (_u, init) => { posted = JSON.parse(init.body); return new Response(JSON.stringify({ ok: true, message: { id: 'n' } }), { status: 200 }) } } }, ws, false)
writeCollaborationInbox(ws, { ...EMPTY_COLLABORATION_INBOX, dutyAnswered: [
  { consultId: 'consult-old', dutySessionId: 'duty-x-g1', fromSeat: 'ceo', threadKey: 'thread-old', promptSummary: 'OLD', replySummary: 'old', status: 'tier1-answered', updatedAt: 't' },
  { consultId: 'consult-new', dutySessionId: 'duty-x-g1', fromSeat: 'cmo', threadKey: 'thread-new', promptSummary: 'NEW', replySummary: 'new', status: 'needs-owner', updatedAt: 't' },
] })
const res = await commands.get('cultivation').handler({ rawInput: 'duty-correct duty-x-g1 :: correction for new', agent: { ctx: { get: (n) => n === 'agentPresets' ? { composedPreset: () => 'cfo' } : undefined }, session: { header: { cwd: ws, agentPreset: 'cfo' } } } })
console.log({ kind: res.kind, sentTo: posted.to, sentThread: posted.threadKey, parentConsult: posted.parentId })
"
```
实跑输出：
```text
{
  kind: 'success',
  sentTo: 'ceo',
  sentThread: 'thread-old',
  parentConsult: 'consult-old'
}
```

## 根因与证据
- `packages/company-pack/src/lib/company/collaboration-inbox.ts:639-650` 用 `seenDuty.has(row.dutySessionId)` 合并 `needs-owner` 行——`dutySessionId` 不是 consult 级主键。
- `packages/company-pack/src/host/cultivation/cultivation.ts:1378` 用 `.find(item => item.dutySessionId === dutySessionId)` 取名；`DutyShell` 的 `dutySessionId` = `plan.id`（`duty-shell.ts:147` 等按 `(self,from,threadKey)` 的 generation 会话），同一线程连续多次 consult 共享同一 id。
- `company-hq.tsx` 的 `correctingDutyId` 与 `data-hq-duty-correct-toggle={item.dutySessionId}` 同样用该 id 做行 key。
- 证据：两条同 id 的 `needs-owner` 只显示 1 条；命令实际发出的 `posted.parentId` 是 `consult-old` 而非用户点的那条较新的 question。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#1`（纯派生）＋ `#6`（事件/持久化）＋ `#9`（UI 状态）。
- 同类排查：`dutyAnswered` 的 upsert 已按 `consultId` 去重（正确），但派生与更正按 `dutySessionId`；`pendingQuestions` 的 key 对 inbox 用 `inbox:${consultId}`。需要把所有“行身份”收敛到 `consultId`（或 consultId+dutySessionId）。

## 修复方案与范围
- 根因方向（找 bug 阶段暂不动代码）：`/cultivation duty-correct` 接受 `consultId`（或 inbox 行 id）而不只是 dutySessionId；`deriveFourBuckets` 不以 `dutySessionId` 去重（按 consultId/唯一 consult 去重）；UI 的编辑态 key 改 consultId。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（多节点协作语义公开行为）。

## 已修判定
- 同一 dutySessionId 下 N 条 needs-owner 在桶 1 全量出现且角标为 N；duty-correct 能定位到用户选的那条 consult 并发给对应线程；UI 逐条独立编辑。
- 新增同 dutySessionId 两条 consult 的回归（派生 + 命令路径）红→绿。

## 修复证据

- 改动面：`packages/company-pack/src/lib/company/collaboration-inbox.ts`
- 改动面：`packages/company-pack/src/host/cultivation/cultivation.ts`
- 改动面：`packages/company-pack/src/client/ux/company-hq.tsx`
- 红：修复前同一 `pnpm test tests/host/cultivation/interface-card-and-seat-gate.spec.ts` 中 BUG-779 的回归断言为红（旧逻辑见本卡复现）。
- 绿：修复后同一 `pnpm test tests/host/cultivation/interface-card-and-seat-gate.spec.ts` 通过。
- 提交：commit 4d41d8bc4e3b458b7956e2df68d440dc24656445
