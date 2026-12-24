---
status: 已修
severity: P1
opened: 2026-12-24
---

# BUG-1175：static-audit 豁免治理只覆盖 15/335 条——7 张棘轮图与 `no-unknown-casts-baseline.json` 零 reason / expiresAt / approver

> 严重级别：P1（豁免治理覆盖不全）｜发现：2026-12-24｜状态：已修（eaf34fd06902a352d4a3d3895dd05e55e2f465cd）｜授权：用户 2026-12-24（先提交并授权分批修复全部第八轮缺陷卡，静默自主推进直至全部修复）｜审查：agent（独立盲审 eaf34fd0）— PASS（blocker 0；首轮 2 blocker 修复于 eaf34fd0 复核清零；主修复 b67fcfce）
>
> **留痕**：commit eaf34fd06902a352d4a3d3895dd05e55e2f465cd
> 来源：第八轮（先只报不修后授权全修），详见 [研究题名页](../../research/bug-hunt-round8/README.md)

## 症状
HEAD 提交声称「统一 `validateExemptionRecord`（无条件 fail-closed 的过期 / 审批人检查）覆盖 `coverage-baseline.json`、`js-mjs-allowlist.json` 与全部 5 张 `static-audit-baselines.json` allowlist」。实际只覆盖受治子集：`governedAllowlistFiles` = 5 张 allowlist（hostDirectFs 3 + hostRawFsMutator 11 + frozenHeaderRead 0 + clientRawSlotRegister 0 + clientTopLevelCollection 1 = 15 条），与 `allowlistMeta` 的 15 条一一对应。**未受治的 7 张棘轮图**（`srcAsUnknownAs` 30 / `srcRecordUnknown` 25 / `testAsNever` 87 / `testAsUnknownAs` 49 / `srcSilentCatchReturn` 33 / `srcUnfilteredFallbackCatch` 56 / `srcFailOpenUndefined` 31 = 311 条）零元数据；`checks/lib/no-unknown-casts-baseline.json`（83 个文件键、约 200 个 cast 指纹）结构里根本没有 metadata 字段，`validateExemptionRecord` 从未被调用。合计受治豁免 ≈ 24 / 约 335。

## 运行面
checks/lib（company-static-audit / coverage-baseline / static-audit-baselines.json / no-unknown-casts-baseline.json）

## 复现
```sh
node -e "
const b = require('./checks/lib/static-audit-baselines.json');
console.log('allowlistMeta entries:', Object.keys(b.allowlistMeta ?? {}).length);
const maps = ['srcAsUnknownAs','srcRecordUnknown','testAsNever','testAsUnknownAs','srcSilentCatchReturn','srcUnfilteredFallbackCatch','srcFailOpenUndefined'];
console.log('ratchet maps:', maps.map(k => k + '=' + Object.keys(b[k] ?? {}).length).join(' '));
const c = require('./checks/lib/no-unknown-casts-baseline.json');
console.log('no-unknown-casts keys:', Object.keys(c).length, '| has metadata field:', Object.keys(c).some(k => /meta|reason|expires|approv/i.test(k)));
"
grep -rn "validateExemptionRecord" --include='*.ts' checks tools | grep -v node_modules
# 实测输出：
# allowlistMeta entries: 15
# ratchet maps: srcAsUnknownAs=30 srcRecordUnknown=25 testAsNever=87 testAsUnknownAs=49 srcSilentCatchReturn=33 srcUnfilteredFallbackCatch=56 srcFailOpenUndefined=31
# no-unknown-casts keys: 83 | has metadata field: false
# checks/lib/coverage-baseline.ts:344 / checks/gates/naming-contract.ts:99 / checks/lib/company-static-audit.ts:2306   ← 只有 3 个调用点
```

## 根因与证据
`checks/lib/company-static-audit.ts:2295-2312`：`shouldCheckAllowlistMeta` 只对 `governedAllowlistFiles`（5 张 allowlist）调 `validateExemptionRecord`；7 张逐文件棘轮图语义上同样是豁免（R3 类型逃逸、R4 静默 catch / fail-open），但没有纳入；`checks/lib/no-unknown-casts-baseline.json` 无 metadata 结构。

## 失败类与同类排查
豁免治理覆盖不全（[failure classes](../../../tests/failure-classes.md)）。同族：BUG-1117（static-audit R4/R5 trivial bypasses）、BUG-1171（元测试硬编码）。同类排查：其它棘轮基线（`checks/lib/coverage-baseline.json` 的 `exemptions`、`checks/gates/lib/link-debt.json`、`checks/gates/lib/js-mjs-allowlist.json`）。

## 修复方案与范围

实际落地（commit eaf34fd06902a352d4a3d3895dd05e55e2f465cd）：no-unknown-casts 83 文件补 unknownCastExemptionMeta、7 张数值棘轮图 311 条补 ratchetExemptionMeta（reason/approver/expiresAt），runStaticAudit 默认路径逐条 validateExemptionRecord + 双向键集（缺/过期/陈旧多键）报 R3:no-unknown-casts-meta 与 R5:ratchet-metadata；pruneStaticAuditBaselinesFile 同步剪 ratchetExemptionMeta 失效键；--prune 不再跨文件写元数据，报错文案明确需人工删陈旧键。


## 已修判定
全部豁免条目（含 7 张棘轮图与 cast 基线）都有 reason / approver / expiresAt 且过期即红；受治条目数与基线条目数一致。

## 修复证据

- 改动面：`checks/lib/company-static-audit.ts`、`checks/lib/static-audit-baselines.json`、`tests/tools/company-static-audit.spec.ts`
- 红：修复前（未修改产品代码、仅加入带 BUG-1175 的回归测试）运行 `pnpm exec vitest run tests/tools/company-static-audit.spec.ts` 实测非零退出（no-unknown-casts 基线 83 文件与 7 张数值棘轮图 311 条豁免零 reason/approver/expiresAt，过期不红）
- 绿：修复后运行同一条 `pnpm exec vitest run tests/tools/company-static-audit.spec.ts` 实测通过（company-static-audit.spec.ts 全绿（缺/过期/多键负例 + 真实基线 83 键与 311 键一致断言））
- 提交：commit eaf34fd06902a352d4a3d3895dd05e55e2f465cd
