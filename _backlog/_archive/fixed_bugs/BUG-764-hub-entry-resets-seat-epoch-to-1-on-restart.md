---
status: 已修
severity: P1
opened: 2026-12-19
---

# BUG-764：hub-entry 启动硬编码 seatEpoch: 1 导致重启后回退轮换纪元并复活旧 token

> 严重级别：P1（重要）｜发现：2026-12-19｜状态：已修｜授权：用户 2026-12-19（全批 13 张缺陷修复授权）｜审查：agent（独立盲审）— APPROVE (BLOCKERS: 0；`bccdff4d` 精确化 Note 口径)
>
> **留痕**：Note [2026-12-18-company-hub.md](../../../notes/implemented/architecture/2026-12-18-company-hub.md)

## 症状
`tools/deploy/hub-entry.ts` 在每次 Hub 启动注册席位时都硬编码传入 `seatEpoch: 1`。如果运行期通过管理员 `POST /seats` 轮换了某席位 token/换机（`seatEpoch` 升至 `2`），一旦 Hub 容器重启，`hub-entry.ts` 会把 `seatEpoch` 强行覆写回 `1`、重新激活 env 里的旧 token 并让轮换后的新 token 失效（`undefined`），破坏换机接管与旧设备吊销语义。

## 运行面
`tooling` + `host`（`tools/deploy/hub-entry.ts`、`packages/company-pack/src/host/hub/hub-store.ts`）。

## 复现
```sh
npx tsx -e "
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { HubStore } from './packages/company-pack/src/host/hub/hub-store.ts'
const dir = mkdtempSync(join(tmpdir(), 'hub-epoch-'))
try {
  const dbPath = join(dir, 'hub.sqlite')
  const s1 = new HubStore({ dbPath, companyId: 'c1' })
  console.log('BOOT1:', s1.registerSeat({ seat: 'ceo', nodeId: 'ceo', token: 't1', endpoint: 'http://ceo:3000', seatEpoch: 1 }).seatEpoch)
  console.log('ROTATE:', s1.registerSeat({ seat: 'ceo', nodeId: 'ceo-new', token: 't2', endpoint: 'http://ceo:3000' }).seatEpoch)
  s1.close()
  const s2 = new HubStore({ dbPath, companyId: 'c1' })
  console.log('BOOT2_HUB_ENTRY:', s2.registerSeat({ seat: 'ceo', nodeId: 'ceo', token: 't1', endpoint: 'http://ceo:3000', seatEpoch: 1 }).seatEpoch)
  console.log('OLD_TOK_REVIVED:', s2.authenticate('t1')?.seat, 'NEW_TOK:', s2.authenticate('t2')?.seat)
  s2.close()
} finally { rmSync(dir, { recursive: true, force: true }) }
"
```
实跑输出：
```text
BOOT1: 1
ROTATE: 2
BOOT2_HUB_ENTRY: 1
OLD_TOK_REVIVED: ceo NEW_TOK: undefined
```

## 根因与证据
- `tools/deploy/hub-entry.ts:38-44` 无条件调用 `store.registerSeat({ seat: role, nodeId: role, token, endpoint: ..., seatEpoch: 1 })`，不检查 SQLite 中该席位是否已存在及当前 `seatEpoch`。
- `packages/company-pack/src/host/hub/hub-store.ts:162-176` 的 `registerSeat` 允许调用方传入比数据库现有 `seat_epoch` 更小的 `seatEpoch` 并直接 `ON CONFLICT DO UPDATE` 覆盖 `token_hash` 与 `seat_epoch`。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#6`（持久化 / 状态契约）与 `#2`（生命周期）。
- 同类排查：`tools/dev/team.ts` 同样会在重启时注册席位，修复时应一并核查是否只对新席位初始化 `seatEpoch: 1`，并在 `HubStore.registerSeat` 拒绝 `seatEpoch < existing.seat_epoch` 的回退写入。

## 修复方案与范围
- 根因方向（找 bug 阶段暂不动代码）：① `hub-entry.ts` 仅当 `store.listSeats()` 中缺少该席位时按 env 初始化（已存在席位不得被旧 env 静默覆盖，除非显式传轮换开关）；② `HubStore.registerSeat` 校验 `seatEpoch >= existing.seat_epoch`，禁止纪元倒退。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（涉及 S4 换机/吊销与 Hub 安全语义）；修复前须请示用户并确认同步更新 Note。

## 已修判定
- `pnpm test tests/host/hub/hub-store.spec.ts tests/tools/deploy-assets.spec.ts` 绿灯（修复前新增纪元回退拒绝与 `hub-entry` 重启保留已轮换席位用例为红，修复后为绿）；
- 席位经过轮换升至 `seatEpoch: 2` 且新 token 生效后，重启 `hub-entry.ts`，`seatEpoch` 保持 `2`、旧 token 仍失效、新 token 仍有效；直接向 `HubStore.registerSeat` 传入更小 `seatEpoch` 返回 `invalid` 错误。

## 修复证据

- 改动面：`packages/company-pack/src/host/hub/hub-store.ts`、`tools/deploy/hub-entry.ts`、`tools/lib/dev/team.ts`、`tests/host/hub/hub-store.spec.ts`、`tests/tools/deploy-assets.spec.ts`
- 红：新增纪元倒退拒绝与 `missingHubBootstrapRoles` 守卫后运行 `pnpm test tests/host/hub/hub-store.spec.ts tests/tools/deploy-assets.spec.ts` → 4 failed（未抛 `HubError(invalid)`、`missingHubBootstrapRoles is not a function`）
- 绿：禁止 `seatEpoch < existingEpoch` 且 `hub-entry` 仅初始化缺失席位后运行 `pnpm test tests/host/hub/hub-store.spec.ts tests/tools/deploy-assets.spec.ts` → 19 passed
- 提交：commit d4733762
