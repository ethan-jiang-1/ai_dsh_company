---
status: 已修
severity: P1
opened: 2026-12-24
---

# BUG-1170：`coverage-ratchet --bootstrap` 无「基线已存在」守卫，把 597 处真回退变成 PASS / exit 0

> 严重级别：P1（一条 flag 旁路棘轮）｜发现：2026-12-24｜状态：已修（63de1b9461b7b124e2be5127430eff9ef0a11354）｜授权：用户 2026-12-24（先提交并授权分批修复全部第八轮缺陷卡，静默自主推进直至全部修复）｜审查：agent（独立盲审 63de1b94）— PASS（blocker 0；首轮 2 个 blocker 已修复复验清零）
>
> **留痕**：commit 63de1b9461b7b124e2be5127430eff9ef0a11354
> 来源：第八轮（先只报不修后授权全修），详见 [研究题名页](../../research/bug-hunt-round8/README.md)

## 症状
`--bootstrap` 无条件清空红项（`{ violations: [], notes: [] }`），且不检查 `coverage-baseline.json` 是否已存在。实测：造一份「每个文件比基线低 5 个点」的摘要，不带 `--bootstrap` 时 `597 FAILURE(S)`、exit 1；带 `--bootstrap` 时 `PASS（302 文件…）`、exit 0。头注只说「首轮建基线」，但没有任何机械面阻止在已有基线的仓里使用。

## 运行面
checks/audit（coverage-ratchet）＋ checks/lib（coverage-baseline）

## 复现
```sh
node --import tsx/esm -e "
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
const root = process.cwd()
const b = JSON.parse(readFileSync('checks/lib/coverage-baseline.json','utf8'))
const s = { total: { statements: { pct: 100 }, branches: { pct: 100 } } }
for (const [f, m] of Object.entries(b.files ?? {})) s[root + '/' + f] = { statements: { pct: Math.max(0, m.statements - 5) }, branches: { pct: Math.max(0, m.branches - 5) } }
mkdirSync('runtime/tmp/r8-repro', { recursive: true })
writeFileSync('runtime/tmp/r8-repro/fake-summary-minus5.json', JSON.stringify(s))"
node --import tsx/esm checks/audit/coverage-ratchet.ts --summary runtime/tmp/r8-repro/fake-summary-minus5.json 2>&1 | tail -2
node --import tsx/esm checks/audit/coverage-ratchet.ts --summary runtime/tmp/r8-repro/fake-summary-minus5.json --bootstrap; echo "exit=$?"
# 实测输出：
# coverage-ratchet: 597 FAILURE(S)（基线与判据 = checks/lib/coverage-baseline.ts…）
# coverage-ratchet: --bootstrap（首轮建基线；新文件下限从下一次起生效）
# coverage-ratchet: PASS（302 文件；基线 2026-12-08；豁免 4 条）
# exit=0
```

## 根因与证据
`checks/audit/coverage-ratchet.ts:218-219`：`const { violations, notes } = bootstrap ? { violations: [], notes: [] } : compareCoverage(...)`；`:243-247` 随后打印 PASS、exit 0。补充（正面）：`--bootstrap --update` 不会降地板（`checks/lib/coverage-baseline.ts:385-393` 的 `nextBaseline` 用 `Math.max(previous, value)`），所以这是「假绿」而非「洗地板」。

## 失败类与同类排查
flag 静默关闭检查（[failure classes](../../../tests/failure-classes.md)）。同族：BUG-1169（`--summary` 无出处校验）。同类排查：其它「首轮 / 一次性」开关（archive-cache.ts（已随 BUG-1133 修复删除） 的缓存、`tools/repo/backlog-gc.ts --apply`、`tools/lib/release/pin-transaction.ts` 的 bootstrap 分支）。

## 修复方案与范围

实际落地（commit 63de1b9461b7b124e2be5127430eff9ef0a11354）：读取基线提前到测试执行前，coverage-baseline.json 已有非空 files 时 --bootstrap 直接 exit 1 拒绝执行。


## 已修判定
已有基线的仓里 `--bootstrap` 不再把真回退判成 PASS（要么拒绝执行，要么仍报 violations）。

## 修复证据

- 改动面：`checks/audit/coverage-ratchet.ts`、`tests/checks/audit-scripts.test.ts`
- 红：修复前（未修改产品代码、仅加入带 BUG-1170 的回归测试）运行 `pnpm exec vitest run --config vitest.checks.config.ts tests/checks/audit-scripts.test.ts` 实测非零退出（非空基线下 --bootstrap 将 597 处回退清空并打印 PASS exit 0）
- 绿：修复后运行同一条 `pnpm exec vitest run --config vitest.checks.config.ts tests/checks/audit-scripts.test.ts` 实测通过（5/5 passed（盲审假 pnpm shim 验证 --bootstrap 在 0 次测试前 exit 1））
- 提交：commit 63de1b9461b7b124e2be5127430eff9ef0a11354
