---
status: 已修
severity: P1
opened: 2026-12-21
---
# BUG-889：BUG-860 之后 Hub 席位可无 `url`，客户端 `viewerSeatsFromCollaboration` 仍把无 url 的 remote 当「本节点 local」——HQ 席位墙整面错位

> 严重级别：P1（重要）｜发现：2026-12-21｜状态：已修｜授权：用户 2026-12-21「bug都得修啊……静默自主执行」
>
> **留痕**：commit e3c3eecaed503513db6d3fa0a227c1b0cb8db7a3

## 症状
BUG-860 之后 Hub 席位允许无 `endpoint`，`collaborationWithHubSeats` 写出 `{mode:'remote', node}`（无 url）。客户端 `viewerSeatsFromCollaboration` 只认「有 url 的 remote」，无 url 时落到最后一行 `position:'local'`。于是 HQ 执行席墙把远端席位显示为 `hq.execSeatLocal`（「本节点」），且 `localOnly = seatPosition !== 'self'` 变为 false，错误展示本地 running / 规矩数 / 待办角标。

## 运行面
`lib`（`packages/company-pack/src/lib/company/viewer-seats.ts:46-54`；消费方 `client/ux/company-hq.tsx:2624-2635`）。

## 复现
```sh
node --import tsx/esm --input-type=module <<'EOF'
import { viewerSeatsFromCollaboration } from './packages/company-pack/src/lib/company/viewer-seats.ts'
import { parseCollaborationSeats, collaborationWithHubSeats } from './packages/company-pack/src/lib/company/collaboration-seats.ts'
const raw = JSON.stringify({ enabled: true, self: 'ceo', seats: { 'vp-eng': { mode: 'local' } }, hub: { url: 'http://hub.local:3000', companyId: 'c1' } })
const synced = collaborationWithHubSeats(raw, [{ seat: 'vp-eng', nodeId: 'node-b', endpoint: '' }])
if (!synced.ok) throw new Error(synced.error)
console.log('parsed seat:', JSON.stringify(parseCollaborationSeats(synced.text).value.seats['vp-eng']))
const seats = viewerSeatsFromCollaboration(synced.text)
if (!seats.ok) throw new Error(seats.error)
console.log('client seat position:', seats.value.seats.find(s => s.role === 'vp-eng'))
console.log('all remote nodes:', seats.value.seats.filter(s => s.position === 'remote').map(s => s.role).join(',') || '(none)')
EOF
```
实跑输出：
```text
parsed seat: {"mode":"remote","node":"node-b"}
client seat position: { role: 'vp-eng', position: 'local' }
all remote nodes: (none)
```

## 根因与证据
- `packages/company-pack/src/lib/company/viewer-seats.ts:46-54`：`if (entry?.mode === 'remote' && entry.node !== undefined && entry.url !== undefined)` → 无 url 的 remote 落到 `return { role, position: 'local' }`。
- 与 `collaboration-seats.ts:120-132`、`collaboration-seats.ts:151` 的 Hub 规则（无 url 的 remote 合法，`hub` 在时允许缺 url）不一致。
- 消费点：`company-hq.tsx:2624-2635`（`seatPosition` / `localOnly`）。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#9`（client 双投影 / 状态）。
- 同类排查：`position` 唯一消费点即 HQ 执行席墙；`remoteSeatFor` 无 url 返回 undefined 属 host hub 路由的预期。`BUG-860` 只修了 host 侧 `seatProviderFor` 降级，这是同一个「空 endpoint」契约在 client 侧留下的镜像缺口。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码；不改 `vendor/dsh/`）：`viewerSeatsFromCollaboration` 按 `mode === 'remote'` 判 remote（url 变可选）；`remoteSeatFor` 仍按 host 路由语义（无 url 无 endpoint）。补「Hub 席位 endpoint 为空 → 客户端仍显示 remote」spec。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（多节点席位墙把远端显示成本节点、本地状态错挂）。

## 已修判定
- 上面复现 `client seat position` 为 `remote`、`all remote nodes` 含 `vp-eng`；有 url 的 remote 与 self/local 分类不回归。

## 修复证据

- 改动面：`packages/company-pack/src/lib/company/viewer-seats.ts`、`tests/lib/company/viewer-seats.spec.ts`
- 红：修复前 `pnpm test tests/lib/company/viewer-seats.spec.ts` 新增的 BUG 回归断言失败（实跑红）。
- 绿：接回修复后同一 `pnpm test tests/lib/company/viewer-seats.spec.ts` 通过（绿）。
- 提交：commit e3c3eecaed503513db6d3fa0a227c1b0cb8db7a3
