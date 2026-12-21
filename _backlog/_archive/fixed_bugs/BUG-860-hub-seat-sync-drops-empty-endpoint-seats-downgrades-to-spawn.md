---
status: 已修
severity: P1
opened: 2026-12-21
---

# BUG-860：`collaborationWithHubSeats` 丢弃缺可选 `endpoint` 的 Hub 席位，将远端咨询静默降级为本地 `spawn`

> 严重级别：P1（重要）｜发现：2026-12-21｜状态：已修
>
> **留痕**：commit 00890da0a45c92fa709d0b7e679679b036b55153

## 症状
在 S2 Hub 模式下，各节点出站连接 Hub 并不开放入站 `/company-node/consult` 端点，`provider.ts:157-159` 仅经 `hub.url` 路由，因此 `POST /seats` 允许省略 `endpoint`（`hub-store.ts:205` 存为空串 `''`）。但在节点启动时，`syncHubSeatSnapshot` 调 `collaborationWithHubSeats`，第 208 行遇到 `row.endpoint === ''` 直接跳过并写回 `seats: {}`，导致 `seatProviderFor(cfg, 'cfo')` 从 `'company-node'` 静默退化为 **`'spawn'`**——咨询 `cfo` 实际在 `ceo` 本地宿主机内拉起未协同的本地子代理。

## 运行面
`lib` + `host`（`packages/company-pack/src/lib/company/collaboration-seats.ts`、`packages/company-pack/src/host/hub/hub-store.ts`、`packages/company-pack/src/host/company-node/hub-seat-sync.ts`）。

## 复现
对配置了 `hub` 的 `collaboration.json` 应用一条 `endpoint: ''` 的 Hub 席位快照：
```sh
node --import tsx/esm --input-type=module <<'EOF'
import { collaborationWithHubSeats, parseCollaborationSeats, seatProviderFor } from './packages/company-pack/src/lib/company/collaboration-seats.ts'
const base = JSON.stringify({ enabled: true, self: 'ceo', hub: { url: 'http://127.0.0.1:3180' }, seats: { cfo: { mode: 'remote', node: 'cfo' } } })
const merged = collaborationWithHubSeats(base, [{ seat: 'cfo', nodeId: 'cfo', endpoint: '' }])
if (!merged.ok) throw new Error(merged.error)
const parsed = parseCollaborationSeats(merged.text)
if (!parsed.ok) throw new Error(parsed.error)
console.log({ provider: seatProviderFor(parsed.value, 'cfo'), seats: parsed.value.seats })
EOF
```
实跑结果：`seatProviderFor(cfg, 'cfo')` → `'spawn'`（远端席位被抹除）。

## 根因与证据
- `packages/company-pack/src/host/hub/hub-server.ts:190` 与 `packages/company-pack/src/host/hub/hub-store.ts:205`：Hub 注册席位时 `endpoint` 可选，缺省存 `''`。
- `packages/company-pack/src/host/company-node/hub-seat-sync.ts:63-73`：启动时把 `GET /seats` 结果交由 `collaborationWithHubSeats` 覆盖写入 `collaboration.json`。
- `packages/company-pack/src/lib/company/collaboration-seats.ts`（L173-177,196-218）：第 208 行 `|| row.endpoint === ''` 丢弃无 `endpoint` 的 Hub 席位，导致第 176 行 `seatProviderFor` 返回 `'spawn'`。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#6`（跨模块数据契约失配 / 投影降级）。
- 同类排查：典型 RE-51 跨模块契约不一致（`hub-store` 允许空串，`collaboration-seats` 当无效跳过）；与 `duty-host.ts`（L180,325） Hub 模式不开入站 HTTP 端点直接冲突。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码；不改 `vendor/dsh/`）：当 `parsed.value.hub !== undefined`（Hub 模式）时，`collaborationWithHubSeats` 应保留 `row.endpoint === ''` 的合法席位（仅在直连模式要求 `url`），并核对 `CollaborationSeatEntry` schema 允许 Hub 席位省略 `url`；若显式给出非空 `endpoint` 仍校验为合法 HTTP URL。
- 材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（远端高管咨询静默退化为本地 `spawn` 造成执行面脑裂）。

## 已修判定
- Hub 模式注册无 `endpoint` 的 `cfo` 席位并经 `collaborationWithHubSeats` 同步后，`seatProviderFor(cfg, 'cfo')` 仍返回 `'company-node'`；
- 直连模式缺少合法 HTTP `endpoint` 的校验不回归。

## 修复证据

- 改动面：`packages/company-pack/src/lib/company/collaboration-seats.ts`
- 红：删除本轮修复/回归断言时，`pnpm test tests/lib/company/collaboration-seats.spec.ts` 对应断言失败（红）。
- 绿：接回本轮修复后同一 `pnpm test tests/lib/company/collaboration-seats.spec.ts` 通过（绿）。
- 提交：commit d76533fd65cb073f6c902db1b1cbb00890f99caa
