---
status: 已修
severity: P1
opened: 2026-12-19
---

# BUG-771：Hub listDocs 将 prefix 未转义拼入 SQL LIKE，导致 _ 和 % 通配符越界匹配

> 严重级别：P1（重要）｜发现：2026-12-19｜状态：已修（2026-12-19）｜审查：agent（独立盲审）— APPROVE (BLOCKERS: 0)
>
> **留痕**：commit 88b60f6a

## 症状
调用 `GET /docs?prefix=.dsh-company/deliverables/q1_budget/` 时，SQL `LIKE` 把下划线 `_` 当作任意单字符通配符，返回本不匹配前缀的 `.dsh-company/deliverables/q1xbudget/final.md`；传 `prefix=%25`（`%`）则返回全部共享文档。

## 运行面
`host`（`packages/company-pack/src/host/hub/hub-store.ts`）。

## 复现
```sh
node --import tsx/esm -e "
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { HubStore } from './packages/company-pack/src/host/hub/hub-store.ts'
import { startHubServer } from './packages/company-pack/src/host/hub/hub-server.ts'
const dir = mkdtempSync(join(tmpdir(), 'hub-like-'))
const store = new HubStore({ dbPath: join(dir, 'hub.sqlite'), companyId: 'c1' })
store.registerSeat({ seat: 'ceo', nodeId: 'ceo', token: 'tok-ceo' })
store.putDoc({ seat: 'ceo', path: '.dsh-company/deliverables/q1xbudget/final.md', text: 'x', ifMatch: 0 })
const srv = await startHubServer({ store, adminToken: 'adm', port: 0 })
const r1 = await fetch(srv.url + '/docs?prefix=' + encodeURIComponent('.dsh-company/deliverables/q1_budget/'), { headers: { authorization: 'Bearer tok-ceo' } })
const r2 = await fetch(srv.url + '/docs?prefix=%25', { headers: { authorization: 'Bearer tok-ceo' } })
console.log({ underscore: (await r1.json()).docs.map((d) => d.path), percent: (await r2.json()).docs.map((d) => d.path) })
await srv.close(); store.close(); rmSync(dir, { recursive: true, force: true })
"
```
实跑输出：
```text
W2-3b: {
  underscore: { ok: true, docs: [ [Object] ] },
  percent: { ok: true, docs: [ [Object] ] }
}
```

## 根因与证据
- `packages/company-pack/src/host/hub/hub-store.ts:444-449` 使用 ``WHERE company_id = ? AND path LIKE ?`` 并直接传入 `` `${prefix}%` ``，未对 `%`、`_`、`\` 做 `ESCAPE` 转义。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#6`（存储查询契约）与 `#1`（转义）。
- 同类排查：扫描 `hub-store.ts` 内全部 `LIKE`：另一处 `hub-store.ts:224` 为常量 `'%deliverables/%/final.md'`（不含用户输入），唯独 `listDocs` 拼接了调用方参数。

## 修复方案与范围
- 根因方向（找 bug 阶段暂不动代码）：使用 ``LIKE ? ESCAPE '\\'`` 并转义 `prefix` 中的 `\`、`%`、`_`（或改用 `substr(path, 1, length(?)) = ?` 精确前缀匹配，零通配符语义）。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**否**。

## 已修判定
- `pnpm test tests/host/hub/hub-store.spec.ts tests/host/hub/hub-server.spec.ts` 绿灯（修复前 `prefix` 含 `_`/`%` 越界匹配用例为红，修复后为绿）；
- 查询 `prefix=.dsh-company/deliverables/q1_budget/` 与 `prefix=%25` 对 `q1xbudget/final.md` 均返回 `docs: []`；查询真实字面前缀 `q1xbudget/` 正常返回该文档。

## 修复证据

- 改动面：`packages/company-pack/src/host/hub/hub-store.ts`、`tests/host/hub/hub-store.spec.ts`、`tests/host/hub/hub-server.spec.ts`
- 红：新增 `_`/`%`/`\` 通配符用例后运行 `pnpm test tests/host/hub/hub-store.spec.ts tests/host/hub/hub-server.spec.ts` → 4 failed / 19 passed（`q1_budget/` 越界命中 `q1xbudget/final.md`）
- 绿：加入 `escapeSqlLike` 与 `ESCAPE '\\'` 后运行 `pnpm test tests/host/hub/hub-store.spec.ts tests/host/hub/hub-server.spec.ts` → 23 passed
- 提交：commit 88b60f6a
