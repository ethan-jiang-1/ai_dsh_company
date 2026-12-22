---
status: 已修
severity: P2
opened: 2026-12-22
---
# BUG-935：`/cultivation verify` 在 `verificationHistory` 判 corrupt（解析成空数组）后照常回填——旧历史静默覆盖、损坏告警消失

> 严重级别：P2（次要）｜发现：2026-12-22｜状态：已修｜授权：用户 2026-12-22「静默自主推进，直到所有bug全部解决」
>
> **留痕**：commit 5d3ed1363c7b4557c5ef26f87e309ce0c17d0e44

## 症状
手工/损坏的 adopted 记录（`verificationHistory: %%%not-uri%%%`）读模型 `verificationHistoryProblem: 'corrupt'`、`verificationHistory: []`（UI 显示「验证历史损坏」告警）。对其执行 `/cultivation verify <id> pass :: 证据` → success；盘上 `verificationHistory` 被 `encodeVerificationHistory([新 entry])` 整段替换：`verificationHistoryProblem` 从 `'corrupt'` 变 `null`、`verificationHistory.length=1`。上一次可人工恢复的原始 %-编码串未告警即丢失。

## 运行面
`host`（`packages/company-pack/src/host/cultivation/cultivation.ts:1296`；`lib/cultivation/cultivation-record.ts:214-216`、`:170-198`）。

## 复现
```sh
pnpm exec tsx runtime/tmp/round4/w4-cultivation-probe2.ts
```
实跑输出：
```text
before: verificationHistoryProblem = corrupt history len = 0
verify → success 已记录后续工作依据并回填验证：…
after: verificationHistoryProblem = null history len = 1
after: verification = pass
```

## 根因与证据
- `cultivation.ts:1296`：`const verificationHistory = [...(record.verificationHistory ?? []), entry].slice(-VERIFICATION_HISTORY_LIMIT)` —— 只看已投影的 `record.verificationHistory`（损坏时被 `parseRecord` 折成 `[]`），**没看** `record.verificationHistoryProblem`。
- `lib/cultivation/cultivation-record.ts:214-216` 把解析失败折成 `verificationHistory: verificationHistory ?? []` + `verificationHistoryProblem: 'corrupt'`。
- 同类：`parseVerificationHistory`（`:170-198`）对 length > LIMIT 也判 corrupt → 下一次 verify 同样把它覆盖成 1 条。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#1`（纯逻辑）与 `#6`（会话 / 持久化）。
- 同类排查：`contextProblem` 在 verify 无写入、`commandShare` 不改 contexts，无同类覆盖路径。

## 修复方案与范围
- 根因方向（未修）：verify 看到 `verificationHistoryProblem` 非空时拒绝（或保留原始串并在其基础上追补），不得静默覆盖；补 corrupt + verify 负例。
- 材料和授权：本轮只报不修，未动生产代码；材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）**是**。

## 已修判定
- 对 corrupt `verificationHistory` 的记录执行 verify 不再把 problem 变 null / 清掉旧历史（要么报错要么保留）。

## 修复证据

- 改动面：`packages/company-pack/src/host/cultivation/cultivation.ts`、`tests/host/cultivation/cultivation-command-edges.spec.ts`
- 红：临时回退本批源码后 `pnpm exec vitest run tests/host/cultivation/cultivation-command-edges.spec.ts` → 2 failed / 11 passed（BUG-935 的断言红）
- 绿：接回后 `pnpm exec vitest run tests/host/cultivation/cultivation-command-edges.spec.ts` → 13 passed
- 提交：commit 5d3ed1363c7b4557c5ef26f87e309ce0c17d0e44
