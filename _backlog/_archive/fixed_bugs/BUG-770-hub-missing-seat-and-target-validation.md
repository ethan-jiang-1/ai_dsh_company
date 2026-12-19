---
status: 已修
severity: P1
opened: 2026-12-19
---

# BUG-770：Hub 缺失席位角色与投递目标校验，允许注册假角色、自问及向不存在席位投递

> 严重级别：P1（重要）｜发现：2026-12-19｜状态：已修（2026-12-19）｜审查：agent（独立盲审）— APPROVE (BLOCKERS: 0)｜授权：用户 2026-12-19（全批 13 张缺陷修复授权）
>
> **留痕**：Note notes/implemented/architecture/2026-12-18-company-hub.md

## 症状
Hub 在 `POST /seats`、`POST /messages` 与 `POST /notices` 均未校验席位是否为合法公司角色、目标席位是否存在，以及 `from === to` 自咨询。实测全部返回 `HTTP 200`，并在 SQLite 中写入 `ghost-role` 假席位与永远无人认领的 `pending` 咨询 / `sent` 通知，导致请求方无限等待或脏数据堆积。

## 运行面
`host`（`packages/company-pack/src/host/hub/hub-store.ts`、`packages/company-pack/src/host/hub/hub-server.ts`）。

## 复现
```sh
node --import tsx/esm -e "
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { HubStore } from './packages/company-pack/src/host/hub/hub-store.ts'
import { startHubServer } from './packages/company-pack/src/host/hub/hub-server.ts'
const dir = mkdtempSync(join(tmpdir(), 'hub-seat-val-'))
const store = new HubStore({ dbPath: join(dir, 'hub.sqlite'), companyId: 'c1' })
store.registerSeat({ seat: 'ceo', nodeId: 'ceo', token: 'tok-ceo' })
const srv = await startHubServer({ store, adminToken: 'adm', port: 0 })
const badSeat = await fetch(srv.url + '/seats', {
  method: 'POST', headers: { authorization: 'Bearer adm', 'content-type': 'application/json' },
  body: JSON.stringify({ seat: 'ghost-role', nodeId: 'n1', token: 'tok-g' }),
})
const badTo = await fetch(srv.url + '/messages', {
  method: 'POST', headers: { authorization: 'Bearer tok-ceo', 'content-type': 'application/json' },
  body: JSON.stringify({ to: 'nonexistent', threadKey: 't1', prompt: 'hi' }),
})
const selfConsult = await fetch(srv.url + '/messages', {
  method: 'POST', headers: { authorization: 'Bearer tok-ceo', 'content-type': 'application/json' },
  body: JSON.stringify({ to: 'ceo', threadKey: 't1', prompt: 'self' }),
})
const badNotice = await fetch(srv.url + '/notices', {
  method: 'POST', headers: { authorization: 'Bearer tok-ceo', 'content-type': 'application/json' },
  body: JSON.stringify({ to: 'nonexistent', threadKey: 't1', body: 'hi' }),
})
console.log({ badSeat: badSeat.status, badTo: badTo.status, selfConsult: selfConsult.status, badNotice: badNotice.status })
await srv.close(); store.close(); rmSync(dir, { recursive: true, force: true })
"
```
实跑输出：
```text
W2-5a: { badSeat: 200, badTo: 200, selfConsult: 200, badNotice: 200 }
```

## 根因与证据
- `packages/company-pack/src/host/hub/hub-store.ts:157-158` `registerSeat` 只判非空，未校验 `isRoleId(input.seat)`。
- `packages/company-pack/src/host/hub/hub-store.ts:229-250` `claimOrSubscribe` 只判 `prompt` 非空，未校验 `to` 已注册、是否为合法角色或 `from !== to`。
- `packages/company-pack/src/host/hub/hub-store.ts:371-376` `postNotice` 同样未校验 `to` 已注册或合法角色。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#1`（输入校验）与 `#6`（消息契约）。
- 同类排查：三个写入入口均缺少席位合法性校验；而 `DutyShell` 侧会拒 `from === to` 和未知角色，导致 Hub 收下消息后节点 worker 才失败或永久无人消费。

## 修复方案与范围
- 根因方向（找 bug 阶段暂不动代码）：在 `HubStore` 三处写入口统一复用 `isRoleId` 校验席位并拒绝 `to` 未注册及 `claimOrSubscribe` 自咨询（`from === to`），返明确 `invalid` / `not-found`（400/404）；注：核对现有 `tests/host/hub/` 是否使用非角色测试席位名，必要时同步对齐夹具。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（改变 Hub HTTP 公开契约；修前需核对既有单测夹具与 Note）。

## 已修判定
- `pnpm test tests/host/hub/hub-store.spec.ts tests/host/hub/hub-server.spec.ts` 绿灯（修复前非法角色/未注册目标/自咨询用例为红，修复后为绿）；
- `POST /seats` 注册非公司角色返回 400；
- `POST /messages` 向未注册席位或自己发 consult 返回 400/404 且不入库；
- `POST /notices` 向未注册席位发 notice 返回 400/404 且不入库。

## 修复证据

- 改动面：`packages/company-pack/src/host/hub/hub-store.ts`、`tests/host/hub/hub-store.spec.ts`、`tests/host/hub/hub-server.spec.ts`
- 红：新增假角色、自问与未注册目标用例后运行 `pnpm test tests/host/hub/hub-store.spec.ts tests/host/hub/hub-server.spec.ts` → 4 failed / 19 passed（未抛 `HubError(invalid)` 且 HTTP 返回 200）
- 绿：统一校 `isRoleId`、已注册收发席位与禁自发后运行 `pnpm test tests/host/hub/hub-store.spec.ts tests/host/hub/hub-server.spec.ts` → 23 passed（同域 77/77 全绿）
- 提交：commit 88b60f6a
