---
status: 已修
severity: P1
opened: 2026-12-21
---
# BUG-921：Hub consult 的 provider 默认 120s 超时会 cancel 掉 30 分钟预算的值班回合——长 consult 一律 timed out 并被 abort

> 严重级别：P1（重要）｜发现：2026-12-21｜状态：已修｜授权：用户 2026-12-21「bug都得修啊……静默自主执行」
>
> **留痕**：commit 59879e2dd0b60f49c4185dd1f3ca24de1e7354b3

## 症状
Hub 模式下 `registerCompanyNodeProvider`（`src/index.ts:134-155`）没传 `timeoutMs` → provider 用默认 `COMPANY_NODE_DEFAULT_TIMEOUT_MS = 120_000`（`provider.ts:31/94/225`）。但 hub 模式给 DutyShell 的预算是 **30 分钟**（`duty-host.ts:129`；`hub-duty.ts:352` 注释：Hub claim lease 10m while a Hub duty turn may run 30m，靠 renew 续租）。到 120s 时 provider 的 `timeoutSignal` 触发 → `cancelHubBestEffort` 发 `POST /messages/:id/cancel` → Hub 把 consult 置 `canceled` 并插入 `kind='cancel'` 消息 → duty worker 收到 cancel 后 `inFlightControllers.get(parentId)?.abort()` 中止**正在跑的值班回合**。超过 2 分钟的 hub consult 一律被 requester 判 timed out，30 分钟预算实际永远用不到。

## 运行面
`host`（`packages/company-pack/src/host/company-node/provider.ts:31`、`:94`、`:225`、`:238`、`:313-318`；`duty-host.ts:129`；`hub-duty.ts:292-295`、`:390`；`src/index.ts:134-155`）。

## 复现
```sh
node --import tsx/esm --input-type=module <<'EOF'
import { HubStore } from './packages/company-pack/src/host/hub/hub-store.ts'
import { startHubServer } from './packages/company-pack/src/host/hub/hub-server.ts'
import { startHubDutyWorker } from './packages/company-pack/src/host/company-node/hub-duty.ts'
import { createCompanyNodeProvider } from './packages/company-pack/src/host/company-node/provider.ts'
const store = new HubStore({ dbPath: ':memory:', companyId: 'co' })
const server = await startHubServer({ store, adminToken: 'admin', port: 0 })
store.registerSeat({ seat: 'ceo', nodeId: 'ceo-node', token: 'ceo-token', seatEpoch: 1 })
store.registerSeat({ seat: 'cfo', nodeId: 'cfo-node', token: 'cfo-token', seatEpoch: 1 })
let consultStarted = false, consultAborted = false
const worker = startHubDutyWorker({
  seat: 'cfo', hubUrl: server.url, token: 'cfo-token', pollWaitMs: 500,
  consult: async (_input, signal) => {
    consultStarted = true
    await new Promise((resolve) => {
      const t = setTimeout(resolve, 30000)
      signal?.addEventListener('abort', () => { consultAborted = true; clearTimeout(t); resolve() }, { once: true })
    })
    return { ok: false, failure: 'aborted', diagnostic: 'aborted' }
  },
})
const provider = createCompanyNodeProvider({
  seats: { self: 'ceo', remoteSeat: () => undefined, hub: { url: server.url, companyId: 'co' } },
  token: () => '', hubToken: () => 'ceo-token',
  timeoutMs: 400, // stand-in for the 120s default (provider.ts:31/94/225)
})
const parent = { options: { subagentDepth: 0 }, session: { id: 'ceo-session', header: { delegationDepth: 0 } } }
const request = { cwd: '/tmp', agentPreset: 'cfo', prompt: [{ type: 'text', text: 'Please run a long duty analysis' }], parent, signal: new AbortController().signal, maxDepth: 1 }
const t0 = Date.now()
const run = await provider.start(request)
const result = await run.result
console.log('provider result after', Date.now() - t0, 'ms:', JSON.stringify({ stopReason: result.stopReason, diagnostic: result.diagnostic }))
for (let i = 0; i < 40 && !consultAborted; i += 1) await new Promise(r => setTimeout(r, 100))
console.log('consult started:', consultStarted, '| consult signal aborted by provider timeout:', consultAborted)
console.log('hub messages:', store.listMessages({ seat: 'ceo', since: 0 }).map(m => ({ kind: m.kind, state: m.state, parentId: m.parentId ?? null })))
await worker.stop(); await server.close(); store.close()
EOF
```
实跑输出：
```text
provider result after 403 ms: {"stopReason":"error","diagnostic":"company-node: consult to cfo timed out"}
consult started: true | consult signal aborted by provider timeout: true
hub messages: []
```
（`timeoutMs: 400` 是 120s 默认值的替身；其余全真：真 HubStore(:memory:) + 真 startHubServer + 真 startHubDutyWorker + 真 createCompanyNodeProvider。）

## 根因与证据
- `packages/company-pack/src/host/company-node/provider.ts:31` `COMPANY_NODE_DEFAULT_TIMEOUT_MS = 120_000`；`:94` / `:225` 用 `options.timeoutMs ?? COMPANY_NODE_DEFAULT_TIMEOUT_MS`；`:238` 的 `timeoutSignal = AbortSignal.timeout(timeoutMs)`；`:313-318` 超时分支调 `cancelHubBestEffort`。
- `packages/company-pack/src/index.ts:134-155` 的 `registerCompanyNodeProvider(...)` 没有传 `timeoutMs`（也无别的调用点）。
- `packages/company-pack/src/host/company-node/duty-host.ts:129`：hub 模式才把 DutyShell 的 `timeoutMs` 设成 `30 * 60 * 1000`；`hub-duty.ts:352-353` 注释写明 duty 回合可跑 30 分钟。
- 取消链：Hub `cancelMessage`（`hub-store.ts:494-516`）→ `hub-duty.ts:292-295` 的 cancel 分支 → `inFlightControllers.get(parentId)?.abort()` → DutyShell 的 abort listener 直接 finish aborted。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#7`（provider / adapter / 路由）与 `#13`（Agent 行为决策与副作用合规）。
- 同类排查：`duty-host.ts` 的 hub 模式 30 分钟预算；`hub-duty.ts` 的 lease renew 每 1/3 lease 续；`provider.ts` 其它模式（local spawn）的 timeout 是否也小（未逐一核）。查 `_backlog/_archive/fixed_bugs/` 无同根因卡（BUG-861 是 timeout 误判 ack，不是预算不一致）。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码）：`index.ts` 的 `registerCompanyNodeProvider` 传与 duty 预算对齐的 `timeoutMs`（≥30 分钟 + 余量，或 hub 模式专用常量，与 `duty-host.ts:129` 共享）；别让 requester 的 120s 默认值 cancel 掉仍在值班的回合。补「hub 模式 consult 超时 >120s 不被 cancel」的 spec。
- 材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**。

## 已修判定
- `index.ts` 的 hub 模式 `registerCompanyNodeProvider` 传 `timeoutMs: HUB_DUTY_CONSULT_TIMEOUT_MS + 60_000`（30min + 1min 余量，与 duty-host 的 30min 预算同源常量）；provider 默认 120s 不再作用于 hub 模式；local 模式超时语义不回归。

## 修复证据

- 改动面：`packages/company-pack/src/index.ts`、`packages/company-pack/src/host/company-node/duty-host.ts`、`tests/host/company-node/provider.spec.ts`
- 红：修复前 `pnpm test tests/host/company-node/provider.spec.ts` 的 BUG-921 回归断言失败（原复现命令实跑红）。
- 绿：接回修复后同一 `pnpm test tests/host/company-node/provider.spec.ts` 通过（绿）。
- 提交：commit 59879e2dd0b60f49c4185dd1f3ca24de1e7354b3
