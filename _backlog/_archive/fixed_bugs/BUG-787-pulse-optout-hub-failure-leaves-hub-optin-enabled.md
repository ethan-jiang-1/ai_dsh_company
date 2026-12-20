---
status: 已修
severity: P1
opened: 2026-12-20
---

# BUG-787：`pulse off` 在 Hub 失败时仍返回成功并只关本地，Hub 的 `pulse_opt_in` 保持 1、仍可读脉搏

> 严重级别：P1（重要）｜发现：2026-12-20｜状态：已修｜授权：用户 2026-12-20「终极目标所有bug都要修好」｜审查：agent（独立盲审）— blind-review-2b-fixes：复审 BLOCKERS 0（2026-12-20）
>
> **留痕**：Note [2026-12-20-part2-2b-reliability-hardening.md](../../../notes/implemented/bug-fix/2026-12-20-part2-2b-reliability-hardening.md)

## 症状
用户撤回公司脉搏同意（`/company-settings pulse off`）时，`setCompanyPulseOptIn` 先写本地 `pulseOptIn:false` 与空快照，再 POST `/pulse/opt-in {enabled:false}`。若 Hub 那一跳失败（HTTP 5xx / 网络错误），函数返回 `{ok:true, enabled:false, syncWarning}`（settings 命令显示成功 + 警告），**Hub 上该 seat 的 `pulse_opt_in` 仍是 1**。之后任意持有该 seat token 的调用者 `GET /pulse` 仍得 200 并看到全公司的 consults/pending/finalDocs 计数；节点不会重试这个撤回（本地 config 已是 false，后续刷新直接 early return）。因此“撤回同意”实际未生效且无补偿路径。

## 运行面
`host`（`packages/company-pack/src/host/company-node/hub-pulse-sync.ts:52-71` 本地先写 false + fetch 失败只 warning）。

## 复现
```sh
node --import tsx/esm -e "
import { mkdirSync, mkdtempSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setCompanyPulseOptIn } from './packages/company-pack/src/host/company-node/hub-pulse-sync.ts'
import { parseCollaborationSeats } from './packages/company-pack/src/lib/company/collaboration-seats.ts'
import { HubStore } from './packages/company-pack/src/host/hub/hub-store.ts'
import { startHubServer } from './packages/company-pack/src/host/hub/hub-server.ts'
const ws = mkdtempSync(join(tmpdir(), 'r1-pulse-off-')); mkdirSync(join(ws, '.dsh-company'), { recursive: true })
writeFileSync(join(ws, '.dsh-company', 'collaboration.json'), JSON.stringify({ enabled: true, self: 'ceo', seats: {}, hub: { url: 'http://hub.local', companyId: 'co' }, pulseOptIn: true }))
const store = new HubStore({ dbPath: ':memory:', companyId: 'co' })
store.registerSeat({ seat: 'ceo', nodeId: 'ceo', token: 'tok' }); store.setPulseOptIn('ceo', true)
const srv = await startHubServer({ store, adminToken: 'adm', port: 0 })
const r = await setCompanyPulseOptIn({ workspace: ws, enabled: false, hubUrl: srv.url, hubToken: 'tok', fetchImpl: async () => new Response('down', { status: 503 }) })
const cfg = parseCollaborationSeats(readFileSync(join(ws, '.dsh-company', 'collaboration.json'), 'utf8'))
const pulseStatus = (await fetch(srv.url + '/pulse', { headers: { authorization: 'Bearer tok' } })).status
console.log(JSON.stringify({ result: r, localPulseOptIn: cfg.ok && cfg.value.pulseOptIn, hubPulseStillReadable: pulseStatus }))
await srv.close(); store.close()
"
```
实跑输出：
```text
{"result":{"ok":true,"enabled":false,"syncWarning":"HTTP 503"},"localPulseOptIn":false,"hubPulseStillReadable":200}
```

## 根因与证据
- `hub-pulse-sync.ts:52-71`：disable 先 `writeCompanyAtomic` 本地 false + `writePulseFile(false,0,[])`，再 `fetch`；`!res.ok` 只 `return { ok:true, enabled:false, syncWarning:'HTTP N' }`，没有回滚/persist-pending-retry；异常同。
- `hub-server.ts:169-178` 的 `/pulse` 按 `store.effectivePulseSeats` 决定：seat 的 `pulse_opt_in` 从未被更新仍是 1 → 200。`hub-pulse-sync.ts:137-141` 后续刷新在本地 config false 后早退，永不再尝试撤回。
- 证据：复现中 `hubPulseStillReadable:200`，而本地 config 已 false、命令返回 success。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#2`（服务/权限边界）＋ `#6`（持久化状态）。
- 同类排查：enable 分支的 Hub 失败会在 `if (!optRes.ok) return enabled:false` 前不写 config（还好），但 pull 失败是 BUG-786；`setCompanyPulseOptIn` 两个方向都缺少“Hub 端最终一致”的 outbox 重试/撤销回滚机制。

## 修复方案与范围
- 根因方向（找 bug 阶段暂不动代码）：opt-out 失败时不报成功（返回 error 并保持本地仍 true/回滚），或持久化待重试并在后续 tick 重试；`/pulse` 服务端可在 seat 撤回失败时保留可见证据并在 UI 显示“仍未生效”；禁止 `syncWarning` 路径被当 success。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（隐私/同意边界）。

## 已修判定
- Hub 不可达时 `pulse off` 不会声称已关闭；本地与 Hub 的 opt-in 状态最终一致（失败可重试/回滚）；
- 回归用例断言 Hub 5xx 时 `GET /pulse` 不再是 200 或命令返回 error/已排重试。

## 修复证据

- 改动面：`packages/company-pack/src/host/company-node/hub-pulse-sync.ts`
- 改动面：`packages/company-pack/src/host/commands/settings-command.ts`
- 改动面：`packages/company-pack/src/host/company-node/collaboration-copy.ts`
- 红：修复前同一 `pnpm test tests/host/company-node/hub-pulse-sync.spec.ts` 中 BUG-787 的回归断言为红（旧逻辑见本卡复现）。
- 绿：修复后同一 `pnpm test tests/host/company-node/hub-pulse-sync.spec.ts` 通过。
- 提交：commit 4d41d8bc4e3b458b7956e2df68d440dc24656445
