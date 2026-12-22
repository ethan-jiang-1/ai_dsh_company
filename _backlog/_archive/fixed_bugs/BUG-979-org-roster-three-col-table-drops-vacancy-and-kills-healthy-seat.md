---
status: 已修
severity: P1
opened: 2026-12-22
---

# BUG-979：parseOrgRosterDirectReports 漏识别 3+ 列标准表头保留空缺，且第 2 列误杀健康席位

> 严重级别：P1（重要）｜发现：2026-12-22｜状态：已修（13ace731）｜授权：用户 2026-12-22「set up goal 静默自主推进，直到所有bug全部修复」｜审查：agent — research subagent 20c2c386 — 盲审抓出 3 处 blocker，已在 c3fb189a 全部修复复核；143/143 + typecheck 绿
>
> **留痕**：commit 13ace731

## 症状
1) `| Role | Title | Count | Status |` 中 `Status` 为 `"Not filled yet"` 仍将 `cfo` 视为在编；2) `| CFO | Reports to VP-Sales | 0 |` 会将第 2 列提及的健康席位 `vp-sales` 误标为 inactive 并剔除。

## 运行面
host（``（L））

## 复现
```sh
pnpm exec tsx runtime/tmp/round5/verify-batch6.ts
# 输出：
# E2 3-col vacant kept: [ 'cfo' ]
# E2 col1 kills healthy seat: []
```

## 根因与证据
表头识别仅检查 `cells[1]` 是否为 Count/Status 列；且第 2 列被无条件拼入 `identityText` 参与 `inactive` 匹配（相邻 BUG-937）。

## 失败类与同类排查
ParseGap / 花名册误判。

## 修复方案与范围
遍历表头全部列识别 Count/Status；仅从角色主列提取待标记 `inactive` 的角色 ID。

## 已修判定
3+ 列空缺表正确剔除 `cfo`，备注列提及 `VP-Sales` 不误杀健康席位。

## 修复证据

- 改动面：`packages/company-pack/src/host/delegation/compliance-guards.ts`
- 红：修复前 `pnpm exec vitest run tests/host/delegation/compliance-guards.spec.ts` BUG-979 3+ 列空缺留编且备注列误杀健康席位
- 绿：遍历表头全部列并仅取主列作 identityText 后 `pnpm exec vitest run tests/host/delegation/compliance-guards.spec.ts` 绿
- 提交：commit 13ace731
