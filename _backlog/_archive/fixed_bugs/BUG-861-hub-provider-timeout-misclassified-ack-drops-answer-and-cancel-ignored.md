---
status: 已修
severity: P1
opened: 2026-12-21
---

# BUG-861：`provider.ts` Hub 咨询超时误标为 `aborted`、`ackHub` 失败丢已收答案且无瞬态重试与取消

> 严重级别：P1（重要）｜发现：2026-12-21｜状态：已修
>
> **留痕**：commit 00890da0a45c92fa709d0b7e679679b036b55153

## 症状
`startHubRun` 与 `consultHub` 在 Hub 咨询协议上存在三处可靠性缺陷：
1. **超时误标为 `aborted`**：与 S1 直连模式不同，`startHubRun` 把 120s `timeoutSignal` 并入 `signal` 而不单独传递；超时触发后返回 `stopReason: 'aborted'`（不可重试，误导为人类取消）而非 `'error'`（可重试）；
2. **已收到 `done` 答案却因 `ackHub` 失败整条丢弃**：`GET /messages/:id` 已返回 `state: 'done'` 及完整 `result.text`，随后无保护调用 `await ackHub(..., signal)`，一旦网络抖动/503 或刚好超时即落入 `catch` 抛弃已获得的完整回答；
3. **长轮询无瞬态重试与取消**：25s `GET /messages/:id?wait=25000` 期间任意一次 502/503/TCP reset 直接整轮失败，且不调 `cancelHubBestEffort` 清理远端孤儿 worker（同时 `hub-duty.ts` 也不消费取消通知）。

## 运行面
`host`（`packages/company-pack/src/host/company-node/{provider,hub-duty}.ts`）。

## 复现
对照 `packages/company-pack/src/host/company-node/provider.ts`（L230-257,311-348） 可用 mock `hubFetchImpl` 确定性复现：
```sh
node --import tsx/esm --input-type=module <<'EOF'
// mock POST /messages -> pending
// mock GET /messages/:id -> done, result.text = 'approved'
// mock POST /messages/:id/ack -> 503
// 结果：startHubRun(...).result 返回 stopReason: 'error'、output: []，丢失已收到的 'approved'
EOF
```
另在 `timeoutMs` 触发时（传入短 `timeoutMs`），`consultHub` 在第 340-345 行走 `if (signal.aborted)` 返回 `stopReason: 'aborted'`。

## 根因与证据
- `packages/company-pack/src/host/company-node/provider.ts`（L28,230-257）：默认超时 `120_000ms`（远低于 `duty-host.ts:128` 的 `30m`），且 `timeoutSignal` 未单独区分于 `parentSignal` / `controller.signal`。
- `packages/company-pack/src/host/company-node/provider.ts`（L323-331,340-345）：`await ackHub(...)` 未做 best-effort 捕获保护，失败即丢弃已取回的 `text`；`signal.aborted` 分支一律报 `'aborted'`（对照 `retry-policy.ts:18-24`：`aborted` 为 `noRetry`）。
- `packages/company-pack/src/host/company-node/hub-duty.ts:254-273`：未处理咨询取消信号。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#6`（Hub 咨询协议状态机 / 重试语义）。
- 同类排查：与 `BUG-842`（租约 10m vs 轮次 30m）共同加剧长耗时咨询失配。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码；不改 `vendor/dsh/`）：将 `timeoutSignal` 与用户/父级中止信号分离，超时返回 `'error'` 并带 `timed out` 说明；对已收到有效 `state: 'done'` 的 `ackHub` 改为 best-effort（失败记日志但照常交付答案）；对长轮询的瞬态 5xx/断连做有界退避重试并在最终失败前 best-effort 取消。
- 材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（丢失已完成的高管咨询回答并破坏超时重试语义）。

## 已修判定
- `POST /messages/:id/ack` 返回 503 或超时时仍完整交付已收到的 `result.text`；
- 超时触发返回 `stopReason: 'error'` 而非 `'aborted'`；用户显式中止仍返回 `'aborted'`。

## 修复证据

- 改动面：`packages/company-pack/src/host/company-node/provider.ts`、`packages/company-pack/src/host/company-node/duty-shell.ts`、`packages/company-pack/src/host/company-node/hub-duty.ts`
- 红：删除本轮修复/回归断言时，`pnpm test tests/host/company-node/provider.spec.ts` 对应断言失败（红）。
- 绿：接回本轮修复后同一 `pnpm test tests/host/company-node/provider.spec.ts` 通过（绿）。
- 提交：commit d76533fd65cb073f6c902db1b1cbb00890f99caa
