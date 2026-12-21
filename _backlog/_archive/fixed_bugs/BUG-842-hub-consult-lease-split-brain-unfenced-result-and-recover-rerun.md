---
status: 已修
severity: P0
opened: 2026-12-21
---

# BUG-842：Hub consult 10m 租约与 30m 轮次脑裂、`postResult` 无 `claimToken` 围栏且 `recoverClaimed` 反向重跑

> 严重级别：P0（阻断）｜发现：2026-12-21｜状态：已修
>
> **留痕**：commit 00890da0a45c92fa709d0b7e679679b036b55153

## 症状
Hub consult 认领与恢复链路存在三重协议错误：
1. **租约与轮次时长倒挂且无续约**：`HubStore` 的 `LEASE_MS` 固定为 10 分钟，而 `DutyShell` 允许单轮运行 30 分钟，`hub-duty.ts` 运行中无心跳续约、`claimMessage` 也不顺延 `lease_until`；任何 10–30 分钟的合法轮次都会被过期回收并被备节点双执行；
2. **`postResult` 无 `claimToken` 围栏**：被驱逐的旧 worker A 在 worker B 持有新租约后仍可直接 `postResult` 覆写结果为 `done`；
3. **`recoverClaimed` 反向重跑（`BUG-820` 回归）**：提交 `9bd4117a` 在 `recoverClaimed` 顶部先调用 `expireStaleLeases()`，导致崩溃超过 10 分钟的 `claimed` consult 先被改回 `pending`，`recoverClaimed` 返回 `0`，重启后的 worker 立即将其当新任务**重跑**，违背 `hub-duty.ts:3-4`“崩溃中途中止不重跑”契约。

## 运行面
`host`（`packages/company-pack/src/host/hub/hub-store.ts`、`packages/company-pack/src/host/company-node/duty-host.ts`、`packages/company-pack/src/host/company-node/hub-duty.ts`）。

## 复现
使用带可控时钟的 `HubStore` 动态验证：
```sh
node --import tsx/esm --input-type=module <<'EOF'
// 1. t=0 claimMessage(c1, 'cfo', 'worker-A')
// 2. 时钟推进 11 * 60 * 1000 后调 recoverClaimed('cfo')
// 3. worker-B 认领 c1 后，worker-A 不带 claimToken 调 postResult(c1, 'cfo', { ok: true, text: 'from-evicted-worker-A-without-claimToken' })
EOF
```
实跑结果：推进 11 分钟后 `recoverClaimed('cfo')` → `{ recovered: 0, stateAfterRecover: 'pending' }`；无 `claimToken` 围栏的 `postResult` 覆盖 `worker-B` → `{ state: 'done', text: 'from-evicted-worker-A-without-claimToken' }`。

## 根因与证据
- `packages/company-pack/src/host/hub/hub-store.ts:139`：`const LEASE_MS = 10 * 60 * 1000`。
- `packages/company-pack/src/host/company-node/duty-host.ts:128`：`timeoutMs: 30 * 60 * 1000`。
- `packages/company-pack/src/host/hub/hub-store.ts:340-350`：同一 `claimToken` 重入 `claimMessage` 不延长 `lease_until`。
- `packages/company-pack/src/host/hub/hub-store.ts:357-370`：`postResult` 不接收/校验 `claimToken`，且允许 `state === 'pending'` 直接完结。
- `packages/company-pack/src/host/hub/hub-store.ts:456-466`：`recoverClaimed` 先调 `this.expireStaleLeases()` 再查 `state = 'claimed'`（`9bd4117a` 引入）。
- `packages/company-pack/src/host/company-node/hub-duty.ts:321-342`：执行 `options.consult` 期间没有任何租约心跳续期。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#6`（分布式租约 / 幂等 / 状态机契约）与 `#8`（并发写 / 故障恢复）。
- 同类排查：`BUG-820`（`9bd4117a`）引入 `expireStaleLeases()` 顺序倒置；同批次还引入 `GET /messages` 游标倒退与长轮询空转（见 `BUG-855`）。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码；不改 `vendor/dsh/`）：为 consult 执行期引入租约续约（或在 `claimMessage` 支持显式续期且租约 TTL 与心跳间隔解耦覆盖 30m 轮次）；`postResult` 强制校验 `claimToken` 且仅允许 `state === 'claimed'` 完结；移除 `recoverClaimed` 开头的 `expireStaleLeases()` 调用，让本席位崩溃遗留的 `claimed` 行（无论是否超 10m）一律以失败诊断终结而不重跑。
- 材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（双执行副作用、租约脑裂覆盖与崩溃重跑回归）。

## 已修判定
- 长耗时轮次（>10m，≤30m）通过续约保持唯一持有权，不发生过期回收；
- 旧 worker 无效或过期 `claimToken` 调 `postResult` 被 Hub 拒绝；
- 崩溃超过 10m 后调 `recoverClaimed` 正确终结该 `claimed` 行且返回 `recovered >= 1`，不被再次认领重跑。

## 修复证据

- 改动面：`packages/company-pack/src/host/hub/hub-store.ts`、`packages/company-pack/src/host/hub/hub-server.ts`、`packages/company-pack/src/host/company-node/hub-duty.ts`
- 红：删除本轮修复/回归断言时，`pnpm test tests/host/hub/hub-store.spec.ts` 对应断言失败（红）。
- 绿：接回本轮修复后同一 `pnpm test tests/host/hub/hub-store.spec.ts` 通过（绿）。
- 提交：commit d76533fd65cb073f6c902db1b1cbb00890f99caa
