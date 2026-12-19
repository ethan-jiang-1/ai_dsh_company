---
status: 已修
severity: P1
opened: 2026-12-19
---

# BUG-767：Hub readJson 逐块 String(chunk) 损坏跨 TCP 分片中文并绕过 2MB 字节上限

> 严重级别：P1（重要）｜发现：2026-12-19｜状态：已修（2026-12-19）｜审查：agent（独立盲审）— APPROVE (BLOCKERS: 0)
>
> **留痕**：commit 2da0252e

## 症状
`hub-server.ts` 的 `readJson` 把 HTTP 请求体的每个 TCP `Buffer` chunk 单独执行 `String(chunk)` 拼接，并用 `raw.length`（UTF-16 码元数）判定 `2_000_000` 上限。由此产生两个真实故障：① 跨 TCP 包边界截断的 3 字节中文 UTF-8 字符被静默损坏成 `U+FFFD` 乱码并落入 SQLite（如 `"预算结论"` 变为 `"算结论"`）；② 含 `1_500_000` 个中文字符的 JSON（真实网络字节 **4.5 MB**，但 JS `length` 为 `1_500_011 < 2_000_000`）绕过 413 限制并返回 `HTTP 200` 落盘。

## 运行面
`host`（`packages/company-pack/src/host/hub/hub-server.ts`）。

## 复现
```sh
node --import tsx/esm -e "
import { mkdtempSync, rmSync } from 'node:fs'
import { createConnection } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { HubStore } from './packages/company-pack/src/host/hub/hub-store.ts'
import { startHubServer } from './packages/company-pack/src/host/hub/hub-server.ts'
const dir = mkdtempSync(join(tmpdir(), 'hub-utf8-'))
const store = new HubStore({ dbPath: join(dir, 'hub.sqlite'), companyId: 'c1' })
store.registerSeat({ seat: 'ceo', nodeId: 'ceo', token: 'tok-ceo' })
const srv = await startHubServer({ store, adminToken: 'adm', port: 0 })
const body = Buffer.from('{\"text\":\"预算结论\"}', 'utf8')
const i = body.indexOf(Buffer.from('预', 'utf8'))
const docPath = encodeURIComponent('.dsh-company/deliverables/x/final.md')
const head = 'PUT /docs/' + docPath + ' HTTP/1.1\r\nHost: 127.0.0.1\r\nAuthorization: Bearer tok-ceo\r\nContent-Type: application/json\r\nIf-Match: 0\r\nContent-Length: ' + body.length + '\r\nConnection: close\r\n\r\n'
await new Promise((resolve, reject) => {
  const s = createConnection({ host: '127.0.0.1', port: srv.port })
  s.on('end', resolve); s.on('error', reject); s.resume()
  s.on('connect', () => { s.write(head); s.write(body.subarray(0, i + 1)); setTimeout(() => { s.write(body.subarray(i + 1)); s.end() }, 25) })
})
const stored = store.getDoc('.dsh-company/deliverables/x/final.md')?.text
const big = JSON.stringify({ text: '中'.repeat(1_500_000) })
const rBig = await fetch(srv.url + '/docs/' + docPath, {
  method: 'PUT', headers: { authorization: 'Bearer tok-ceo', 'content-type': 'application/json', 'if-match': '1' }, body: big,
})
console.log({ stored, hasReplacementChar: stored?.includes('\uFFFD'), bigUtf8Bytes: Buffer.byteLength(big, 'utf8'), bigStatus: rBig.status })
await srv.close(); store.close(); rmSync(dir, { recursive: true, force: true })
"
```
实跑输出：
```text
W2-1a: {
  statusLine: 'HTTP/1.1 200 OK',
  stored: '算结论',
  hasReplacementChar: true
}
W2-1b: { jsLength: 1500011, utf8Bytes: 4500011, status: 200 }
```

## 根因与证据
- `packages/company-pack/src/host/hub/hub-server.ts:316-321` 在 `for await (const chunk of request)` 内直接 `raw += String(chunk)` 并检查 `raw.length > 2_000_000`；多字节 UTF-8 被按任意 TCP 包边界解码，且体积校验按 UTF-16 长度而非字节数。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#1`（编解码）与 `#6`（数据持久化损坏）。
- 同类排查：Hub 全部写端点（`POST /seats`、`POST /messages`、`POST /notices`、`POST /messages/:id/result`、`PUT /docs/:path`）共用同一个 `readJson`，中文消息、结果回执与共享文档全量受影响。

## 修复方案与范围
- 根因方向（找 bug 阶段暂不动代码）：收集 `Buffer[]` 并累计 `totalBytes`，超 `2_000_000` 字节立即抛 413 并销毁流；结束后再统一 `Buffer.concat(chunks).toString('utf8')` 解析 JSON（更严格的方案可用 `new TextDecoder('utf-8', { fatal: true })`）。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**否**（协议解析 bug；修后可补回归单测）。

## 已修判定
- `pnpm test tests/host/hub/hub-server.spec.ts` 绿灯（修复前拆包中文 UTF-8 与 4.5MB UTF-8 用例为红，修复后为绿）；
- 任意字节位置拆分的中文 UTF-8 请求体原样落盘（零 `\uFFFD`）；
- `4.5 MB` UTF-8（`< 2M` 字符）请求体返回 `HTTP 413`，不再 `200` 落盘。

## 修复证据

- 改动面：`packages/company-pack/src/host/hub/hub-server.ts`、`tests/host/hub/hub-server.spec.ts`
- 红：新增跨分片中文 UTF-8 与 4.5MB 字节超限测试后运行 `pnpm test tests/host/hub/hub-server.spec.ts` → 3 failed / 6 passed（存储乱码 `\ufffd\ufffd\ufffd算结论`）
- 绿：改为 `Buffer[]` 累积字节与 2MB/16MB 有界排空后运行 `pnpm test tests/host/hub/hub-server.spec.ts` → 9 passed（盲审修正 `207dc842` 补 >16MB 413 红→绿：修前 60s 超时，修后 17/17 复跑通过）
- 提交：commit 2da0252e
