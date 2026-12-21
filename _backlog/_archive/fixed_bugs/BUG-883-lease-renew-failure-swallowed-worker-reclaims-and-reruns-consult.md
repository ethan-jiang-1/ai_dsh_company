---
status: 已修
severity: P1
opened: 2026-12-21
---
# BUG-883：续约失败被吞——租约过期后同一 worker 重新 claim 并重跑整轮 consult（双执行、首答丢弃）

> 严重级别：P1（重要）｜发现：2026-12-21｜状态：已修｜授权：用户 2026-12-21「bug都得修啊……静默自主执行」
>
> **留痕**：commit 6197494187de60cbe9f3f94838198f838929ef3a

## 症状
consult 最长 30 分钟、Hub 租约 10 分钟，靠 1/3 租约周期的 `renew` 续期（`hub-duty.ts:353-357`）。但续约**失败只 `onError` 一下，不 abort 正在跑的 consult**。一旦续约失败/超时累计 10 分钟（Hub 短暂不可达、长 GC 等），`HubStore.renewClaim` 自己先 `expireStaleLeases()`（`hub-store.ts:411`）把消息改回 `pending`；consult 返回后 `postResult` 因 state 不是 `claimed` 失败，3 次重试后抛出；`finally` 删除 `inFlightConsults`（`:378-380`）；主循环的 pending 回补（`hub-store.ts:331-342`）重新列出它 → 再 claim → **同一 worker 把整轮 consult 再跑一遍**。第一轮答案丢失，模型/工具双执行（draft tier 还会重复写草稿），与 BUG-842 的「不重跑」契约相反。

## 运行面
`host`（`packages/company-pack/src/host/company-node/hub-duty.ts:353-357`、`hub-duty.ts:374-379`；`host/hub/hub-store.ts:408-424` 的 renew 先 expire；`:331-342` pending 回补）。

## 复现
```sh
node --import tsx/esm --input-type=module <<'EOF'
import { HubStore } from './packages/company-pack/src/host/hub/hub-store.ts'
import { startHubServer } from './packages/company-pack/src/host/hub/hub-server.ts'
import { startHubDutyWorker } from './packages/company-pack/src/host/company-node/hub-duty.ts'
let nowMs = 1_000_000
const store = new HubStore({ dbPath: ':memory:', companyId: 'co', now: () => nowMs })
const server = await startHubServer({ store, adminToken: 'admin', port: 0 })
store.registerSeat({ seat: 'ceo', nodeId: 'ceo-node', token: 'ceo-token', seatEpoch: 1 })
store.registerSeat({ seat: 'cfo', nodeId: 'cfo-node', token: 'cfo-token', seatEpoch: 1 })
const msg = store.claimOrSubscribe({ from: 'ceo', to: 'cfo', threadKey: 't', prompt: 'Q' })
let runs = 0; let release; const gate = new Promise((r) => { release = r }); let started; const startedP = new Promise((r) => { started = r })
const worker = startHubDutyWorker({ seat: 'cfo', hubUrl: server.url, token: 'cfo-token', pollWaitMs: 50, leaseRenewMs: 20,
  consult: async () => { runs += 1; if (runs === 1) { started(); await gate } return { ok: true, text: `ANSWER-${String(runs)}` } }, onError: () => {} })
await startedP
nowMs += 11 * 60 * 1000
await new Promise(r => setTimeout(r, 120))
console.log('after lease expiry, state =', store.getMessage(msg.id, 'ceo').state, 'runs =', runs)
release(); await new Promise(r => setTimeout(r, 3500))
console.log('after first turn resolves: state =', store.getMessage(msg.id, 'ceo').state, 'runs =', runs)
console.log('result text =', store.getMessage(msg.id, 'ceo').result?.text)
await worker.stop(); await server.close(); store.close()
EOF
```
实跑输出：
```text
after lease expiry, state = pending runs = 1
after first turn resolves: state = done runs = 2
result text = ANSWER-2
```

## 根因与证据
- `packages/company-pack/src/host/company-node/hub-duty.ts:353-357`：续约 timer 的 `.catch(error => { if (!combined.aborted) options.onError?.(error) })` 只记日志，不 abort `combined`。
- `hub-store.ts:408-424`：`renewClaim` 先 `expireStaleLeases()`，租约已过 → state 变 `pending` → 抛 state error。
- `hub-duty.ts:374-379`：`postResult` 失败重试 3 次后抛出 → `.finally` 删除 inFlight → 主循环 `listMessages` 的 pending 回补（`hub-store.ts:331-342`）再次列出 → 再次 claim。
- 不是 BUG-842（那条是「根本没有续约」）；这是修复后的**续约失败分支**漏洞。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#6`（状态机 / 租约）与 `#8`（并发写）。
- 同类排查：`renew` 失败后的状态处理、`expireStaleLeases` 的 pending 回补与 `inFlightConsults` 的交互；`BUG-855` 的 pending 回补引入的新触发路径。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码；不改 `vendor/dsh/`）：续约失败/租约丢失时立即 abort 当前 consult（或标记失租，不再 postResult 后重跑）；`expireStaleLeases` 对「同一 worker 仍在跑」的轮次不应回补成可重新 claim；补「续约失败→不重跑」的 spec。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（同一 consult 双执行、首答丢失）。

## 已修判定
- 上述复现 `runs` 保持 1（或续约失败后该轮不再被 claim）；`result text` 为 `ANSWER-1` 或明确 failed，绝不出现 `ANSWER-2`；
- 正常续约 / 启动 recover 的既有行为不回归。

## 修复证据

- 改动面：`packages/company-pack/src/host/company-node/hub-duty.ts`、`tests/host/company-node/hub-duty.spec.ts`
- 红：修复前 `pnpm test tests/host/company-node/hub-duty.spec.ts` 新增的 BUG 回归断言失败（实跑红）。
- 绿：接回修复后同一 `pnpm test tests/host/company-node/hub-duty.spec.ts` 通过（绿）。
- 提交：commit 6197494187de60cbe9f3f94838198f838929ef3a
