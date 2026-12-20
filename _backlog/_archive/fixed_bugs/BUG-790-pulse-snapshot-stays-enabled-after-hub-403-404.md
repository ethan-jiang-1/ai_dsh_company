---
status: 已修
severity: P1
opened: 2026-12-20
---

# BUG-790：Hub 对 `/pulse` 返回 401/403/404 后，节点保留 `enabled:true` 旧计数快照且 UI 继续展示

> 严重级别：P1（重要）｜发现：2026-12-20｜状态：已修｜授权：用户 2026-12-20「终极目标所有bug都要修好」｜审查：agent（独立盲审）— blind-review-2b-fixes：复审 BLOCKERS 0（2026-12-20）
>
> **留痕**：Note [2026-12-20-part2-2b-reliability-hardening.md](../../../notes/implemented/bug-fix/2026-12-20-part2-2b-reliability-hardening.md)

## 症状
`refreshCompanyPulseIfEnabled` 只在 `fetch` 失败时抛（由 duty-host 每 5s 打一条 `warn` 日志），**不更新已有的 `collaboration-pulse.json`**。当 Hub 重置/该 seat 的 `pulse_opt_in` 被清 or token 变化导致 `/pulse` 404/403/401 时，本地快照仍 `enabled:true`、带旧 consults/pending/finalDocs 数字；`company-hq.tsx` 只读本地文件，于是用户界面继续显示脉搏卡与过期计数，且没有任何错误态；是否已撤回/是否有权不可见——用户完全不知道。每一轮还会继续每 5 秒刷日志。

## 运行面
`host`（`packages/company-pack/src/host/company-node/hub-pulse-sync.ts:128-143` 的 catch/未降级）＋ `client`（`company-hq.tsx` 读本地 pulse 文件）。

## 复现
```sh
node --import tsx/esm -e "
import { mkdirSync, mkdtempSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { refreshCompanyPulseIfEnabled } from './packages/company-pack/src/host/company-node/hub-pulse-sync.ts'
import { parseCollaborationPulse } from './packages/company-pack/src/lib/company/collaboration-pulse.ts'
const ws = mkdtempSync(join(tmpdir(), 'r1-pulse-stale403-')); mkdirSync(join(ws, '.dsh-company'), { recursive: true })
writeFileSync(join(ws, '.dsh-company', 'collaboration.json'), JSON.stringify({ enabled: true, self: 'ceo', seats: {}, hub: { url: 'http://hub.local', companyId: 'co' }, pulseOptIn: true }))
writeFileSync(join(ws, '.dsh-company', 'collaboration-pulse.json'), JSON.stringify({ v: 1, enabled: true, updatedAt: 'x', finalDocs: 7, seats: [{ seat: 'ceo', consults: 2, pending: 1 }] }))
let caught = null
try { await refreshCompanyPulseIfEnabled({ workspace: ws, hubUrl: 'http://hub.local', hubToken: 't', fetchImpl: async () => new Response('forbidden', { status: 403 }) }) } catch (e) { caught = String(e) }
const p = parseCollaborationPulse(readFileSync(join(ws, '.dsh-company', 'collaboration-pulse.json'), 'utf8'))
console.log({ threw: caught, snapshotEnabled: p.enabled, finalDocs: p.finalDocs, seats: p.seats.length })
"
```
实跑输出：
```text
{
  threw: 'Error: HTTP 403',
  snapshotEnabled: true,
  finalDocs: 7,
  seats: 1
}
```

## 根因与证据
- `hub-pulse-sync.ts:141` 的 `pullCompanyPulseSnapshot` 抛错（`:116` `if (!res.ok) throw`），`refreshCompanyPulseIfEnabled` 没有 try/catch，promise reject 给 `duty-host.ts:231-235` 的 `.catch`——该 catch 只 `warn` 日志。
- pulse 文件没有被改为 `enabled:false` 或错误态；`company-hq.tsx:1142-1150` 条件读 pulse 文件，`collaborationPulse.enabled` 为 true 即渲染 `data-hq-company-pulse` 与旧计数。
- 证据：403 后 `snapshotEnabled:true` / `finalDocs:7` 仍在。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#9`（UI 状态陈旧）＋ `#2`（权限边界）。
- 同类排查：`setCompanyPulseOptIn` 的失败分支已另见 BUG-786/787；`refreshCompanyPulseIfEnabled` 对 404（404=全员未 opt-in）也未降级。Hub 的 `/pulse` 403 并未在本地 UI 给出“不可见”状态。

## 修复方案与范围
- 根因方向（找 bug 阶段暂不动代码）：刷新失败（尤其 401/403/404）时把本地快照降级/标记 stale 并让 UI 显示错误态；403/404 可能表示本 seat 不再被授权，不应继续展示旧计数；至少不要当成功保留 enabled。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（脉搏隐私/可见性行为）。

## 已修判定
- Hub 401/403/404 后 UI 不再将旧 pulse 快照显示为当前数据；状态可观察（错误/未开启）；重新授权/opt-in 后能恢复；
- 回归用例断言 403 后 snapshot 不再 enabled true 或无 UI 卡片。

## 修复证据

- 改动面：`packages/company-pack/src/host/company-node/hub-pulse-sync.ts`
- 红：修复前同一 `pnpm test tests/host/company-node/hub-pulse-sync.spec.ts` 中 BUG-790 的回归断言为红（旧逻辑见本卡复现）。
- 绿：修复后同一 `pnpm test tests/host/company-node/hub-pulse-sync.spec.ts` 通过。
- 提交：commit 4d41d8bc4e3b458b7956e2df68d440dc24656445
