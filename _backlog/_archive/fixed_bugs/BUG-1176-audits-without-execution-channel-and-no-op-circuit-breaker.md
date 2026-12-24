---
status: 已修
severity: P1
opened: 2026-12-24
---

# BUG-1176：8 个审计脚本没有任何执行通道，`escape-rate-audit --max-circuit-breakers` 是空转加固

> 严重级别：P1（判官存在 ≠ 被执行）｜发现：2026-12-24｜状态：已修（eaf34fd06902a352d4a3d3895dd05e55e2f465cd）｜授权：用户 2026-12-24（先提交并授权分批修复全部第八轮缺陷卡，静默自主推进直至全部修复）｜审查：agent（独立盲审 eaf34fd0）— PASS（blocker 0；首轮 2 blocker 修复于 eaf34fd0 复核清零；主修复 b67fcfce）
>
> **留痕**：commit eaf34fd06902a352d4a3d3895dd05e55e2f465cd
> 来源：第八轮（先只报不修后授权全修），详见 [研究题名页](../../research/bug-hunt-round8/README.md)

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
判官存在 ≠ 被执行（[failure classes](../../../tests/failure-classes.md)）。同族：BUG-1135（`gate-wiring` 不查调用表）、BUG-1177（变异 lane 的 opt-in 开关无默认通道）。同类排查：`checks/lanes/*` 的登记（`tools/lib/core/asset-lanes.ts`）、`probes/**` 的执行通道。

## 修复方案与范围

实际落地（commit eaf34fd06902a352d4a3d3895dd05e55e2f465cd）：escape-ledger 新增未截断 circuitBreakerCount 并让 escape-rate-audit 用其判熔断（原 circuitBreakers 是 slice(0,10) Top-N，阈值≥10 永不触发）；默认阈值设为 30d 未截断实测基线 227（只降不升，--max-circuit-breakers 可覆盖）；package.json 补 8 个 audit:* 脚本并在 commands.md 登记（同步压缩正文保字节预算）；测试补目录派生接线守卫遍历 checks/audit/*.ts。


## 已修判定
每个 `checks/audit/*.ts` 都有可核验的执行通道或 `已耗` 标记；`escape-rate-audit` 默认运行在熔断超限时 exit 1。

## 修复证据

- 改动面：`checks/audit/escape-rate-audit.ts`、`tools/lib/repo/escape-ledger.ts`、`package.json`、`docs/reference/commands.md`、`tests/checks/audit-scripts.test.ts`
- 红：修复前（未修改产品代码、仅加入带 BUG-1176 的回归测试）运行 `pnpm exec vitest run --config vitest.checks.config.ts tests/checks/audit-scripts.test.ts` 实测非零退出（8 个审计脚本无 package.json 执行通道，escape-rate-audit 缺省不熔断且拿截断 Top-10 长度比阈值）
- 绿：修复后运行同一条 `pnpm exec vitest run --config vitest.checks.config.ts tests/checks/audit-scripts.test.ts` 实测通过（audit-scripts.test.ts 全绿（含默认阈值实测与目录派生接线守卫））
- 提交：commit eaf34fd06902a352d4a3d3895dd05e55e2f465cd
