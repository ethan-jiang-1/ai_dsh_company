---
status: 已修
severity: P1
opened: 2026-12-19
---

# BUG-772：Hub 长轮询忽略客户端断连，连接中止后仍每 25ms 持续轮询 SQLite 直至 wait 超时

> 严重级别：P1（重要）｜发现：2026-12-19｜状态：已修（2026-12-19）｜审查：agent（独立盲审）— APPROVE (BLOCKERS: 0)
>
> **留痕**：commit 59d653b3

## 症状
`GET /messages?since=...&wait=...` 与 `GET /messages/:id?wait=...` 在客户端主动断开/取消请求后，服务端 `waitForInbox` / `waitForMessage` 循环没有感知断连信号，依然每 `25ms` 不断查询 SQLite 直至 `wait` 到期（默认最长 25 秒 = 单连接残留 ~1,000 次空转 DB 查询）；且服务端若在此时先 `server.close()` 再 `store.close()`，孤儿轮询还会继续触碰已关闭的 DB。

## 运行面
`host`（`packages/company-pack/src/host/hub/hub-server.ts`）。

## 复现
```sh
node --import tsx/esm -e "
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { HubStore } from './packages/company-pack/src/host/hub/hub-store.ts'
import { startHubServer } from './packages/company-pack/src/host/hub/hub-server.ts'
const dir = mkdtempSync(join(tmpdir(), 'hub-lp-'))
const store = new HubStore({ dbPath: join(dir, 'hub.sqlite'), companyId: 'c1' })
store.registerSeat({ seat: 'cfo', nodeId: 'cfo', token: 'tok-cfo' })
let pollCalls = 0
const origList = store.listMessages.bind(store)
store.listMessages = (input) => { pollCalls += 1; return origList(input) }
const srv = await startHubServer({ store, adminToken: 'adm', port: 0 })
const ac = new AbortController()
const p = fetch(srv.url + '/messages?since=99&wait=500', { headers: { authorization: 'Bearer tok-cfo' }, signal: ac.signal }).catch(() => undefined)
await new Promise(r => setTimeout(r, 60))
ac.abort()
await p
const callsAtAbort = pollCalls
await new Promise(r => setTimeout(r, 200))
const callsAfterAbort = pollCalls
await srv.close(); store.close(); rmSync(dir, { recursive: true, force: true })
console.log({ callsAtAbort, callsAfterAbort })
"
```
实跑输出：
```text
W2-5b-longpoll: { callsAtAbort: 3, callsAfterAbort: 10, closeErr: 'none' }
```
（客户端中止 200ms 后，`store.listMessages` 仍新增 7 次无效 SQLite 查询。）

## 根因与证据
- `packages/company-pack/src/host/hub/hub-server.ts:294-310` 的 `waitForInbox` 与 `waitForMessage` 只接收 `(store, seat/id, ..., waitMs)`，未绑定 `response.on('close', ...)` / `AbortSignal`，也未在 `server.close()` 时取消在途长轮询定时器。
- 在 `hub-server.ts:361` 的 `sleep(25)` 期间若连接关闭，既不清除定时器也不跳出 `for (;;)` 循环。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#2`（生命周期 / 清理）与 `#11`（性能 / 资源泄漏）。
- 同类排查：`waitForInbox`（`hub-server.ts:294-301`）与 `waitForMessage`（`hub-server.ts:303-310`）两个长轮询入口共享同一缺陷模式，已合并为本卡。

## 修复方案与范围
- 根因方向（找 bug 阶段暂不动代码）：创建随 `response.on('close')`（及 `server.close()` 的 shutdown `AbortController`）触发的 `AbortSignal`，在 `waitForInbox` / `waitForMessage` 与可取消 `sleep` 中即时中止并立即退出循环；同时评估改用事件通知替代 25ms 忙轮询。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**否**。

## 已修判定
- `pnpm test tests/host/hub/hub-server.spec.ts` 绿灯（修复前长轮询断连后持续轮询用例为红，修复后为绿）；
- 客户端对 `wait=5000` 长轮询 `abort()` 后 50ms 内，`store.listMessages` / `store.getMessage` 调用计数不再增长；`server.close()` 后零残留定时器与 DB 访问。

## 修复证据

- 改动面：`packages/company-pack/src/host/hub/hub-server.ts`、`tests/host/hub/hub-server.spec.ts`
- 红：新增断连停轮询用例后运行 `pnpm test tests/host/hub/hub-server.spec.ts tests/host/hub/hub-pulse.spec.ts` → 3 failed / 13 passed（abort 后 `listCalls` 从 4 升至 11）
- 绿：绑定断连与关停 `AbortSignal` 并用 `sleepWithSignal` 后运行 `pnpm test tests/host/hub/hub-server.spec.ts tests/host/hub/hub-pulse.spec.ts` → 16 passed（盲审修正 `207dc842` 补半关闭与 `server.close()` 在途关停红→绿，17/17 复跑通过）
- 提交：commit 59d653b3
