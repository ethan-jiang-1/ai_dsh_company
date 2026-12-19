---
status: 已修
severity: P1
opened: 2026-12-19
---

# BUG-769：Hub 畸形 percent 编码触发未捕获 500 且 If-Match/query 用宽松 parseInt 放行非法值

> 严重级别：P1（重要）｜发现：2026-12-19｜状态：已修（2026-12-19）｜审查：agent（独立盲审）— APPROVE (BLOCKERS: 0)
>
> **留痕**：commit 2da0252e

## 症状
① 向 `/docs/%E0%A4%A` 或 `/messages/%` 等含非法 percent 编码的路径发起请求时，Hub 未捕获 `decodeURIComponent` 抛出的 `URIError`，返回 `HTTP 500 hub internal error` 而非 `400`。② 向 `PUT /docs/:path` 传 `If-Match: 0abc` 或 `If-Match: 1.9` 时，被 `Number.parseInt` 宽松截断成 `0` 和 `1` 并静默返回 `HTTP 200` 成功写入，破坏乐观锁契约。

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
const dir = mkdtempSync(join(tmpdir(), 'hub-parse-'))
const store = new HubStore({ dbPath: join(dir, 'hub.sqlite'), companyId: 'c1' })
store.registerSeat({ seat: 'ceo', nodeId: 'ceo', token: 'tok-ceo' })
const srv = await startHubServer({ store, adminToken: 'adm', port: 0 })
const h = { authorization: 'Bearer tok-ceo', 'content-type': 'application/json' }
const badDoc = await fetch(srv.url + '/docs/%E0%A4%A', { headers: { authorization: 'Bearer tok-ceo' } })
const badMsg = await fetch(srv.url + '/messages/%', { headers: { authorization: 'Bearer tok-ceo' } })
const docPath = encodeURIComponent('.dsh-company/deliverables/x/final.md')
const m1 = await fetch(srv.url + '/docs/' + docPath, { method: 'PUT', headers: { ...h, 'if-match': '0abc' }, body: JSON.stringify({ text: 'v1' }) })
const m2 = await fetch(srv.url + '/docs/' + docPath, { method: 'PUT', headers: { ...h, 'if-match': '1.9' }, body: JSON.stringify({ text: 'v2' }) })
console.log({
  badDoc: { status: badDoc.status, body: await badDoc.text() },
  badMsg: { status: badMsg.status, body: await badMsg.text() },
  ifMatch0abc: m1.status, ifMatch1dot9: m2.status,
})
await srv.close(); store.close(); rmSync(dir, { recursive: true, force: true })
"
```
实跑输出：
```text
W2-3a/W2-4: {
  badDoc: {
    status: 500,
    body: '{"ok":false,"error":{"code":"internal","message":"hub internal error"}}'
  },
  badMsg: {
    status: 500,
    body: '{"ok":false,"error":{"code":"internal","message":"hub internal error"}}'
  },
  ifMatch0abc: 200,
  ifMatch1dot9: 200,
  trav1: 403,
  trav2: 403,
  conflict: {
    status: 409,
    body: '{"ok":false,"error":{"code":"conflict","message":"docs version mismatch","details":{"currentVersion":2}}}'
  }
}
```
（注：路径穿越 `trav1`/`trav2` 均已正确返回 403，过期版本返回 409。）

## 根因与证据
- `packages/company-pack/src/host/hub/hub-server.ts` 行 178、228、236 直接调用 `decodeURIComponent(...)`，未捕获 `URIError` 转 `HttpError(400, ...)`。
- `packages/company-pack/src/host/hub/hub-server.ts:240` 与 `nonNegativeInt`（`hub-server.ts:355-359`）使用 `Number.parseInt(raw, 10)`，把任何以数字开头的尾随脏字符串（`0abc`、`1.9`）静默截断为整数。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#1`（编解码 / 输入校验）。
- 同类排查：`GET /messages?since=...&wait=...` 与 `GET /messages/:id?wait=...` 同样复用 `nonNegativeInt`，受同一 `parseInt` 缺陷影响。

## 修复方案与范围
- 根因方向（找 bug 阶段暂不动代码）：抽取 `decodePathSegment(raw)` 捕获 `URIError` 抛 `HttpError(400, 'invalid path encoding')`；用 `/^\d+$/u.test(trimmed)` + `Number(trimmed)` 严格解析 `If-Match` / `since` / `wait`（非法 `If-Match` 抛 400）。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**否**。

## 已修判定
- `pnpm test tests/host/hub/hub-server.spec.ts` 绿灯（修复前畸形 percent 编码与 `If-Match: 0abc`/`1.9` 用例为红，修复后为绿）；
- `/docs/%E0%A4%A`、`/messages/%` 返回 HTTP 400 而非 500；
- `If-Match: 0abc`、`If-Match: 1.9`、`If-Match: -1` 均返回 HTTP 400，合法整数正常通过。

## 修复证据

- 改动面：`packages/company-pack/src/host/hub/hub-server.ts`、`tests/host/hub/hub-server.spec.ts`
- 红：新增畸形 percent 编码与 `If-Match`/query 脏值用例后运行 `pnpm test tests/host/hub/hub-server.spec.ts` → 3 failed / 6 passed（`/docs/%E0%A4%A` 返回 500）
- 绿：增加 `decodePathSegment` 与 `/^\d+$/u` 严格整数解析后运行 `pnpm test tests/host/hub/hub-server.spec.ts` → 9 passed（盲审修正 `207dc842` 后复跑 17 passed）
- 提交：commit 2da0252e
