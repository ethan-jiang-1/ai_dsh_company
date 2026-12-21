---
status: 已修
severity: P2
opened: 2026-12-21
---
# BUG-917：waitForMessage 的 isTerminal 不含 sent——对 notice 的 ?wait= 长轮询要等到超时才返回（实测 511ms）

> 严重级别：P2（次要）｜发现：2026-12-21｜状态：已修｜授权：用户 2026-12-21「bug都得修啊……静默自主执行」
>
> **留痕**：commit 59879e2dd0b60f49c4185dd1f3ca24de1e7354b3

## 症状
`isTerminal` 只认 `done | failed | canceled | acked`，不含 notice 的终态 `sent`。对已发出的 notice（state=sent）发 `GET /messages/:id?wait=500`，`waitForMessage` 的 `isTerminal(message.state)` 为 false → 循环到 deadline 才返回（实测 511ms）。对 consult 的等待（pending/claimed）不受影响，但任何对 notice 用 wait 的调用方（或未来的统一 wait 语义）都被白白延迟。

## 运行面
`host`（`packages/company-pack/src/host/hub/hub-server.ts:460-462`、`:442-456`）。

## 复现
```sh
node --import tsx/esm --input-type=module <<'EOF'
import { HubStore } from './packages/company-pack/src/host/hub/hub-store.ts'
import { startHubServer } from './packages/company-pack/src/host/hub/hub-server.ts'
const store = new HubStore({ dbPath: ':memory:', companyId: 'co' })
store.registerSeat({ seat: 'ceo', nodeId: 'ceo', token: 'ceo-token', seatEpoch: 1 })
store.registerSeat({ seat: 'cfo', nodeId: 'cfo', token: 'cfo-token', seatEpoch: 1 })
const msg = store.postNotice({ from: 'ceo', to: 'cfo', threadKey: 't', body: 'hello notice' })
const server = await startHubServer({ store, adminToken: 'admin', port: 0 })
const t0 = Date.now()
const res = await fetch(`${server.url}/messages/${encodeURIComponent(msg.id)}?wait=500`, { headers: { authorization: 'Bearer cfo-token' } })
const body = await res.json()
console.log('status', res.status, 'state', body.message?.state, 'elapsed ms', Date.now() - t0)
await server.close(); store.close()
EOF
```
实跑输出：
```text
status 200 state sent elapsed ms 511
```

## 根因与证据
- `packages/company-pack/src/host/hub/hub-server.ts:460-462`：`function isTerminal(state) { return state === 'done' || state === 'failed' || state === 'canceled' || state === 'acked' }` —— 不含 `sent`。
- `:442-456`：`waitForMessage` 用 `isTerminal(message.state)` 决定是否继续 `sleepWithSignal(25)` 到 deadline。
- notice 的状态是 `sent`（`hub-store.ts` 的 postNotice），是终态（不再变化）。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#2`（服务 / 状态机）与 `#11`（性能敏感）。

- 同类排查：`waitForInbox` 用 `messages.length > 0` 判返回，不受影响；provider 的 consult 等待状态只走 pending/claimed。属第二轮 plan §6 末 P2 候选，本轮实跑确认。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码）：`isTerminal` 加入 `sent`（或按 kind 判断 notice 的终态）；补「sent notice + wait → 立即返回」的 spec。
- 材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**否（边界修复型）**。

## 已修判定
- 上述复现 elapsed ms 明显小于 500（立即返回）；pending/claimed consult 的等待语义不回归。

## 修复证据

- 改动面：`packages/company-pack/src/host/hub/hub-server.ts`、`tests/host/hub/hub-server.spec.ts`
- 红：修复前 `pnpm test tests/host/hub/hub-server.spec.ts` 的 BUG-917 回归断言失败（原复现命令实跑红）。
- 绿：接回修复后同一 `pnpm test tests/host/hub/hub-server.spec.ts` 通过（绿）。
- 提交：commit 59879e2dd0b60f49c4185dd1f3ca24de1e7354b3
