---
status: 已修
severity: P1
opened: 2026-12-24
---

# BUG-1178：`refactor-drift-audit --hashes` 指纹退回标题只写 stderr、exit 0，stdout 产物与真指纹不可区分

> 严重级别：P1（判据可被未定位条目静默稀释）｜发现：2026-12-24｜状态：已修（eaf34fd06902a352d4a3d3895dd05e55e2f465cd）｜授权：用户 2026-12-24（先提交并授权分批修复全部第八轮缺陷卡，静默自主推进直至全部修复）｜审查：agent（独立盲审 eaf34fd0）— PASS（blocker 0；首轮 2 blocker 修复于 eaf34fd0 复核清零；主修复 b67fcfce）
>
> **留痕**：commit eaf34fd06902a352d4a3d3895dd05e55e2f465cd
> 来源：第八轮（先只报不修后授权全修），详见 [研究题名页](../../research/bug-hunt-round8/README.md)

## 症状
`--hashes` 在 `manifest.unresolvedCount > 0`（参数化 / 非字面量标题 / 读不到源码）时只 `console.error` 警告，随后无条件 `process.exit(0)`；文档工作流是 `… --hashes runtime/before.json > runtime/before.hashes`（stdout 重定向，stderr 警告不进产物）。实测：喂一份 source 文件不存在的 vitest JSON，stdout 产物 `/nonexistent/zz.spec.ts :: zz > dynamic title	700ce2008656a6e4` 与真测试体指纹**格式完全相同**，`--compare` 只打印「判别档：含指纹（未定位条目退回标题）」而不报条数，随后可 `ALL PASS`——「纯搬移零漂移」判据被未定位条目静默稀释。

## 运行面
checks/audit（refactor-drift-audit）＋ checks/lib（refactor-drift）

## 复现
```sh
node -e "require('fs').writeFileSync('runtime/tmp/r8-repro/drift-probe.json', JSON.stringify({ testResults: [{ name: '/nonexistent/zz.spec.ts', assertionResults: [{ fullName: 'zz > dynamic title', status: 'passed' }] }] }))"
node --import tsx/esm checks/audit/refactor-drift-audit.ts --hashes runtime/tmp/r8-repro/drift-probe.json; echo "exit=$?"
# 实测输出：
# /nonexistent/zz.spec.ts :: zz > dynamic title	700ce2008656a6e4      ← stdout 产物，与真指纹同格式
# exit=0
# [stderr] refactor-drift: 1/1 条测试体未定位（参数化/非字面量标题/读不到源码），退回标题指纹——这批不等于「测试体已证」
```

## 根因与证据
`checks/audit/refactor-drift-audit.ts:82-101`：`unresolvedCount > 0` 时只 `console.error`（`:87-96`），随后无条件 `process.exit(0)`（`:101`）；`:16-17` 的文档工作流把 stdout 当产物；`:135` 的 `--compare` 只打印判别档、不报未定位条数。头注自认「退回不是证明」，但退出码不执行。

## 失败类与同类排查
警告与判据走不同通道（stderr vs exit code）（[failure classes](../../../tests/failure-classes.md)）。同族：BUG-1179（`|| true` 吞判词）、BUG-1176（审计无执行通道）。同类排查：其它「降级 / 退回」路径的退出码（`checks/audit/flake-audit.ts` 的 warn、`checks/gates/*` 的 `warn()` 通道）。

## 修复方案与范围

实际落地（commit eaf34fd06902a352d4a3d3895dd05e55e2f465cd）：exitOnUnknownFlags 增 booleanFlags --allow-unresolved 并补 exitOnHelp/USAGE；--hashes 有未定位条目且未显式 --allow-unresolved 时不再向 stdout 写退回指纹、stderr 报错 exit 1；仅 --allow-unresolved 时输出并 exit 0。


## 已修判定
存在未定位条目时 `refactor-drift-audit --hashes` exit 非零，或产物与 `--compare` 明确区分退回指纹并在条数 > 0 时阻断。

## 修复证据

- 改动面：`checks/audit/refactor-drift-audit.ts`、`tests/checks/audit-scripts.test.ts`
- 红：修复前（未修改产品代码、仅加入带 BUG-1178 的回归测试）运行 `pnpm exec vitest run --config vitest.checks.config.ts tests/checks/audit-scripts.test.ts` 实测非零退出（refactor-drift --hashes 遇未定位条目仅 stderr 警告并 exit 0，stdout 仍输出退回标题指纹）
- 绿：修复后运行同一条 `pnpm exec vitest run --config vitest.checks.config.ts tests/checks/audit-scripts.test.ts` 实测通过（audit-scripts.test.ts 全绿（未定位默认非零退出、--allow-unresolved 放行、stdout 为空））
- 提交：commit eaf34fd06902a352d4a3d3895dd05e55e2f465cd
