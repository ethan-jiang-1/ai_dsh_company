---
status: 已修
severity: P1
opened: 2026-12-20
---

# BUG-781：请求方无 outbound 签字记录，`signoff-receipt` 到达后只推进 `lastNoticeSeq`、回执永久丢弃

> 严重级别：P1（重要）｜发现：2026-12-20｜状态：已修｜授权：用户 2026-12-20「终极目标所有bug都要修好」｜审查：agent（独立盲审）— blind-review-2b-fixes：复审 BLOCKERS 0（2026-12-20）
>
> **留痕**：Note [2026-12-20-part2-2b-reliability-hardening.md](../../../notes/implemented/bug-fix/2026-12-20-part2-2b-reliability-hardening.md)

## 症状
`/deliverables request-signoff` 只 `postHubNotice` 发出一条 `signoff-request`，**不在本地 inbox 写任何 outbound 记录**（也没有 outbound signoff 容器）；被请求席位签完后 `signoff-receipt` 回到请求方，但 `routeIncomingHubNotice` 的 `signoff-receipt` 分支只遍历本地的 `signoffRequests` 按 `requestId` 找条目——请求方从来没有该条目，于是 `map` 空转、什么都没改，只把 `lastNoticeSeq` 加一。请求方 UI 永远看不到“已签 / 驳回 / 签字文件路径”，也无法追踪自己发过哪些签字请求。

## 运行面
`host`（`deliverables-command.ts:200-240` 发送请求；`notice-router.ts:119-134` 处理 receipt）＋ `client`（四桶只有收件，无发出签字）。

## 复现
```sh
node --import tsx/esm -e "
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import { registerDeliverablesCommand } from './packages/company-pack/src/host/commands/deliverables-command.ts'
import { readCollaborationInbox } from './packages/company-pack/src/host/company-node/collaboration-inbox-store.ts'
import { routeIncomingHubNotice } from './packages/company-pack/src/host/company-node/notice-router.ts'
import { encodeHubNoticePayload } from './packages/company-pack/src/lib/company/collaboration-inbox.ts'
const ws = mkdtempSync(join(tmpdir(), 'r1-receipt-discard-')); mkdirSync(join(ws, '.dsh-company'), { recursive: true })
writeFileSync(join(ws, '.dsh-company', 'collaboration.json'), JSON.stringify({ enabled: true, self: 'ceo', seats: { cfo: { mode: 'remote', node: 'cfo', url: 'http://127.0.0.1:4101' } }, hub: { url: 'http://hub.local', companyId: 'co' } }))
let posted = ''; const ctx = new Context(); let cmd
Object.assign(ctx, { commands: { register: (d) => { cmd = d; return () => {} } } })
registerDeliverablesCommand(ctx, { workspace: ws, hubCollaboration: { self: 'ceo', hubUrl: 'http://hub.local', hubToken: 't', fetchImpl: async (_u, init) => { posted = init.body; return new Response(JSON.stringify({ ok: true, message: { id: 'req-notice' } }), { status: 200 }) } } })
const res = await cmd.handler({ rawInput: 'request-signoff cfo --slug=alpha Margin :: Approve', agent: { session: { header: { cwd: ws, agentPreset: 'ceo' } } } })
const requestId = JSON.parse(JSON.parse(posted).body.slice('dsh-notice:v1:'.length)).requestId
routeIncomingHubNotice({ workspace: ws, self: 'ceo', message: { id: 'rcpt-1', seq: 1, fromSeat: 'cfo', toSeat: 'ceo', threadKey: 'signoff:' + requestId, kind: 'notice', state: 'sent', body: encodeHubNoticePayload({ kind: 'signoff-receipt', requestId, role: 'cfo', decision: 'allowed-once', path: '.dsh-company/deliverables/alpha/signoffs/cfo.md', decidedAt: '2026-12-20T00:00:00Z' }) }, deliverOwnerAnswer: () => {} })
const box = readCollaborationInbox(ws)
console.log(JSON.stringify({ sent: res.kind, requestId, signoffRequests: box.signoffRequests.length, lastNoticeSeq: box.lastNoticeSeq }))
"
```
实跑输出：
```text
{"sent":"success","requestId":"40310b5d-...","signoffRequests":0,"lastNoticeSeq":1}
```

## 根因与证据
- `deliverables-command.ts:200-238` 的 request-signoff 分支只 `postHubNotice` 然后 return；没有 `writeCollaborationInbox`/outbound record。
- `collaboration-inbox.ts` 的 `CollaborationInboxSnapshot` 仅有收到的 `signoffRequests`，没有 `outboundSignoffs`（对比 suggestion 有 `outboundSuggestions`）。
- `notice-router.ts:119-134` 对 `signoff-receipt` 只 `current.signoffRequests.map(...)`；无匹配就无声无息 `advanceNoticeSeq`。
- 证据：签字请求 `sent:success` 后请求方 `signoffRequests:0`；收到对应 receipt 后仍是 0、只有 `lastNoticeSeq:1`——回执对用户完全不可见。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#6`（事件/持久化契约）＋ `#9`（UI 可见性）。
- 同类排查：`outboundSuggestions` 有完整 outbound 状态且四桶 seat wall 有 `outboundBySeat`；signoff 少了对称的 outbound。`signoff-request` 的 requestId 只存在于请求方发给 Hub 的 body 中（请求方没存），后续无任何关联物。

## 修复方案与范围
- 根因方向（找 bug 阶段暂不动代码）：在请求方 inbox 增加 outbound signoff 请求（requestId、to、slug、line、summary、createdAt、status）并让 signoff-receipt 更新它；四桶 UI 显示“已请求/已签/驳回/路径”；或至少把 receipt 落成可查询的本地记录并在 UI 提示。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（2B-3 公开协作行为）。

## 已修判定
- request-signoff 成功后请求方本地可列出该 outbound 请求；收到 `signoff-receipt` 后对应条目变 decided 并能在 UI 看到决定与路径；不会只剩一个 `lastNoticeSeq` 增量；
- 新增 request→receipt 回归用例，断言请求方状态可见变化。

## 修复证据

- 改动面：`packages/company-pack/src/host/commands/deliverables-command.ts`
- 改动面：`packages/company-pack/src/lib/company/collaboration-inbox.ts`
- 改动面：`packages/company-pack/src/host/company-node/notice-router.ts`
- 改动面：`packages/company-pack/src/client/ux/company-hq.tsx`
- 红：修复前同一 `pnpm test tests/host/commands/deliverables-command.spec.ts` 中 BUG-781 的回归断言为红（旧逻辑见本卡复现）。
- 绿：修复后同一 `pnpm test tests/host/commands/deliverables-command.spec.ts` 通过。
- 提交：commit 4d41d8bc4e3b458b7956e2df68d440dc24656445
