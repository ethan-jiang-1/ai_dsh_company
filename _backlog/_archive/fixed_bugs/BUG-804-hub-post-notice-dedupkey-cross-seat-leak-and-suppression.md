---
status: 已修
severity: P0
opened: 2026-12-20
---

# BUG-804：Hub `postNotice` 的 `dedupKey` 未绑定 `(from, to)`，导致跨席位私信泄密、压制与空串全局碰撞

> 严重级别：P0（阻断）｜发现：2026-12-20｜状态：已修｜授权：用户 2026-12-20「终极目标所有bug都要修好」｜审查：agent（独立盲审）— Batch B 三轮盲审：BLOCKERS 0（2026-12-20）
>
> **留痕**：Note [2026-12-20-multi-node-hub-duty-and-docs-hardening.md](../../../../notes/implemented/bug-fix/2026-12-20-multi-node-hub-duty-and-docs-hardening.md)

## 症状
`POST /notices` 与 `HubStore.postNotice` 的 `dedupKey` 仅按 `companyId` 作用域查重，且命中已有记录后不做发送/接收席位比对就直接以 HTTP 200 返回原消息完整视图；同时 `optionalString` 放行空串 `""`：
1. **跨席位窃密**：`cmo` 用与 `cfo -> ceo` 相同的 `dedupKey`（例如可预测的 `signoff-receipt:<id>`）发通知，直接 HTTP 200 读到 `cfo` 发给 `ceo` 的私信正文与元数据，绕过 `getMessage` 的 403；
2. **抢注压制**：`cmo` 提前占用某个 `dedupKey` 发诱饵通知，后续 `cfo` 的合法通知被静默丢弃；
3. **空串全局碰撞**：任意席位发 `dedupKey: ""` 会绕过 `?? sha256(...)`，全部碰撞到 `notice:<companyId>:`，后续消息全部被静默吞掉并返回第一条发送者的正文。

## 运行面
`host`（`packages/company-pack/src/host/hub/hub-store.ts` 与 `hub-server.ts`）。

## 复现
HEAD `79963262` 动态实跑（真实 `HubStore`）：
```sh
node --import tsx/esm -e "
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'; import { join } from 'node:path'
import { HubStore } from './packages/company-pack/src/host/hub/hub-store.ts'
const d = mkdtempSync(join(tmpdir(), 'r1-dedup-'))
try {
  const s = new HubStore({ dbPath: join(d, 'hub.sqlite'), companyId: 'co' })
  s.registerSeat({ seat: 'ceo', nodeId: 'ceo', token: 'tok-ceo' })
  s.registerSeat({ seat: 'cfo', nodeId: 'cfo', token: 'tok-cfo' })
  s.registerSeat({ seat: 'cmo', nodeId: 'cmo', token: 'tok-cmo' })
  s.registerSeat({ seat: 'vp-eng', nodeId: 'vp-eng', token: 'tok-eng' })
  const a = s.postNotice({ from: 'cfo', to: 'ceo', threadKey: 't1', body: 'TOP-SECRET-FINANCE', dedupKey: 'signoff-receipt:r1' })
  const b = s.postNotice({ from: 'cmo', to: 'ceo', threadKey: 'probe', body: 'x', dedupKey: 'signoff-receipt:r1' })
  console.log({ leakedFrom: b.fromSeat, leakedBody: b.body, sameId: a.id === b.id })
  const e1 = s.postNotice({ from: 'cfo', to: 'ceo', threadKey: 't2', body: 'EMPTY-1', dedupKey: '' })
  const e2 = s.postNotice({ from: 'cmo', to: 'vp-eng', threadKey: 't3', body: 'EMPTY-2', dedupKey: '' })
  console.log({ e1Id: e1.id, e2Id: e2.id, e2Body: e2.body, e2From: e2.fromSeat })
  s.close()
} finally { rmSync(d, { recursive: true, force: true }) }
"
```
实跑输出：
```text
{ leakedFrom: 'cfo', leakedBody: 'TOP-SECRET-FINANCE', sameId: true }
{ e1Id: 'notice_aa2e0e6b9e65034b9d33f9f0', e2Id: 'notice_aa2e0e6b9e65034b9d33f9f0', e2Body: 'EMPTY-1', e2From: 'cfo' }
```

## 根因与证据
- `packages/company-pack/src/host/hub/hub-store.ts:408-425`：`baseKey = input.dedupKey ?? sha256(...)`，`dedupKey = \`notice:${this.companyId}:${baseKey}\``，查询与返回均未校验 `existing.from_seat === input.from && existing.to_seat === input.to`；且 `"" ?? sha256(...)` 不会回退。
- `packages/company-pack/src/host/hub/hub-server.ts:224-239`：`optionalString(body, 'dedupKey')` 放行空串 `""`。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#6`（Hub 持久化与鉴权契约）与 `#8`（多席位并发与隔离）。
- 同类排查：现有 `hub-store.spec.ts` / `hub-server.spec.ts` 只测了同一发送者用非空 `dedupKey` 幂等重试；应同时检查 `claimOrSubscribe` 等其他使用 `dedupKey` 的 Hub 写接口是否也缺少 `(from, to)` 作用域。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码）：`dedupKey` 内部键强制纳入 `(companyId, from, to, baseKey)`（或命中后校验 `from/to/threadKey` 一致，不一致则 409 拒收不泄露原消息）；`postNotice` 与 HTTP 入口拒绝空白 `dedupKey`（`trim() === ''` → 400 或视为未传）。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（跨席位机密泄露与通知静默压制）。

## 已修判定
- 第三席位用相同 `dedupKey` 调用 `POST /notices` 既不能读到其他席位正文，也不能压制原发送者投递；
- `dedupKey: ""` 不再引发跨席位/跨线程碰撞；补齐 `hub-store` 与 `hub-server` 负例单测。

## 修复证据

- 改动面：`packages/company-pack/src/host/hub/hub-store.ts`
- 改动面：`packages/company-pack/src/host/hub/hub-server.ts`
- 红：修复前同一 `pnpm test tests/host/hub/hub-store.spec.ts tests/host/hub/hub-server.spec.ts` 对应 BUG 回归断言为红（旧实现未拒绝空白 dedupKey 且未按 (companyId, from, to) 隔离作用域，导致跨席位碰撞/压制与信息泄露。）。
- 绿：修复后同一 `pnpm test tests/host/hub/hub-store.spec.ts tests/host/hub/hub-server.spec.ts` 通过（空白 dedupKey 返回 400/抛错，内部键按 companyId/from/to 隔离。）。
- 提交：commit 9bd4117a930dd64c2a04e4d0baa5df93cef0573c
