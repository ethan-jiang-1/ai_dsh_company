---
status: 已修
severity: P1
opened: 2026-12-20
---

# BUG-780：同交付多条开放签字请求只匹配第一条，签完一条后其余永久 open、回执缺号

> 严重级别：P1（重要）｜发现：2026-12-20｜状态：已修｜授权：用户 2026-12-20「终极目标所有bug都要修好」｜审查：agent（独立盲审）— blind-review-2b-fixes：复审 BLOCKERS 0（2026-12-20）
>
> **留痕**：Note [2026-12-20-part2-2b-reliability-hardening.md](../../../notes/implemented/bug-fix/2026-12-20-part2-2b-reliability-hardening.md)

## 症状
当同一交付（同一 `deliverableSlug`）有两条或以上并发开放的 `signoff-request`（例如 `request-signoff cfo --slug=alpha-deal ...` 连续发两次，`requestId` 不同），`request_signoff` 工具里的 `matchOpenSignoffRequest(requests, line, slug)` 只做 `open.find(item => item.deliverableSlug === slug)`——命中第一条就直接 `markSignoffRequestDecided` 并只发一条 receipt。第二条永远 `open`，用户会看到还剩一条“待签”，但实际上唯一对应的 per-deliverable 签字文件已经写出；新的签字也不会补回第二条/其 receipt。`requestId` 根本没有进入签字工具参数或预填 prompt，无法区分两次请求。

## 运行面
`host`（`packages/company-pack/src/host/commands/signoff-tool.ts:77-90`）与 `deliverables-command.ts`（request-signoff 不持久化 outbound，见 BUG-781）。

## 复现
```sh
node --import tsx/esm -e "
import { mkdirSync, mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import { registerSignoffTool } from './packages/company-pack/src/host/commands/signoff-tool.ts'
import { readCollaborationInbox, writeCollaborationInbox } from './packages/company-pack/src/host/company-node/collaboration-inbox-store.ts'
import { EMPTY_COLLABORATION_INBOX } from './packages/company-pack/src/lib/company/collaboration-inbox.ts'
const ws = mkdtempSync(join(tmpdir(), 'r1-signoff-same-slug-')); mkdirSync(join(ws, '.dsh-company'), { recursive: true })
writeCollaborationInbox(ws, { ...EMPTY_COLLABORATION_INBOX, signoffRequests: [
  { hubMessageId: 'm1', requestId: 'req-1', fromSeat: 'ceo', line: 'Margin line', summary: 'Approve A', deliverableSlug: 'alpha-deal', status: 'open', createdAt: '2026-12-19T00:00:00Z' },
  { hubMessageId: 'm2', requestId: 'req-2', fromSeat: 'ceo', line: 'Margin line', summary: 'Approve B', deliverableSlug: 'alpha-deal', status: 'open', createdAt: '2026-12-19T00:00:01Z' },
] })
const registered = []; const ctx = new Context()
Object.assign(ctx, { tools: { register: (d) => { registered.push(d); return () => {} } }, approval: { request: async () => 'allowed-once' } })
registerSignoffTool(ctx, { workspace: ws, hubCollaboration: { self: 'cfo', hubUrl: 'http://hub.local', hubToken: 't', fetchImpl: async () => new Response(JSON.stringify({ ok: true, message: { id: 'n' } }), { status: 200 }) } })
const tool = registered.find(d => d.name === 'request_signoff')
await tool.execute({ line: 'Margin line', summary: '[deliverable: alpha-deal] Approve B', detail: 'B' }, { agent: { ctx: { get: (n) => n === 'agentPresets' ? { composedPreset: () => 'cfo' } : undefined }, session: { id: 'root-cfo' } }, signal: new AbortController().signal, callId: 'c-1' })
console.log(readCollaborationInbox(ws).signoffRequests.map(r => ({ id: r.requestId, status: r.status })))
"
```
实跑输出：
```text
[
  { id: 'req-1', status: 'decided' },
  { id: 'req-2', status: 'open' }
]
```
（用户点的是 B 的提示，工具却把 req-1 标成 decided。）

## 根因与证据
- `signoff-tool.ts:77-90` 的 `matchOpenSignoffRequest` 在有 slug 时直接 `open.find(item => item.deliverableSlug === slug)`，不比较 `line`/`requestId`，多条同 slug 时固定取第一条；无 slug 时只按 line 唯一匹配（多条同 line 也会返回 undefined，漏匹配）。
- 预填 prompt（`company-hq.tsx` 的 `data-hq-signoff-open` onClick）只带 `[deliverable: slug]`，不带 `requestId`；`request_signoff` 参数 schema 固定无 `deliverable`/`requestId`（P5 有意不扩展以保护 replay 侧车），所以没有唯一请求身份可用。
- 证据：上面实跑两条同 slug 的请求，签字动作只把 `req-1` 变 `decided`，`req-2` 仍 `open`。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#1`（匹配逻辑）＋ `#6`（持久化状态机）。
- 同类排查：`upsertSignoffRequest` 的 dedupe 以 requestId 正确；`markSignoffRequestDecided` 按 requestId 改单条；问题只在 `matchOpenSignoffRequest` 的选取。无 slug 时同 line 多请求的 `byLine.length !== 1` 也会静默不匹配。

## 修复方案与范围
- 根因方向（找 bug 阶段暂不动代码）：在预填 prompt/工具可读上下文中携带 `requestId`（不改公开 schema 也可从 user/message 读）并优先按 requestId 匹配；或对同 slug 多开放请求一一消费/显式报歧义；确认签字文件应写到哪个请求（同 slug 共用路径 vs 每请求独立）。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（跨节点签字语义）。

## 已修判定
- 同交付多条开放请求时，用户点 B 的请求只会让 B 变 `decided` 并收到对应 receipt，A 保持 open；无歧义匹配的回归用例覆盖两条同 slug / 同 line 请求；
- 找不到唯一请求时明确报错，不再静默匹配第一条或漏回执。

## 修复证据

- 改动面：`packages/company-pack/src/host/commands/signoff-tool.ts`
- 红：修复前同一 `pnpm test tests/host/commands/signoff-file.spec.ts` 中 BUG-780 的回归断言为红（旧逻辑见本卡复现）。
- 绿：修复后同一 `pnpm test tests/host/commands/signoff-file.spec.ts` 通过。
- 提交：commit 30c1004c2767980949c268f2fdd20572feba68a9
