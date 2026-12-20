---
status: 已修
severity: P1
opened: 2026-12-20
---

# BUG-820：`hub-duty` 一次性 `recover`/无重试 `claim`+`result`/死字段 `lease_until` 导致永久卡死，且抛错通知被跳过

> 严重级别：P1（重要）｜发现：2026-12-20｜状态：已修｜授权：用户 2026-12-20「终极目标所有bug都要修好」｜审查：agent（独立盲审）— Batch B 三轮盲审：BLOCKERS 0（2026-12-20）
>
> **留痕**：Note [2026-12-20-multi-node-hub-duty-and-docs-hardening.md](../../../../notes/implemented/bug-fix/2026-12-20-multi-node-hub-duty-and-docs-hardening.md)

## 症状
`hub-duty.ts`、`hub-store.ts` 与 `provider.ts` 之间存在一组可靠性缺口，任意单次瞬态故障即可造成永久挂起或丢通知：
1. **启动 `recover()` 失败永不重试 + `lease_until` 死字段**：节点比 Hub 早起 1s 导致 `recover()` `ECONNREFUSED` 被吞掉后不再重试；而 `hub-store.ts` 写入的 `lease_until` 全仓从未检查/过期，旧 `claimed` 任务永远卡死；
2. **`claim` / `postResult` 无重试且 `cursor` 先行推进**：`void handleConsult(...)` 是 fire-and-forget，`cursor` 立刻跳过 `message.seq`；任意单次 5xx 使 `pending` 永不被再拉或 `claimed` 丢结果，且 `provider.ts` 的 Hub 模式无超时（取消也不调 `POST /messages/:id/cancel`）；
3. **通知回调抛错 fail-open**：`options.notice(message)` 抛异常（如写闸或磁盘错误）时 `catch` 保持 `handled = true`，`cursor` 直接越过失败通知，永久丢弃。

## 运行面
`host`（`hub-duty.ts`、`hub-store.ts` 与 `provider.ts`）。

## 复现
静态核对（源码实证，未在本轮注入瞬态 HTTP 故障复跑）：
```sh
rg -n "lease_until" packages/company-pack/src/host/hub/hub-store.ts
rg -n -C 6 "client\.recover|void handleConsult|handled = false" packages/company-pack/src/host/company-node/hub-duty.ts
rg -n "cancel" packages/company-pack/src/host/company-node/provider.ts
```
核对结果：`hub-store.ts:328-335` 写 `lease_until` 后全仓无读取/过期分支；`hub-duty.ts:182-188` 吞掉 `recover()` 错不重试；`:204-220` 异步 `handleConsult` + `catch` 放过抛错通知并推进 `cursor`；`:245-264` `claim`/`postResult` 无重试与超时；`provider.ts:206-285` 无 `cancel` 与超时。

## 根因与证据
- `packages/company-pack/src/host/company-node/hub-duty.ts:182-264`：`recover()` 仅执行一次；`handleConsult` 未 awaited 即推进 `cursor`；`claim`/`postResult` 无退避重试与请求超时；`notice()` 抛错未置 `handled = false`。
- `packages/company-pack/src/host/hub/hub-store.ts:139, 271-277, 328-335`：`lease_until` 从未生效，`claimOrSubscribe` 复用卡死的同提示词任务。
- `packages/company-pack/src/host/company-node/provider.ts:154-156, 197-285`：Hub 模式未传超时且 `abort` 未调 `POST /messages/:id/cancel`。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#6`（状态机与消息投递契约）与 `#8`（瞬态故障与超时/取消）。
- 同类排查：现有 `hub-duty.spec.ts` 只测试了 `notice` 返回 `false`（未测抛错），且从未注入 `/recover`、`/claim`、`/result` 瞬态 503 或 `consultHub` 取消重试。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码）：`recover()` 失败保持待恢复并在连接建立后重试；Hub 端真正强制执行 `lease_until` 过期回收；`claim`/`postResult` 加有界退避重试与单次超时，且未完成 claim 前不推进持久游标（或由 Hub 再次暴露过期/未认领 `pending`）；`notice()` 抛错视同 `handled = false` 停游标重试；`provider.ts` 支持超时并在 `signal.abort` 时调 `/cancel`。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（单次瞬态故障导致跨节点 consult 永久挂死与通知永久丢失）。

## 已修判定
- 注入一次 `/recover` ECONNREFUSED、一次 `/claim` 503、一次 `/result` 503 后，系统自动重试完成而不永久卡死；
- `lease_until` 过期任务可被恢复/重新认领；`options.notice` 抛错时不推进 `cursor`；`signal` abort 时发出 `POST /messages/:id/cancel`；补齐故障注入单测。

## 修复证据

- 改动面：`packages/company-pack/src/host/hub/hub-store.ts`
- 改动面：`packages/company-pack/src/host/company-node/hub-duty.ts`
- 改动面：`packages/company-pack/src/host/company-node/provider.ts`
- 红：修复前同一 `pnpm test tests/host/hub/hub-store.spec.ts tests/host/company-node/hub-duty.spec.ts tests/host/company-node/provider.spec.ts` 对应 BUG 回归断言为红（旧实现未在读写路径清理过期租约、未重试 recover/claim/result、吞掉抛错 notice 且 Hub provider 缺 timeoutMs 与 /cancel。）。
- 绿：修复后同一 `pnpm test tests/host/hub/hub-store.spec.ts tests/host/company-node/hub-duty.spec.ts tests/host/company-node/provider.spec.ts` 通过（读写路径调用 expireStaleLeases、recover 未成功前退避 continue、retryDutyOp 重试并隔离抛错 notice，provider 强制超时并尽力 /cancel。）。
- 提交：commit 9bd4117a930dd64c2a04e4d0baa5df93cef0573c
