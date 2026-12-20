---
status: 已修
severity: P0
opened: 2026-12-20
---

# BUG-805：Hub 在途长轮询与慢写请求绕过 `seatEpoch` / token 吊销

> 严重级别：P0（阻断）｜发现：2026-12-20｜状态：已修｜授权：用户 2026-12-20「终极目标所有bug都要修好」｜审查：agent（独立盲审）— Batch B 三轮盲审：BLOCKERS 0（2026-12-20）
>
> **留痕**：Note [2026-12-20-multi-node-hub-duty-and-docs-hardening.md](../../../../notes/implemented/bug-fix/2026-12-20-multi-node-hub-duty-and-docs-hardening.md)

## 症状
Hub 仅在请求抵达首部时调用一次 `requireSeat` 并丢弃 `seatEpoch` / `nodeId`：
1. **吊销后长轮询继续泄密**：已被轮换吊销的旧席位 token 在 `GET /messages?since=...&wait=25000`（或 `GET /messages/<id>?wait=25000`）在途期间，管理员完成 token 轮换并提升 `seatEpoch` 后，新产生的机密消息仍会被 HTTP 200 推送给旧 token 持有者；
2. **吊销后慢写仍提交**：旧 token 在发完请求头与首字节后挂起，轮换完成后再发完剩余请求体，`readJson` 无超时限制，随后 `store.putDoc` / `store.postNotice` 等仍会以该席位身份落库。

## 运行面
`host`（`packages/company-pack/src/host/hub/hub-server.ts` 与 `hub-store.ts`）。

## 复现
HEAD `79963262` 动态实跑（真实 `HubStore` + 真实 `startHubServer`）：
```sh
node --import tsx/esm -e "
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'; import { join } from 'node:path'
import { HubStore } from './packages/company-pack/src/host/hub/hub-store.ts'
import { startHubServer } from './packages/company-pack/src/host/hub/hub-server.ts'
const d = mkdtempSync(join(tmpdir(), 'r1-poll-'))
const s = new HubStore({ dbPath: join(d, 'hub.sqlite'), companyId: 'co' })
s.registerSeat({ seat: 'ceo', nodeId: 'ceo', token: 'tok-ceo' })
s.registerSeat({ seat: 'cfo', nodeId: 'cfo', token: 'tok-cfo', seatEpoch: 1 })
const srv = await startHubServer({ store: s, adminToken: 'adm', port: 0 })
try {
  const poll = fetch(srv.url + '/messages?since=0&wait=5000', { headers: { authorization: 'Bearer tok-cfo' } }).then(async r => ({ ok: r.ok, j: await r.json() }))
  await new Promise(r => setTimeout(r, 80))
  s.registerSeat({ seat: 'cfo', nodeId: 'cfo', token: 'tok-cfo-v2', seatEpoch: 2 })
  s.postNotice({ from: 'ceo', to: 'cfo', threadKey: 't1', body: 'POST-REVOCATION-SECRET' })
  const res = await poll
  console.log({ ok: res.ok, deliveredCount: res.j.messages.length, deliveredBodies: res.j.messages.map(m => m.body), authNowWithOldToken: s.authenticate('tok-cfo') })
} finally { await srv.close(); s.close(); rmSync(d, { recursive: true, force: true }) }
"
```
实跑输出：
```text
{
  ok: true,
  deliveredCount: 1,
  deliveredBodies: [ 'POST-REVOCATION-SECRET' ],
  authNowWithOldToken: undefined
}
```

## 根因与证据
- `packages/company-pack/src/host/hub/hub-server.ts:369-374`：`requireSeat` 返回 `{ seat }`，丢弃了 `auth.seatEpoch` 与 `auth.nodeId`。
- `packages/company-pack/src/host/hub/hub-server.ts:382-414`：`waitForInbox` 与 `waitForMessage` 循环内仅查 `store.listMessages` / `store.getMessage`，从未复检 bearer token / `seatEpoch`。
- `packages/company-pack/src/host/hub/hub-server.ts:210-341`：所有 `POST`/`PUT` 路由都在 `await readJson(request)` 之前做一次鉴权，既无请求体读超时，也未在提交写库前复核 token / `seatEpoch`；`hub-store.ts:224-231` 只提供入口一次性校验。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#6`（吊销与会话契约）与 `#8`（并发时序）。
- 同类排查：现有 `BUG-764` 测试仅同步校验轮换后的 `store.authenticate(oldToken)`，未测跨轮换的在途长轮询与慢请求体写入。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码）：`requireSeat` 保留 `(seat, nodeId, seatEpoch, token)` 并在长轮询每轮返回前与 `readJson` 完成后写库前复核 `authenticate(token)` 且 `seatEpoch` 未变（失效即 401 终止）；为 `readJson` 增设合理请求体读超时。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（token 吊销语义失效，吊销后可继续泄密或写入）。

## 已修判定
- 上述在途长轮询复现中，token 轮换后旧长轮询立即返回 401 且不送达 `POST-REVOCATION-SECRET`；
- 跨轮换完成的慢 `POST`/`PUT` 写请求返回 401 且数据库零变更；补齐 `hub-server` 时序单测。

## 修复证据

- 改动面：`packages/company-pack/src/host/hub/hub-server.ts`
- 红：修复前同一 `pnpm test tests/host/hub/hub-server.spec.ts` 对应 BUG 回归断言为红（旧实现仅在入口鉴权一次，长轮询与慢请求体等待期间 token/seatEpoch 被吊销后仍继续返回消息或写入。）。
- 绿：修复后同一 `pnpm test tests/host/hub/hub-server.spec.ts` 通过（assertSeatStillValid 在长轮询回调及每次 await readJson 后写入前复核并返回 401。）。
- 提交：commit 9bd4117a930dd64c2a04e4d0baa5df93cef0573c
