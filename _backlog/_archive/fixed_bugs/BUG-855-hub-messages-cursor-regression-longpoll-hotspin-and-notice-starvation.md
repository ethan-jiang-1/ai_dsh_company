---
status: 已修
severity: P1
opened: 2026-12-21
---

# BUG-855：`BUG-820` 回归——`GET /messages` 游标倒退、长轮询 40 req/s 空转且 `LIMIT 1000` 饿死通知

> 严重级别：P1（重要）｜发现：2026-12-21｜状态：已修
>
> **留痕**：commit 00890da0a45c92fa709d0b7e679679b036b55153

## 症状
提交 `9bd4117a`（`BUG-820`）在 `listMessages` 中把条件改为 `(seq > ? OR (kind = 'consult' AND state = 'pending'))` 并按 `ORDER BY seq ASC LIMIT 1000` 返回，但 `hub-server.ts` 仍用 `messages.at(-1)?.seq ?? since` 计算返回 `cursor`，引发三重回归：
1. **游标倒退重放**：当 `since = 3` 且存在旧的 `seq = 1` pending consult 时，返回 `cursor = 1`（倒退），客户端跟游标会反复重放中间消息；
2. **长轮询退化为 40 req/s 空转**：当旧 pending consult 已在 `inFlightConsults` 中或认领失败重试时，`waitForInbox` 0ms 立即返回，`hub-duty.ts:302` 仅 `sleep(25ms)`，持续以约 40 req/s 压测 Hub SQLite；
3. **通知饿死**：`ORDER BY seq ASC LIMIT 1000` 把低 `seq` 的 pending consult 排在前面，满 1000 条即永久饿死后续 `signoff-request`/`owner-answer`/`suggestion` 通知。

## 运行面
`host`（`packages/company-pack/src/host/hub/{hub-store,hub-server}.ts`、`packages/company-pack/src/host/company-node/hub-duty.ts`）。

## 复现
Seed `seq=1` pending consult 与 `seq=3` notice 后查询 `GET /messages?since=3&wait=0`：
```sh
node --import tsx/esm --input-type=module <<'EOF'
// 1. 插入 consult (seq=1, pending) 与 notice (seq=3)
// 2. 调 GET /messages?since=3&wait=0
// 输出: { c1Seq: 1, n2Seq: 3, queriedSince: 3, returnedCursor: 1, returnedSeqs: [1] }
EOF
```
实跑结果：`{ c1Seq: 1, n2Seq: 3, queriedSince: 3, returnedCursor: 1, returnedSeqs: [1] }`（`cursor` 从 `3` 倒退回 `1`）。

## 根因与证据
- `packages/company-pack/src/host/hub/hub-store.ts:319-330`：`clauses` 加入 `OR (kind = 'consult' AND state = 'pending')`，随后统一 `ORDER BY seq ASC LIMIT 1000`。
- `packages/company-pack/src/host/hub/hub-server.ts:246-263`：`cursor: messages.at(-1)?.seq ?? since`，未取 `Math.max(since, ...)` 且长轮询唤醒未区分“已在执行中/仅过期重露的 consult”。
- `packages/company-pack/src/host/company-node/hub-duty.ts:268-303`：`progressed === false` 时固定 `sleepWithSignal(25, signal)` 立即重打长轮询。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#6`（游标/长轮询消息协议）与 `#11`（高频空转性能退化）。
- 同类排查：直接由 `BUG-820`（`9bd4117a`）引入；同批次租约/崩溃恢复问题另立 `BUG-842`。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码；不改 `vendor/dsh/`）：`cursor` 计算单调不减（`Math.max(since, maxReturnedSeq)`）；将 pending consult 补拉与 `seq > since` 通知流拆开（或分页隔离配额避免饿死）；`hub-duty.ts` 在无真实进展且返回为既有 `inFlightConsults` 时执行指数退避或传排除/独立游标避免 40 req/s 热自旋。
- 材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（游标倒退、长轮询热自旋与通知饿死）。

## 已修判定
- `since=3` 遇到 `seq=1` pending consult 时返回 `cursor >= 3`；
- 存在 `inFlightConsults` 时长轮询不发生 25ms 热自旋；
- >1000 条 pending consult 时新通知仍可正常到达。

## 修复证据

- 改动面：`packages/company-pack/src/host/hub/hub-store.ts`、`packages/company-pack/src/host/hub/hub-server.ts`、`packages/company-pack/src/host/company-node/hub-duty.ts`
- 红：删除本轮修复/回归断言时，`pnpm test tests/host/hub/hub-store.spec.ts` 对应断言失败（红）。
- 绿：接回本轮修复后同一 `pnpm test tests/host/hub/hub-store.spec.ts` 通过（绿）。
- 提交：commit d76533fd65cb073f6c902db1b1cbb00890f99caa
