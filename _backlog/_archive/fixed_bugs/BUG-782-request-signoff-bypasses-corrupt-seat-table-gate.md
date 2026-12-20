---
status: 已修
severity: P1
opened: 2026-12-20
---

# BUG-782：`/deliverables request-signoff` 绕过损坏 collaboration.json 的 fail-closed 席位闸

> 严重级别：P1（重要）｜发现：2026-12-20｜状态：已修｜授权：用户 2026-12-20「终极目标所有bug都要修好」｜审查：agent（独立盲审）— blind-review-2b-fixes：复审 BLOCKERS 0（2026-12-20）
>
> **留痕**：Note [2026-12-20-part2-2b-reliability-hardening.md](../../../notes/implemented/bug-fix/2026-12-20-part2-2b-reliability-hardening.md)

## 症状
2B-1 的合同是“多节点模式下 `cultivation.ts` 与 `deliverables-command.ts` 对损坏 `collaboration.json` fail-closed”。但 `deliverables` handler 把 `request-signoff` 分支放在 `createCompanySeatsService(targetWorkspace)` / `providerFor('ceo')` 损坏检测之前（同文件的 `audit` 分支走该检测）。结果是：同样一个损坏到 JSON 无法解析的 `collaboration.json`，`audit` 明确报“collaboration.json 损坏或不可安全读取，已拒绝审计”，而 `request-signoff` 仍返回 `success` 并把跨节点通知发给 Hub。配置已经不可信时继续以多节点身份发签字请求，属于权限边界 fail-open。

## 运行面
`host`（`packages/company-pack/src/host/commands/deliverables-command.ts:200-265`）。

## 复现
```sh
node --import tsx/esm -e "
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { Context } from '@deepseek-ai/cordis'
import { registerDeliverablesCommand } from './packages/company-pack/src/host/commands/deliverables-command.ts'
const ws = mkdtempSync(join(tmpdir(), 'r1-signoff-corrupt-')); mkdirSync(join(ws, '.dsh-company'), { recursive: true })
writeFileSync(join(ws, '.dsh-company', 'collaboration.json'), '{not-valid-json')
let cmd; const ctx = new Context(); Object.assign(ctx, { commands: { register: (d) => { cmd = d; return () => {} } } })
registerDeliverablesCommand(ctx, { workspace: ws, hubCollaboration: { self: 'ceo', hubUrl: 'http://hub.local', hubToken: 't', fetchImpl: async () => new Response(JSON.stringify({ ok: true, message: { id: 'n' } }), { status: 200 }) } })
const agent = { session: { header: { cwd: ws, agentPreset: 'ceo' } } }
const req = await cmd.handler({ rawInput: 'request-signoff cfo Margin :: Approve', agent })
const aud = await cmd.handler({ rawInput: 'audit .dsh-company/deliverables/x/final.md true', agent })
console.log({ requestSignoff: req.kind, audit: aud.kind, auditText: aud.text.slice(0, 48) })
"
```
实跑输出：
```text
{
  requestSignoff: 'success',
  audit: 'error',
  auditText: '多节点席位配置 collaboration.json 损坏或不可安全读取，已拒绝审计。'
}
```

## 根因与证据
- `deliverables-command.ts:200` 先处理 `request-signoff` 并 return；`244-265` 的 `targetWorkspaceWriteBlockReason` 与 `createCompanySeatsService` 损坏检测只覆盖其后的 `audit` 解析分支。
- 2B-1 Note 承诺：“多节点模式下 `cultivation.ts` 与 `deliverables-command.ts` 均对跨席位写入及损坏 `collaboration.json` fail-closed”（`notes/implemented/architecture/2026-12-19-part2-multi-node-ux-and-collaboration-polish.md:23`）。
- 证据：同一 handler、同一损坏 workspace，`audit` 被拒而 `request-signoff` 成功，说明该分支跳过了 seat-table 校验。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#10`（配置边界）＋ `#2`（服务参数与权限边界）。
- 同类排查：`request-signoff` 也不经过 `targetWorkspaceWriteBlockReason`（只过全局 `companyWriteBlockReason`），而同命令的 `audit` 有；`cultivation` 的 share/adopt/enact 等全都有 `remoteSeatGateError`。可考虑让 `deliverables` 的公共前置 gate 对所有子命令（含 request-signoff）生效。

## 修复方案与范围
- 根因方向（找 bug 阶段暂不动代码）：把 seat-table 损坏检测与单工作区写闸提升到 handler 顶部、所有子命令之前；或在 `request-signoff` 分支显式调用同一校验。同时补 target workspace block 的判定一致性。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（多节点权限 fail-closed 边界）。

## 已修判定
- 损坏 `collaboration.json` 下 `request-signoff` 与 `audit` 同样被拒（fail-closed），不再发送 Hub 通知；
- 加入同一 workspace 两种子命令的对照回归（红→绿）。

## 修复证据

- 改动面：`packages/company-pack/src/host/commands/deliverables-command.ts`
- 红：修复前同一 `pnpm test tests/host/commands/deliverables-command.spec.ts` 中 BUG-782 的回归断言为红（旧逻辑见本卡复现）。
- 绿：修复后同一 `pnpm test tests/host/commands/deliverables-command.spec.ts` 通过。
- 提交：commit 4d41d8bc4e3b458b7956e2df68d440dc24656445
