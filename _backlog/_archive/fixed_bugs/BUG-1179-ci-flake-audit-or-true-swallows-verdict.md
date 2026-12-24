---
status: 已修
severity: P1
opened: 2026-12-24
---

# BUG-1179：`ci.yml` 两处 `flake-audit … || true` 丢弃审计判词——「全跳」vitest 套件实测 exit 0

> 严重级别：P1（唯一 fail-closed 判据在唯一执行它的 CI 里被降级为纯报告）｜发现：2026-12-24｜状态：已修（b67fcfce029686a0b126de8bdff61ef356be61ac）｜授权：用户 2026-12-24（先提交并授权分批修复全部第八轮缺陷卡，静默自主推进直至全部修复）｜审查：agent（独立盲审 eaf34fd0）— PASS（blocker 0；首轮 2 blocker 修复于 eaf34fd0 复核清零；主修复 b67fcfce）
>
> **留痕**：commit b67fcfce029686a0b126de8bdff61ef356be61ac
> 来源：第八轮（先只报不修后授权全修），详见 [研究题名页](../../research/bug-hunt-round8/README.md)

## 症状
`flake-audit` 的 fail-closed 判据（0 executed / disallowed skip·todo）在唯一执行它的 CI 里被 `|| true` 吞掉：`.github/workflows/ci.yml` 两处 `pnpm exec tsx checks/audit/flake-audit.ts --summarize … || true`，紧接着的 `if [ "$checks_status" -ne 0 ]` 只用 vitest 自己的退出码。实测：全跳套件 vitest 自己 exit 0（`numPassedTests=0 numPendingTests=2 success=true`），`flake-audit` 判红 exit 1，按 CI 的写法接上后 step-exit=0。

## 运行面
.github/workflows（ci.yml）＋ checks/audit（flake-audit）＋ checks/lib（flake-report）

## 复现
```sh
node -e "require('fs').writeFileSync('runtime/tmp/r8-repro/allskip-report.json', JSON.stringify({ success: true, numPassedTests: 0, numFailedTests: 0, numPendingTests: 2, numTodoTests: 0, testResults: [{ name: process.cwd() + '/tests/zz.spec.ts', startTime: 0, endTime: 1, assertionResults: [{ fullName: 'a', status: 'pending' }, { fullName: 'b', status: 'pending' }] }] }))"
node --import tsx/esm checks/audit/flake-audit.ts --summarize runtime/tmp/r8-repro/allskip-report.json; echo "flake-audit-exit=$?"
bash -c 'node --import tsx/esm checks/audit/flake-audit.ts --summarize runtime/tmp/r8-repro/allskip-report.json || true; echo "step-exit=$?"' 2>&1 | tail -2
grep -n "flake-audit" .github/workflows/ci.yml
# 实测输出：
# flake-audit: 0 test cases executed (skipped=2, todo=0) — empty test run cannot pass
# flake-audit: disallowed skipped/todo tests detected (skipped=2, todo=0)
# flake-audit-exit=1
# step-exit=0                     ← CI 的写法把判词吞掉
# .github/workflows/ci.yml:94 与 :144 两处 `… --summary-file "$GITHUB_STEP_SUMMARY" || true`
```

## 根因与证据
`.github/workflows/ci.yml:94`、`:144`（`|| true`）+ `:95`、`:145`（只用 vitest 退出码）。诚实的边界：`tests/repo/budget/skip-budget.spec.ts` 是 token 声明守卫（要求违规集精确等于 2 个登记文件），全跳在非 docs-only 全量道会被它抓到，但它只在 `pnpm coverage:ratchet` 的全量 vitest 里跑，docs-only 道不含它；`|| true` 拆掉的是独立第二道防线。

## 失败类与同类排查
会 exit 1 的判据被 `|| true` 吞掉（[failure classes](../../../tests/failure-classes.md)）。同族：BUG-1178（stderr 警告 + exit 0）、BUG-1171（空集假绿）。同类排查：CI 里其它 `|| true` / `continue-on-error`（`docker-smoke.yml`、`drift-eval.yml`、`fresh-clone.yml`）。

## 修复方案与范围

实际落地（commit b67fcfce029686a0b126de8bdff61ef356be61ac）：ci.yml 两处 flake-audit 改为 flake_status=0 + || flake_status=$?，在 checks_status 判断后加 if [ "$flake_status" -ne 0 ]; then exit "$flake_status"; fi，不再吞退出码。


## 已修判定
全跳 / 含未登记 skip 的 vitest 报告在 CI 里会让 step 失败，而不是只写 summary。

## 修复证据

- 改动面：`.github/workflows/ci.yml`、`tests/repo/release/ci-cache-hygiene.spec.ts`
- 红：修复前（未修改产品代码、仅加入带 BUG-1179 的回归测试）运行 `pnpm exec vitest run tests/repo/release/ci-cache-hygiene.spec.ts tests/ui/ui-expected.spec.ts` 实测非零退出（ci.yml 两处 flake-audit 后接 || true 吞掉退出码，flake 判定失败仍绿）
- 绿：修复后运行同一条 `pnpm exec vitest run tests/repo/release/ci-cache-hygiene.spec.ts tests/ui/ui-expected.spec.ts` 实测通过（ci-cache-hygiene.spec.ts 全绿（断言 flake_status=$? 与独立 if 传播））
- 提交：commit b67fcfce029686a0b126de8bdff61ef356be61ac
