---
status: 已修
severity: P1
opened: 2026-12-19
---

# BUG-768：Hub PUT /docs 拒绝空文本 "" 导致空文件与 deleted: true 删除均返回 HTTP 400

> 严重级别：P1（重要）｜发现：2026-12-19｜状态：已修（2026-12-19）｜审查：agent（独立盲审）— APPROVE (BLOCKERS: 0)
>
> **留痕**：commit 2da0252e

## 症状
`PUT /docs/:path` 使用 `requireString(body, 'text')` 校验正文，把空字符串 `""` 当作非法输入拒绝（HTTP 400）。结果不仅合法的 0 字节共享文件无法同步，而且按 `HubStore.putDoc` 契约传 `{ text: "", deleted: true }` 删除共享文档时也被 HTTP 层直接拦成 400。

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
const dir = mkdtempSync(join(tmpdir(), 'hub-empty-doc-'))
const store = new HubStore({ dbPath: join(dir, 'hub.sqlite'), companyId: 'c1' })
store.registerSeat({ seat: 'ceo', nodeId: 'ceo', token: 'tok-ceo' })
const srv = await startHubServer({ store, adminToken: 'adm', port: 0 })
const docPath = encodeURIComponent('.dsh-company/deliverables/x/final.md')
const h = { authorization: 'Bearer tok-ceo', 'content-type': 'application/json' }
const r1 = await fetch(srv.url + '/docs/' + docPath, { method: 'PUT', headers: { ...h, 'if-match': '0' }, body: JSON.stringify({ text: '' }) })
const b1 = await r1.text()
await fetch(srv.url + '/docs/' + docPath, { method: 'PUT', headers: { ...h, 'if-match': '0' }, body: JSON.stringify({ text: 'v1' }) })
const r2 = await fetch(srv.url + '/docs/' + docPath, { method: 'PUT', headers: { ...h, 'if-match': '1' }, body: JSON.stringify({ text: '', deleted: true }) })
console.log({ emptyCreate: { status: r1.status, body: b1 }, delEmpty: { status: r2.status, body: await r2.text() } })
await srv.close(); store.close(); rmSync(dir, { recursive: true, force: true })
"
```
实跑输出：
```text
W2-2: {
  emptyCreate: {
    status: 400,
    body: '{"ok":false,"error":{"code":"http","message":"text must be a non-empty string"}}'
  },
  delEmpty: {
    status: 400,
    body: '{"ok":false,"error":{"code":"http","message":"text must be a non-empty string"}}'
  }
}
```

## 根因与证据
- `packages/company-pack/src/host/hub/hub-server.ts:248` 调用 `requireString(body, 'text')`；而 `requireString`（`hub-server.ts:335-339`）把 `value === ''` 一律判为 400。
- `packages/company-pack/src/host/hub/hub-store.ts:419` 在 `deleted === true` 时本来就强制把存储体置空（`const body = input.deleted === true ? '' : input.text`），HTTP 层与存储层契约冲突。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#1`（输入校验）与 `#6`（同步 / 删除契约）。
- 同类排查：W3 需进一步实测 0 字节共享文件是否会进一步卡死 `packages/company-pack/src/host/company-node/hub-docs.ts` 的 `syncOnce` 同步循环（届时另立或归并验证）。

## 修复方案与范围
- 根因方向（找 bug 阶段暂不动代码）：在 `PUT /docs/:path` 允许 `typeof body.text === 'string'`（含 `""`）；若 `deleted === true`，`text` 可选并默认 `""`。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**否**。

## 已修判定
- `pnpm test tests/host/hub/hub-server.spec.ts` 绿灯（修复前空文本 `{ text: "" }` 与 `{ text: "", deleted: true }` 用例为红，修复后为绿）；
- `PUT /docs/:path` 传 `{ text: "" }`（`If-Match: 0`）返回 HTTP 200 并持久化空文本；
- 传 `{ text: "", deleted: true }` 或 `{ deleted: true }`（匹配当前 version）返回 HTTP 200 并把记录标为 `deleted: true`。

## 修复证据

- 改动面：`packages/company-pack/src/host/hub/hub-server.ts`、`tests/host/hub/hub-server.spec.ts`
- 红：新增空串文档与 `deleted: true` 删除用例后运行 `pnpm test tests/host/hub/hub-server.spec.ts` → 3 failed / 6 passed（`{ text: "" }` 返回 400）
- 绿：允许空串并在 `deleted: true` 时省 `text` 默认 `""` 后运行 `pnpm test tests/host/hub/hub-server.spec.ts` → 9 passed（盲审修正 `207dc842` 后复跑 17 passed）
- 提交：commit 2da0252e
