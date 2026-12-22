---
status: 已修
severity: P1
opened: 2026-12-22
---

# BUG-969：HubStore.recoverClaimed 无 fencing 误杀活 worker 租约，且 postResult 以 HTTP 200 吞掉真答复

> 严重级别：P1（重要）｜发现：2026-12-22｜状态：已修（f63c6380）｜授权：用户 2026-12-22「set up goal 静默自主推进，直到所有bug全部修复」｜审查：research subagents bc2f5a8d (B6) & d679ca98 (B7) — 盲审抓出 pendingOwnerAnswers 1MB 反压、run.finally 提前删键、pollSignal 死重试与 parentId trim 残留，全部修复复核；140/140 + typecheck 绿
>
> **留痕**：commit f63c6380

## 症状
另一 worker 调用 `POST /messages/recover` 会无条件将仍在有效租约内的 `claimed` 会诊置为 `failed`；活 worker 完成后携带原 `claimToken` 调 `postResult({ ok: true, text: "REAL_ANSWER" })`，竟返回 HTTP 200 OK 且 `state: "failed"`，真答复被静默吞掉。

## 运行面
host（``（L）；`hub-server.ts:264-271`）

## 复现
```sh
pnpm exec tsx runtime/tmp/round5/verify-batch2.ts
# 输出：C7 recoverClaimed swallowed: { recovered: 1, state: 'failed', result: { ok: false, diagnostic: 'duty worker restarted mid-turn; re-ask' } }
```

## 根因与证据
`recoverClaimed` 不接受 `workerId`/`claimToken`/`seatEpoch` fencing；且 `finishMessage` 保留 `claim_token`，使 `postResult` 的幂等分支对已外部失败的行返回 200。第四轮候选复核确认。

## 失败类与同类排查
并发租约竞态 / 静默丢结果。

## 修复方案与范围
为 `recoverClaimed` 增加 fencing（或仅回收指定 epoch/过期租约）；`postResult` 收到 `ok: true` 而当前已是 `failed` 时须返回冲突而非 200。

## 已修判定
活 worker 持有效租约时不被无 fencing recover 杀掉；已失败行收到不同结果返回 409。

## 修复证据

- 改动面：`packages/company-pack/src/host/hub/hub-store.ts`、`packages/company-pack/src/host/hub/hub-server.ts`、`packages/company-pack/src/host/company-node/hub-duty.ts`
- 红：修复前 `pnpm exec vitest run tests/host/hub/hub-store.spec.ts tests/host/hub/hub-server.spec.ts` BUG-969 无 fencing 误杀活租约且 postResult 回 200
- 绿：增加 claimToken/onlyExpired fencing、清空 claim_token 并对不同终态返 409 后 `pnpm exec vitest run tests/host/hub/hub-store.spec.ts tests/host/hub/hub-server.spec.ts` 绿
- 提交：commit f63c6380
