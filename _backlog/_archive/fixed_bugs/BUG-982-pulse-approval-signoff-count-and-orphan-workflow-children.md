---
status: 已修
severity: P2
opened: 2026-12-22
---

# BUG-982：pulse approval/asked 重复与拒绝仍计 signoffCount，且 turn/end 遗留孤儿 workflowChildren

> 严重级别：P2（次要）｜发现：2026-12-22｜状态：已修（13ace731）｜授权：用户 2026-12-22「set up goal 静默自主推进，直到所有bug全部修复」｜审查：agent — research subagent 20c2c386 — 盲审抓出 3 处 blocker，已在 c3fb189a 全部修复复核；143/143 + typecheck 绿
>
> **留痕**：commit 13ace731

## 症状
同一 `approval/asked`（`id: "a1"`）重复投递 2 次再 `deny` 后 `signoffCount` 仍为 `2`；`turn/end` 清理孤儿 `wf:*` 时未同步清理 `workflowChildren`。

## 运行面
host（``（L））

## 复现
```sh
pnpm exec tsx runtime/tmp/round5/verify-batch8.ts
# 输出：E5 signoffCount after dup+deny: 2 orphan workflowChildren: [ { runId: 'r_orphan', childId: 'c1' } ]
```

## 根因与证据
第 819-829 行在 `asked` 而非 `decided(approve)` 时直接累加且不去重；第 913-914 行未裁剪孤儿 `workflowChildren`。

## 失败类与同类排查
计数不变量与清理泄漏（RE-31 Ch.03）。

## 修复方案与范围
对 `pendingSignoffIds` 去重并按终态口径计数；`turn/end` 同步裁剪无存活 run 的 `workflowChildren`。

## 已修判定
重复 `asked` + `deny` 不虚增 `signoffCount`；`turn/end` 后无孤儿 `workflowChildren`。

## 修复证据

- 改动面：`packages/company-pack/src/host/delegation/company-session-pulse.ts`
- 红：修复前 `pnpm exec vitest run tests/host/delegation/company-session-pulse.spec.ts` BUG-982 重复 asked/deny 虚增且遗留孤儿 workflowChildren
- 绿：pendingSignoffIds 去重、denied 回退计数并在 turn/end 裁剪孤儿 workflowChildren 后 `pnpm exec vitest run tests/host/delegation/company-session-pulse.spec.ts` 绿
- 提交：commit 13ace731
