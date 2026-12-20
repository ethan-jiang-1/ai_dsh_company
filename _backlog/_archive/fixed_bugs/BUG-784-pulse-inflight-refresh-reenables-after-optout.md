---
status: 已修
severity: P1
opened: 2026-12-20
---

# BUG-784：脉搏刷新在途中用户 opt-out，旧 tick 返回后仍写回 `enabled:true` 快照并永久残留

> 严重级别：P1（重要）｜发现：2026-12-20｜状态：已修｜授权：用户 2026-12-20「终极目标所有bug都要修好」｜审查：agent（独立盲审）— blind-review-2b-fixes：复审 BLOCKERS 0（2026-12-20）
>
> **留痕**：Note [2026-12-20-part2-2b-reliability-hardening.md](../../../notes/implemented/bug-fix/2026-12-20-part2-2b-reliability-hardening.md)

## 症状
`refreshCompanyPulseIfEnabled` 在 await `pullCompanyPulseSnapshot` 之前只读过一次 `collaboration.json`；await 期间用户执行 `/company-settings pulse off`，本地 config 与 pulse 文件都被写成 disabled，但旧 tick 不重读 config、也不比对世代，返回后照旧 `writePulseFile(workspace, true, snapshot)`。最终 `collaboration.json.pulseOptIn=false` 而 `collaboration-pulse.json.enabled=true`（还带着旧计数）；而 `refreshCompanyPulseIfEnabled` 后续 tick 因 config 为 false 直接 return，**再也不会把文件改回 false**。HQ 继续把脉搏卡显示为已开启并展示旧计数（并可能继续在 Hub 上 opt-in/可见）。

## 运行面
`host`（`packages/company-pack/src/host/company-node/hub-pulse-sync.ts:134-142` 的 await 后无条件写入）＋ `client` 读文件展示。

## 复现
```sh
node --import tsx/esm -e "
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { refreshCompanyPulseIfEnabled, setCompanyPulseOptIn } from './packages/company-pack/src/host/company-node/hub-pulse-sync.ts'
import { parseCollaborationPulse } from './packages/company-pack/src/lib/company/collaboration-pulse.ts'
const ws = mkdtempSync(join(tmpdir(), 'r1-pulse-stale-')); mkdirSync(join(ws, '.dsh-company'), { recursive: true })
writeFileSync(join(ws, '.dsh-company', 'collaboration.json'), JSON.stringify({ enabled: true, self: 'ceo', seats: {}, hub: { url: 'http://hub.local', companyId: 'co' }, pulseOptIn: true }))
let release; const pending = new Promise(r => { release = r })
const r = refreshCompanyPulseIfEnabled({ workspace: ws, hubUrl: 'http://hub.local', hubToken: 't', fetchImpl: () => pending })
await new Promise(r => setTimeout(r, 10))
await setCompanyPulseOptIn({ workspace: ws, enabled: false, hubUrl: 'http://hub.local', hubToken: 't', fetchImpl: async () => new Response('{\"ok\":true}', { status: 200 }) })
const off = parseCollaborationPulse(readFileSync(join(ws, '.dsh-company', 'collaboration-pulse.json'), 'utf8'))
release(new Response(JSON.stringify({ ok: true, pulse: { finalDocs: 9, seats: [] } }), { status: 200 })); await r
const after = parseCollaborationPulse(readFileSync(join(ws, '.dsh-company', 'collaboration-pulse.json'), 'utf8'))
console.log({ afterOptOut: off.enabled, afterStaleTick: after.enabled, finalDocs: after.finalDocs })
"
```
实跑输出：
```text
{ afterOptOut: false, afterStaleTick: true, finalDocs: 9 }
```

## 根因与证据
- `hub-pulse-sync.ts:128-143`：`refreshCompanyPulseIfEnabled` 在开头 `readCollaborationInbox`（读 collaboration.json），随后 `await pullCompanyPulseSnapshot(options)`，**await 后无任何 config/世代复检**直接 `writePulseFile(workspace, true, ...)`。
- `setCompanyPulseOptIn(..., enabled:false)`（`hub-pulse-sync.ts:52-55`）写 config false + 空 pulse 文件；旧 tick 返回后把它覆盖。
- 后续 5s tick 读到 config false → 直接 return（`:140`），不会纠正这个矛盾状态；`company-hq.tsx` 仅按 `collaborationPulse.enabled` 展示。
- 证据：逐字复现 `afterOptOut:false → afterStaleTick:true`。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#8`（并发）＋ `#9`（UI 状态）。
- 同类排查：`setCompanyPulseOptIn` enable 分支也先读 config→await→写回（与 `syncHubSeatSnapshot` 等并发写可能互相覆盖，同样缺少 CAS）；`refreshCompanyPulseIfEnabled` 在 dispose 的 AbortSignal 下同样只 abort fetch，无写前复检。

## 修复方案与范围
- 根因方向（找 bug 阶段暂不动代码）：await 后重读 config（generation/optIn 校验），仅在仍 `pulseOptIn===true` 时写；写前与 `setCompanyPulseOptIn` 使用同一把串行/CAS 锁；或给 pulse 快照加 generation，不允许旧 token 覆盖新状态。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**否**（内部异步健壮性）。

## 已修判定
- opt-out 后有在途 refresh 返回时，pulse 文件仍为 disabled、UI 不显示脉搏；不会永久残留 enabled:true；
- 回归用例用可控 deferred fetch 复现并断言 opt-out 后旧 tick 不写回。

## 修复证据

- 改动面：`packages/company-pack/src/host/company-node/hub-pulse-sync.ts`
- 红：修复前同一 `pnpm test tests/host/company-node/hub-pulse-sync.spec.ts` 中 BUG-784 的回归断言为红（旧逻辑见本卡复现）。
- 绿：修复后同一 `pnpm test tests/host/company-node/hub-pulse-sync.spec.ts` 通过。
- 提交：commit 4d41d8bc4e3b458b7956e2df68d440dc24656445
