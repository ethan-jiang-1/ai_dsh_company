---
status: 调查中
severity: P1
opened: 2026-12-24
---

# BUG-1176：8 个审计脚本没有任何执行通道，`escape-rate-audit --max-circuit-breakers` 是空转加固

> 严重级别：P1（判官存在 ≠ 被执行）｜发现：2026-12-24｜状态：调查中
>
> 来源：第八轮只报不修，详见 [研究题名页](../research/bug-hunt-round8/README.md)

## 症状
`checks/AGENTS.md` §1 声明 `checks/audit/` 是「会拦人的裁决（judge）」，但 8 个审计脚本在 `package.json`、`.github/workflows`、`.githooks`、`checks/pre-push-surfaces.ts`、`tools/lib/core/asset-lanes.ts` 里零引用：5 个只在 `checks/README.md` 表格里被提到（`authorship-audit` / `deliverables-check` / `escape-rate-audit` / `journal-audit` / `tool-usage-audit`），3 个完全未接线（`quality-loop-audit` / `refactor-drift-audit` / `surface-matrix-audit`）。`escape-rate-audit` 只有传 `--max-circuit-breakers` 才会 `process.exit(1)`，缺省永远 exit 0——round 7 刚加的熔断加固因此在默认路径上是空转。`checks/gates/` 有 `gate-wiring` 守接线，`checks/audit/` 没有任何等价门禁。

## 运行面
checks/audit（8 个脚本）＋ package.json / CI / hooks / asset-lanes

## 复现
```sh
for f in checks/audit/*.ts; do n=$(basename "$f" .ts); hits=$(grep -rl "$n" package.json .github .githooks checks/pre-push-surfaces.ts tools/lib/core/asset-lanes.ts 2>/dev/null | tr '\n' ','); printf "%-30s %s\n" "$n" "${hits:-<UNWIRED>}"; done
sed -n '196,206p' checks/audit/escape-rate-audit.ts
# 实测输出（节选）：
# authorship-audit              checks/README.md,
# deliverables-check            checks/README.md,
# escape-rate-audit             checks/README.md,
# journal-audit                 checks/README.md,
# tool-usage-audit              checks/README.md,
# quality-loop-audit            <UNWIRED>
# refactor-drift-audit          <UNWIRED>
# surface-matrix-audit          <UNWIRED>
# （escape-rate-audit.ts:198  if (maxCircuitBreakers !== undefined && ledger.circuitBreakers.length > maxCircuitBreakers) { … process.exit(1) }  ← 缺省不触发）
```

## 根因与证据
`checks/audit/escape-rate-audit.ts:198-205`（只有显式传 flag 才 exit 1）；`checks/audit/` 没有接线守卫（对照 `checks/gates/gate-wiring.ts` 只守 `checks/gates/`）。`company-static-audit` 经 `pnpm lint`（`checks/audit/oxlint-check.ts --with-static-audit`）间接接线，不在本条范围。

## 失败类与同类排查
判官存在 ≠ 被执行（[failure classes](../../tests/failure-classes.md)）。同族：BUG-1135（`gate-wiring` 不查调用表）、BUG-1177（变异 lane 的 opt-in 开关无默认通道）。同类排查：`checks/lanes/*` 的登记（`tools/lib/core/asset-lanes.ts`）、`probes/**` 的执行通道。

## 修复方案与范围
给 `checks/audit/` 加接线守卫（每个审计要么登记进 `package.json` / CI / lane 注册表，要么标 `已耗`）；`escape-rate-audit` 默认熔断阈值改为非空（并允许 `--no-circuit-breaker` 显式关闭）。

## 已修判定
每个 `checks/audit/*.ts` 都有可核验的执行通道或 `已耗` 标记；`escape-rate-audit` 默认运行在熔断超限时 exit 1。
