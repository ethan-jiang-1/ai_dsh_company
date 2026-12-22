---
status: 已修
severity: P1
opened: 2026-12-22
---

# BUG-978：vp-eng 防冒充守卫仅比对 vp-eng/vpeng，可通过别名/标点/前缀绕过

> 严重级别：P1（重要）｜发现：2026-12-22｜状态：已修（13ace731）｜授权：用户 2026-12-22「set up goal 静默自主推进，直到所有bug全部修复」｜审查：agent — 盲审子代理随后并行复核；143/143 + typecheck 绿
>
> **留痕**：commit 13ace731

## 症状
`vp-eng` 委派子代理时传 `name: "vp-engineering"`、`"vp-eng."`、`"研发总监"` 或 `"vp-eng-lead"`，均绕过防冒充守卫返回 `undefined`（放行）。

## 运行面
host（``（L））

## 复现
```sh
pnpm exec tsx runtime/tmp/round5/verify-batch6.ts
# 输出：
# E1 vp-engineering: undefined
# E1 vp-eng.: undefined
# E1 研发总监: undefined
# E1 vp-eng-lead: undefined
```

## 根因与证据
`canonicalRoleName` 已把上述输入映射回 `"vp-eng"`，但第 689 行条件放行了 `matchedRole === "vp-eng"` 且仅用 `exactKey === "vp-eng" || "vpeng"` 兜底，未剥离末尾 `.`/`。` 与别名。

## 失败类与同类排查
RES-REM / 守卫别名绕过（RE-31 Ch.07）。

## 修复方案与范围
与 `canonicalRoleName` 使用同一规范化判据，对归一化后命中 `"vp-eng"` 的名称全部拒绝（仅豁免合法工程worker名）。

## 已修判定
上述 4 种输入均返回拒绝字符串。

## 修复证据

- 改动面：`packages/company-pack/src/host/delegation/compliance-guards.ts`
- 红：修复前 `pnpm exec vitest run tests/host/delegation/compliance-guards.spec.ts` BUG-978 放行 vp-engineering/vp-eng./研发总监/vp-eng-lead
- 绿：归一化拒冒充并仅豁免纯数字工程分叉 vp-eng-1 后 `pnpm exec vitest run tests/host/delegation/compliance-guards.spec.ts` 绿
- 提交：commit 13ace731
