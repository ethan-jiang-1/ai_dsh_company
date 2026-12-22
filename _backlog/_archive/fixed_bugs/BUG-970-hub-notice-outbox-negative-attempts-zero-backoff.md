---
status: 已修
severity: P1
opened: 2026-12-22
---

# BUG-970：hub-notice-outbox 放行负 attempts 致退避归零与绕过上限，且满 100 静默丢最旧通知

> 严重级别：P1（重要）｜发现：2026-12-22｜状态：已修（f63c6380）｜授权：用户 2026-12-22「set up goal 静默自主推进，直到所有bug全部修复」｜审查：research subagents bc2f5a8d (B6) & d679ca98 (B7) — 盲审抓出 pendingOwnerAnswers 1MB 反压、run.finally 提前删键、pollSignal 死重试与 parentId trim 残留，全部修复复核；140/140 + typecheck 绿
>
> **留痕**：commit f63c6380

## 症状
outbox JSON 若含 `attempts: -1000`，`recordHubNoticeAttempt` 算出 `-999` 与 `0ms` 退避（`nextRetryAt === nowMs`）形成无限重试风暴并绕过 `OUTBOX_MAX_ATTEMPTS`；此外入队第 101 条时静默 `.slice(-100)` 丢弃最旧未投递关键通知并返回 `true`。

## 运行面
host（``（L））

## 复现
```sh
pnpm exec tsx runtime/tmp/round5/verify-batch4.ts
# 输出：C9 negative attempts outbox: { ..., attempts: -999, nextRetryAt: 5000, lastError: 'err' }  (nowMs=5000 → 0ms backoff)
```

## 根因与证据
`parseEntry` 仅判 `Number.isFinite` 未限制 `>= 0` 整数；退避公式 `2 ** Math.min(attempts - 1, 10)` 未夹紧下界 `0`。

## 失败类与同类排查
边界不变量破损 / 静默丢数据（RE-31 Ch.03）。

## 修复方案与范围
拒绝或夹紧非负安全整数 `attempts`；退避指数夹紧 `[0, 10]`；满额驱逐改为显式返回/告警。

## 已修判定
负 `attempts` 不可导致 0ms 退避或无限重试；满 100 入队不静默丢弃。

## 修复证据

- 改动面：`packages/company-pack/src/host/company-node/hub-notice-outbox.ts`
- 红：修复前 `pnpm exec vitest run tests/host/company-node/hub-duty.spec.ts` BUG-970 负 attempts 0ms 退避且满 100 静默驱逐
- 绿：限制非负安全整数 attempts、夹紧退避指数 [0,10] 并满额返 false 后 `pnpm exec vitest run tests/host/company-node/hub-duty.spec.ts` 绿
- 提交：commit f63c6380
