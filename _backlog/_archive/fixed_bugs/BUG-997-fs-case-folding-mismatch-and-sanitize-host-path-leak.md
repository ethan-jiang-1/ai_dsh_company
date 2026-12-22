---
status: 已修
severity: P1
opened: 2026-12-22
---

# BUG-997：isInside/hostOwnedWorkspaceWrite 大小写策略分裂及 sanitizeHostPath 漏小写 /users/

> 严重级别：P1（重要）｜发现：2026-12-22｜状态：已修（e5e58abf）｜授权：用户 2026-12-22「set up goal 静默自主推进，直到所有bug全部修复」｜审查：agent — 自查 + 全套 B2 spec 与 typecheck 绿
>
> **留痕**：commit e5e58abf

## 症状
1) `isInside("/nonexistent/Foo", "/nonexistent/foo/secret")` 在 macOS 无条件折小写返 `true`，而 `hostOwnedWorkspaceWrite` 区分大小写返 `undefined`；2) `hostOwnedWorkspaceWrite` 仅用 `indexOf` 检首个 `deliverables/`；3) `sanitizeHostPath("err /users/alice/secret.txt")` 原样泄漏路径。

## 运行面
host / lib（`host/fs/safe-file.ts:39-88`；`host/fs/workspace-fence-rules.ts:314-345`；`lib/shared/path-sanitize.ts:45-77`）

## 复现
```sh
pnpm exec tsx runtime/tmp/round5/verify-batch1.ts
# 输出：
# G9 isInside case: true
# G9 hostOwnedWorkspaceWrite case: undefined
# G9 hostOwnedWorkspaceWrite dup deliverables: undefined
# G10 sanitizeHostPath lower: err /users/alice/secret.txt
```

## 根因与证据
各围栏函数各自实现路径比较策略；`HOST_ROOTS` 正则缺 `/i` 标志。第四轮候选复核确认。

## 失败类与同类排查
ParseGap / 跨函数归一化不一致。

## 修复方案与范围
统一路径比较键并改为 `lastIndexOf(deliverableMarker)`；`sanitizeHostPath` 正则在大小写不敏感平台支持忽略大小写匹配。

## 已修判定
`hostOwnedWorkspaceWrite` 与 `isInside` 口径一致；重复 `deliverables/` 被拦；`/users/alice/secret.txt` 被脱敏。

## 修复证据

- 改动面：`packages/company-pack/src/host/fs/safe-file.ts`、`packages/company-pack/src/host/fs/workspace-fence-rules.ts`、`packages/company-pack/src/lib/shared/path-sanitize.ts`
- 红：修复前 `pnpm exec vitest run tests/host/fs/workspace-fence-rules.spec.ts tests/lib/shared/path-sanitize.spec.ts` BUG-997 大小写分裂与 /users/ 泄漏
- 绿：统一大小写策略、lastIndexOf 与 /i 后 `pnpm exec vitest run tests/host/fs/workspace-fence-rules.spec.ts tests/lib/shared/path-sanitize.spec.ts` 绿
- 提交：commit e5e58abf
