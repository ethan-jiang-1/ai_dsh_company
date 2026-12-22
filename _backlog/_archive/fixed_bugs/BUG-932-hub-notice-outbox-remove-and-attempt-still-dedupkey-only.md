---
status: 已修
severity: P2
opened: 2026-12-22
---
# BUG-932：outbox 的 `removeHubNotice`/`recordHubNoticeAttempt` 只按 dedupKey：BUG-908 后同 key 可多 hubUrl 共存，给 hub B 投递成功会静默删掉 hub A 的待投条目

> 严重级别：P2（次要）｜发现：2026-12-22｜状态：已修｜授权：用户 2026-12-22「静默自主推进，直到所有bug全部解决」
>
> **留痕**：commit 0f098b55e0995dc16bdf6254befcf4cd588764c7

## 症状
BUG-908 后 `enqueueHubNotice` 的幂等键改成 `(dedupKey, hubUrl)`，同一 dedupKey 可以在 outbox 同时存 A/B 两个 hub 的条目；但 `removeHubNotice(workspace, dedupKey)` 仍只按 `dedupKey` 过滤 → 给 hub B 投递成功后 hub A 的待投条目也被删（没投、没尝试记录）。`recordHubNoticeAttempt` 同理只按 dedupKey → 给 B 记一次失败把 A 的 attempts 也 +1 / 改写 nextRetryAt，累计 20 次或 TTL 到后 A 也被删。

## 运行面
`host`（`packages/company-pack/src/host/company-node/hub-notice-outbox.ts:116-121`、`:123-138`；调用点 `host/company-node/hub-duty.ts:170,175,177`；`enqueueHubNotice` 键口径 `:104-112`）。

## 复现
```sh
pnpm exec tsx runtime/tmp/round4/w3-h1-outbox-repro.ts
```
实跑输出：
```text
after enqueue: [ 'http://hub-a.example', 'http://hub-b.example' ]
delivered to hub-b: 1 | remaining: []
after record attempt for hub-b only: [ 'http://hub-a.example#1', 'http://hub-b.example#1' ]
```

## 根因与证据
- `hub-notice-outbox.ts:116-121` `removeHubNotice`：`state.entries.filter(item => item.dedupKey !== dedupKey)`；`:123-138` `recordHubNoticeAttempt` 的 `if (item.dedupKey !== dedupKey) { next.push(item); continue }`。两者都不带 hubUrl。
- 调用点 `hub-duty.ts:170`（成功）、`:175`（永久 4xx）、`:177`（瞬态失败记次）都只传 `entry.dedupKey`。
- 与 `enqueueHubNotice`（`:104-112`）的 `(dedupKey && hubUrl)` 键口径不一致。
- 查重：`_backlog/_archive/fixed_bugs/BUG-908-*.md` 的「同类排查」已点名 `removeHubNotice` 只按 dedupKey 删，当时未修 → 属 BUG-908 的同族未修残留（本轮实跑确认）。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#1`（纯逻辑）与 `#6`（会话 / 持久化 / 迁移）。
- 同类排查：`removeHubNotice`、`recordHubNoticeAttempt` 两个 API 都缺 hubUrl 维度；全仓只有 `hub-duty.ts` 的 flush 三处调用。

## 修复方案与范围
- 根因方向（未修）：给两个 API 加 `hubUrl` 参数（与 generate/enqueue 同键），调用点传 `entry.hubUrl`；补「同 key 双 hub，B 成功不删 A」负例。
- 材料和授权：本轮只报不修，未动生产代码；材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）**是**。

## 已修判定
- 同 key 双 hub 条目并存时，给 B 投递成功只删 B，A 的原记录保留；给 B 记 attempt 只改 B 的计数。

## 修复证据

- 改动面：`packages/company-pack/src/host/company-node/hub-notice-outbox.ts`、`packages/company-pack/src/host/company-node/hub-duty.ts`、`tests/host/company-node/hub-duty.spec.ts`
- 红：临时回退本批源码后 `pnpm exec vitest run tests/host/company-node/hub-duty.spec.ts tests/host/company-node/duty-shell.spec.ts` → 2 failed / 27 passed（BUG-932 断言红）
- 绿：接回后 `pnpm exec vitest run tests/host/company-node/hub-duty.spec.ts tests/host/company-node/duty-shell.spec.ts` → 29 passed
- 提交：commit 0f098b55e0995dc16bdf6254befcf4cd588764c7
