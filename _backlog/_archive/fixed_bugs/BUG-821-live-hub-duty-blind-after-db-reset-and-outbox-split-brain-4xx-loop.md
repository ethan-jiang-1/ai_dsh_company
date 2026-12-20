---
status: 已修
severity: P1
opened: 2026-12-20
---

# BUG-821：Hub 换库后活体 worker 永久失明，且 durable outbox 脑裂 + 4xx 毒丸死循环

> 严重级别：P1（重要）｜发现：2026-12-20｜状态：已修｜授权：用户 2026-12-20「终极目标所有bug都要修好」｜审查：agent（独立盲审）— Batch B 三轮盲审：BLOCKERS 0（2026-12-20）
>
> **留痕**：Note [2026-12-20-multi-node-hub-duty-and-docs-hardening.md](../../../../notes/implemented/bug-fix/2026-12-20-multi-node-hub-duty-and-docs-hardening.md)

## 症状
Hub 重置与瞬态 503/4xx 两条主路径存在严重失步：
1. **Hub DB 重置/换库后活体 worker 失明**：内存 `cursor` 停留在旧库高位（如 `200`），而 `hub-server.ts` 在 `messages` 为空时不返回 `hubInstanceId`；活体 `runWorker` 永远请求 `since=200` 得到空数组，新库 `seq 1..200` 的全部 consult/通知永远不可见（除非重启节点）；
2. **durable outbox 脑裂**：`postHubNoticeDurably` 遇 503 入队后仍向调用方 `throw`，于是 `deliverables-command.ts` 与 `cultivation.ts` 告诉用户失败并**跳过 `upsertOutboundSignoff`/`upsertOutboundSuggestion`**；5s 后 outbox 重发成功——不重试则回执永久丢失，重试则发两条重复请求把 CFO 签核卡成 `ambiguous`；
3. **4xx 毒丸无限重试风暴与损坏 outbox 被清**：`postHubNoticeDurably` 把永久性 400/404/413 也写入 outbox，`flushHubNoticeOutbox` 无 4xx 拒收、无最大重试、无退避/TTL，每 5s 重发并重写磁盘；且 `readHubNoticeOutbox` 把损坏 JSON 折成 `[]`，下次入队会覆写销毁。

## 运行面
`host`（`hub-duty.ts`、`hub-notice-outbox.ts`、`hub-server.ts`、`deliverables-command.ts` 与 `cultivation.ts`）。

## 复现
静态核对（源码实证，未在本轮起多进程故障模拟）：
```sh
rg -n -C 4 "hubInstanceId|messagesWithInstance" packages/company-pack/src/host/hub/hub-server.ts
rg -n -C 6 "enqueueHubNotice|throw error" packages/company-pack/src/host/company-node/hub-duty.ts
rg -n -C 6 "postHubNoticeDurably" packages/company-pack/src/host/commands/deliverables-command.ts packages/company-pack/src/host/cultivation/cultivation.ts
```
核对结果：`hub-server.ts:224-227` 仅把 `hubInstanceId` 附在每条 message 上（空列表无顶层字段）；`hub-duty.ts:94-146` 任何异常（含 4xx）都入队并 re-throw；`deliverables-command.ts:229-262` 与 `cultivation.ts:831-860, 1417-1443` 捕获异常即提前返回跳过出站登记。

## 根因与证据
- `packages/company-pack/src/host/company-node/hub-duty.ts:94-146, 177-219`：`cursor` 未感知 Hub `instanceId` 变更；`postHubNoticeDurably` 未区分可重试 5xx/网络错与永久 4xx 且入队成功仍抛错；`flushHubNoticeOutbox` 无退避/重试上限/TTL。
- `packages/company-pack/src/host/company-node/hub-notice-outbox.ts:58-103`：损坏/软链 outbox 被折叠为 `[]`。
- `packages/company-pack/src/host/hub/hub-server.ts:217-227`：`GET /messages` 响应顶层缺 `hubInstanceId`。
- `packages/company-pack/src/host/commands/deliverables-command.ts:229-262` 与 `packages/company-pack/src/host/cultivation/cultivation.ts:831-860, 1417-1443`：抛错跳过出站记录。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#6`（Hub 实例代际与 outbox 契约）与 `#8`（瞬态故障重放）。
- 同类排查：BUG-777 只测试了重启 `cursor=0` + 非空响应；`hub-duty.spec.ts:255` 只测了孤立 `postHubNoticeDurably`+`flushHubNoticeOutbox` with 503，未连 `deliverables-command.ts`/`cultivation.ts` 端到端，也未测 4xx 与损坏 outbox。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码）：① `GET /messages` 顶层始终返回 `hubInstanceId`，`runWorker` 检测到变更即归零 `cursor = 0`；② `postHubNoticeDurably` 返回显式状态（`sent | queued | failed`）——仅对网络/5xx/429 入队并在 `queued` 时照常登记出站追踪记录（带“待补发”状态），不重抛诱导重复发送；③ 对永久 4xx 拒不入队，对 queued 项设指数退避、最大尝试/TTL 与显式死信；④ `readHubNoticeOutbox` 对损坏/软链 fail-closed 不覆写。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（换库后活节点失联、签核/建议回执丢弃或重复锁死 `ambiguous`、4xx 无限重试风暴）。

## 已修判定
- 活体 worker 在 Hub 换库（`seq` 从高位回 1）后自动重置 `cursor` 并收到 `seq=1` 消息；
- `request-signoff` 遇瞬态 503 仍记录出站追踪且后续补发成功时回执可正常闭环、不产生 `ambiguous` 重复请求；
- 400/404/413 不入 outbox 循环重试，损坏 outbox 不被静默清空；补齐单测。

## 修复证据

- 改动面：`packages/company-pack/src/host/hub/hub-server.ts`
- 改动面：`packages/company-pack/src/host/company-node/hub-notice-outbox.ts`
- 改动面：`packages/company-pack/src/host/company-node/hub-duty.ts`
- 改动面：`packages/company-pack/src/host/company-node/duty-host.ts`
- 红：修复前同一 `pnpm test tests/host/hub/hub-server.spec.ts tests/host/company-node/hub-duty.spec.ts tests/host/commands/deliverables-command.spec.ts` 对应 BUG 回归断言为红（旧实现 GET /messages 缺顶层 hubInstanceId、永久 4xx 入 outbox 无限重试且损坏 outbox 被静默清空。）。
- 绿：修复后同一 `pnpm test tests/host/hub/hub-server.spec.ts tests/host/company-node/hub-duty.spec.ts tests/host/commands/deliverables-command.spec.ts` 通过（返回顶层 hubInstanceId 并在活体 worker 归零 cursor、4xx 抛错不入队/flush 剔除、outbox fail-closed 且可重试错误返 { delivery: "queued" }。）。
- 提交：commit 9bd4117a930dd64c2a04e4d0baa5df93cef0573c
