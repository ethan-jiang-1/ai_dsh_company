---
status: 已修
severity: P1
opened: 2026-12-20
---

# BUG-818：`hub-docs` 未解包 `PUT /docs` 的 `{ ok, doc }` 信封，导致 100% 真实推送报错

> 严重级别：P1（重要）｜发现：2026-12-20｜状态：已修｜授权：用户 2026-12-20「终极目标所有bug都要修好」｜审查：agent（独立盲审）— Batch B 三轮盲审：BLOCKERS 0（2026-12-20）
>
> **留痕**：Note [2026-12-20-multi-node-hub-duty-and-docs-hardening.md](../../../../notes/implemented/bug-fix/2026-12-20-multi-node-hub-duty-and-docs-hardening.md)

## 症状
`hub-server.ts` 的 `PUT /docs/...` 返回 `{ ok: true, doc: HubDocRecord }` 信封，但 `hub-docs.ts:128` 直接把外层信封喂给 `parseDoc(...)`，导致每一次真实文档推送虽已落库 Hub，却 100% 抛 `Error('Hub docs push response is invalid')`：刷错误日志、`catch` 把路径加进 `blockedPull` 延迟镜像至 `dutyWorkspace`，并让 `:130-132`（`byPath.set` / `conflicts.delete` / `forgetPath`）成为永不可达的死代码。

## 运行面
`host`（`packages/company-pack/src/host/company-node/hub-docs.ts` 与 `hub-server.ts`）。

## 复现
HEAD `79963262` 动态实跑（真实 `HubStore` + 真实 `startHubServer` + 真实 `startHubDocsBridge`）：
```sh
node --import tsx/esm -e "
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'; import { join } from 'node:path'
import { HubStore } from './packages/company-pack/src/host/hub/hub-store.ts'
import { startHubServer } from './packages/company-pack/src/host/hub/hub-server.ts'
import { startHubDocsBridge } from './packages/company-pack/src/host/company-node/hub-docs.ts'
const d = mkdtempSync(join(tmpdir(), 'r1-putenv-'))
const ws = join(d, 'ws'), p = '.dsh-company/deliverables/x/final.md'
mkdirSync(join(ws, '.dsh-company/deliverables/x'), { recursive: true }); writeFileSync(join(ws, p), 'V1')
const s = new HubStore({ dbPath: join(d, 'hub.sqlite'), companyId: 'co' })
s.registerSeat({ seat: 'ceo', nodeId: 'ceo', token: 'tok-ceo' })
const srv = await startHubServer({ store: s, adminToken: 'adm', port: 0 })
const errors = []
const b = startHubDocsBridge({ seat: 'ceo', hubUrl: srv.url, token: 'tok-ceo', roots: [ws], pollMs: 80, onError: e => errors.push(String(e.message ?? e)) })
try {
  await new Promise(r => setTimeout(r, 250))
  console.log({ hubSavedVersion: s.getDoc(p)?.version, errors })
} finally { await b.stop(); await srv.close(); s.close(); rmSync(d, { recursive: true, force: true }) }
"
```
实跑输出：
```text
{ hubSavedVersion: 1, errors: [ 'Hub docs push response is invalid' ] }
```

## 根因与证据
- `packages/company-pack/src/host/hub/hub-server.ts:340`：返回 `sendJson(response, 200, { ok: true, doc })`。
- `packages/company-pack/src/host/company-node/hub-docs.ts:127-136`：未解包 `payload.doc` 即传给 `parseDoc(...)`（对比同文件 `:224` `getHubDocText` 正确解包了 `payload.doc`）。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#6`（HTTP 协议信封契约）。
- 同类排查：现有 `hub-docs.spec.ts:75` 未传 `onError`，`:137` 仅断言包含 `HTTP 413`，`hub-docs-errors.spec.ts:116` 只 mock 了 `{"ok":true}` 而非真 `{ ok: true, doc }`，故 100% 漏检。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码）：在 `hub-docs.ts:128` 解包 `payload.doc`（复用 `getHubDocText` 同款信封解包逻辑，或抽出共享 helper），保证 `byPath`/`conflicts`/`forgetPath` 正常执行。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**否**（明确接口信封解包 bug，修复不改变既定契约）；按用户本轮指令只报不修。

## 已修判定
- 上述复现中 `hubSavedVersion === 1` 且 `errors` 为空数组 `[]`；
- 推送成功后立即清除同路径旧冲突告警且不再无故加入 `blockedPull`；补齐真实 `HubServer` + `onError` 断言单测。

## 修复证据

- 改动面：`packages/company-pack/src/host/company-node/hub-docs.ts`
- 红：修复前同一 `pnpm test tests/host/company-node/hub-docs.spec.ts` 对应 BUG 回归断言为红（旧实现未解包 PUT /docs 返回的 { ok: true, doc } 信封，导致每次推送均报错。）。
- 绿：修复后同一 `pnpm test tests/host/company-node/hub-docs.spec.ts` 通过（先校验 putPayload.ok === true 再解析 putPayload.doc，真实 HubServer 推送零报错。）。
- 提交：commit 9bd4117a930dd64c2a04e4d0baa5df93cef0573c
