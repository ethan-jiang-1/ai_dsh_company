---
status: 已修
severity: P2
opened: 2026-12-22
---

# BUG-955：timeLabel(NaN) 输出 NaN 时间串，feedbackItems 接收 NaN/Infinity 破坏排序

> 严重级别：P2（次要）｜发现：2026-12-22｜状态：已修（788941a1）｜授权：用户 2026-12-22「set up goal 静默自主推进，直到所有bug全部修复」｜审查：agent — 自查 + 全量 cultivation 152 passed 与 typecheck 绿
>
> **留痕**：commit 788941a1

## 症状
`timeLabel(NaN, Date.now())` 返回 `"NaN-NaN-NaN NaN:NaN"`；`feedbackItems` 接收 `updatedAt: NaN` / `Infinity`，破坏后续 `.sort((a, b) => b.updatedAt - a.updatedAt)` 传递性。

## 运行面
lib（``（L）；`cultivation-feedback.ts:33,64`）

## 复现
```sh
pnpm exec tsx runtime/tmp/round5/verify-batch5.ts
# 输出：A12 timeLabel(NaN): NaN-NaN-NaN NaN:NaN
# 输出：A12 feedbackItems(NaN): [ { messageId: 'm1', rating: 'positive', updatedAt: NaN } ]
```

## 根因与证据
BUG-335 修复 `timeParts`（第 392 行）时漏掉 `timeLabel`（第 278 行）；`feedbackItems` 第 33 行仅检查 `typeof item.updatedAt === "number"`，漏掉 `Number.isFinite`。

## 失败类与同类排查
代数与边界不变量（RE-31 Ch.03）。

## 修复方案与范围
`timeLabel` 与 `feedbackItems` 均补 `Number.isFinite` 守卫（非法时间戳安全回退或丢弃）。

## 已修判定
`timeLabel(NaN, ...)` 不返回 `NaN`；`feedbackItems` 过滤非有限 `updatedAt`。

## 修复证据

- 改动面：`packages/company-pack/src/lib/cultivation/cultivation-record.ts`、`packages/company-pack/src/lib/cultivation/cultivation-feedback.ts`
- 红：修复前 `pnpm exec vitest run tests/lib/cultivation/cultivation-record-time.spec.ts` BUG-955 输出 NaN
- 绿：补 Number.isFinite 守卫后 `pnpm exec vitest run tests/lib/cultivation/cultivation-record-time.spec.ts` 绿
- 提交：commit 788941a1
