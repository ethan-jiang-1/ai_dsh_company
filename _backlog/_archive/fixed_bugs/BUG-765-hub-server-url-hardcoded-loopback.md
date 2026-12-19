---
status: 已修
severity: P2
opened: 2026-12-19
---

# BUG-765：startHubServer 绑定非 loopback 地址时返回的 server.url 仍硬编码为 127.0.0.1

> 严重级别：P2（次要）｜发现：2026-12-19｜状态：已修（2026-12-19）｜审查：agent（独立盲审）— APPROVE (BLOCKERS: 0)
>
> **留痕**：commit 59d653b3

## 症状
调用 `startHubServer({ host: '<non-loopback-ip>', ... })` 时，返回对象的 `server.url` 依然硬编码为 `http://127.0.0.1:<port>`。下游直接请求 `server.url` 会触发 `ECONNREFUSED`，而实际监听在指定的非 loopback 接口上的 `http://<host>:<port>` 正常返回 200。

## 运行面
`host`（`packages/company-pack/src/host/hub/hub-server.ts`）。

## 复现
```sh
node --import tsx/esm -e "
import { mkdtempSync, rmSync } from 'node:fs'
import { networkInterfaces, tmpdir } from 'node:os'
import { join } from 'node:path'
import { HubStore } from './packages/company-pack/src/host/hub/hub-store.ts'
import { startHubServer } from './packages/company-pack/src/host/hub/hub-server.ts'
const ip = Object.values(networkInterfaces()).flat().find(i => i && i.family === 'IPv4' && !i.internal)?.address
const dir = mkdtempSync(join(tmpdir(), 'hub-host-'))
const store = new HubStore({ dbPath: join(dir, 'hub.sqlite'), companyId: 'c1' })
const srv = await startHubServer({ store, adminToken: 'adm', host: ip, port: 0 })
let err = 'none'
try { await fetch(srv.url + '/health') } catch (e) { err = String(e.cause?.code ?? e.message) }
const r2 = await fetch('http://' + ip + ':' + srv.port + '/health')
console.log({ boundHost: ip, returnedUrl: srv.url, fetchReturnedUrl: err, fetchRealIp: r2.status })
await srv.close(); store.close(); rmSync(dir, { recursive: true, force: true })
"
```
实跑输出：
```text
{
  boundHost: '192.168.71.184',
  returnedUrl: 'http://127.0.0.1:49670',
  fetchReturnedUrl: 'ECONNREFUSED',
  fetchRealIp: 200
}
```

## 根因与证据
- `packages/company-pack/src/host/hub/hub-server.ts:60` 直接返回 ``url: `http://127.0.0.1:${String(address.port)}` ``，忽略实际监听的 `options.host` / `address.address`（仅当 `host` 为 `0.0.0.0`/`::` 通配地址时才需回落 loopback；IPv6 还需方括号包裹）。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#2`（服务接口契约）。
- 同类排查：`tools/deploy/hub-entry.ts:50` 打印 `s4-hub: ready ${server.url}`，在容器内绑定 `0.0.0.0` 时打印 loopback（虽可本机访问，但若未来传给特定网卡 IP，日志与返回值均失真）。

## 修复方案与范围
- 根因方向（找 bug 阶段暂不动代码）：根据 `address.address` 构造 `url`（`0.0.0.0`/`::` 时用 `127.0.0.1` 或 `[::1]`，其余 IPv4 直用、IPv6 加方括号）。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**否**。

## 已修判定
- `pnpm test tests/host/hub/hub-server.spec.ts` 绿灯（修复前绑定非 loopback 地址用例 `fetch(server.url + '/health')` 为红，修复后为绿）；
- 绑定非 loopback IPv4 后，直接 `fetch(\`${server.url}/health\`)` 返回 HTTP 200；绑定 `0.0.0.0` 时仍返回可达地址。

## 修复证据

- 改动面：`packages/company-pack/src/host/hub/hub-server.ts`、`tests/host/hub/hub-server.spec.ts`
- 红：新增 `formatHubServerUrl` 与非 loopback 绑定测试后运行 `pnpm test tests/host/hub/hub-server.spec.ts tests/host/hub/hub-pulse.spec.ts` → 3 failed / 13 passed（`formatHubServerUrl is not a function`）
- 绿：按真实监听 `address` 派生 URL 后运行 `pnpm test tests/host/hub/hub-server.spec.ts tests/host/hub/hub-pulse.spec.ts` → 16 passed（盲审修正 `207dc842` 后复跑 17 passed）
- 提交：commit 59d653b3
