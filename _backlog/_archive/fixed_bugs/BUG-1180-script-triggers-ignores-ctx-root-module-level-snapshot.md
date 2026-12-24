---
status: 已修
severity: P1
opened: 2026-12-24
---

# BUG-1180：`script-triggers` 忽略 `ctx.root`——模块级 `import.meta.url` 快照，空树仍报 `×19`

> 严重级别：P1（门禁判的不是被测树 + 0 扫描对象当通过）｜发现：2026-12-24｜状态：已修（51bfd98449ef6e6368d1545f49b4c46284794e1f）｜授权：用户 2026-12-24（先提交并授权分批修复全部第八轮缺陷卡，静默自主推进直至全部修复）｜审查：agent（独立盲审 51bfd984）— PASS（blocker 0；独立盲审后追加非阻断加固并通过测试）
>
> **留痕**：commit 51bfd98449ef6e6368d1545f49b4c46284794e1f
> 来源：第八轮（先只报不修后授权全修），详见 [研究题名页](../../research/bug-hunt-round8/README.md)

## 症状
`script-triggers` 在模块加载期用 `resolve(dirname(fileURLToPath(import.meta.url)), '../..')` 定根并立即 `inspectScripts(root)`，`run({ ok, fail })` 的签名里**没有 `root`**，也没有 `scanned > 0` 断言。实测：对一个零文件的临时根调用它，仍报 `script-triggers ×19` / `script-status ×141` / `script-port`——它核的是「门禁自己的安装树」，不是「被检对象」。同理 `tests/checks/` 里没有它的自测引用。

## 运行面
checks/gates（script-triggers）

## 复现
```sh
node --import tsx/esm -e "
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const { run } = await import('./checks/gates/script-triggers.ts')
const root = mkdtempSync(join(tmpdir(), 'r8-1180-'))
const out = []
run({ root, ok: (m) => out.push('OK ' + String(m).slice(0, 50)), fail: (n, d) => out.push('FAIL ' + n + ': ' + String(d).slice(0, 60)) })
console.log(out.join(' | '))"
sed -n '5,22p' checks/gates/script-triggers.ts
# 实测输出（零文件根）：
# OK script-triggers ×19（每个门禁/探针脚本头注自述「何时跑」） | OK script-status ×141（…） | OK script-port（…）
# （源码：const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..')；export const scriptInspection = inspectScripts(root)；export function run({ ok, fail }: GateContext)）
```

## 根因与证据
`checks/gates/script-triggers.ts:7`（模块级 `root`）、`:15`（模块加载期求值的 `scriptInspection`）、`:17`（`run` 签名无 `root`）、`:21`（`ok(×${triggerFiles.length})` 无零断言）。

## 失败类与同类排查
判据读错树 + 0 扫描对象当通过（[failure classes](../../../tests/failure-classes.md)）。同族：BUG-1171（11 道门禁空树假绿）。同类排查：其它在模块加载期求值、不吃 `ctx.root` 的门禁（`checks/gates/naming-contract.ts` 的 `defaultRoot`、`checks/gates/bare-path.ts` 的 `NOW_FILES`）。

## 修复方案与范围

实际落地（commit 51bfd98449ef6e6368d1545f49b4c46284794e1f）：run 内按 ctx.root 现场 inspectScripts(root)，移除模块级 scriptInspection 快照，0 脚本 fail-closed。


## 已修判定
对零文件根调用 `script-triggers` 不再返回 `ok(×19)`；被检树缺头注的脚本会让门禁 FAIL。

## 修复证据

- 改动面：`checks/gates/script-triggers.ts`、`tests/checks/meta-gate-fail-closed.test.ts`
- 红：修复前（未修改产品代码、仅加入带 BUG-1180 的回归测试）运行 `pnpm exec vitest run --config vitest.checks.config.ts tests/checks/meta-gate-fail-closed.test.ts` 实测非零退出（空临时根报 script-triggers ×19（读安装树快照））
- 绿：修复后运行同一条 `pnpm exec vitest run --config vitest.checks.config.ts tests/checks/meta-gate-fail-closed.test.ts` 实测通过（meta-gate-fail-closed.test.ts 全绿（空根 fail，植坏 bad-probe.ts 被点名））
- 提交：commit 51bfd98449ef6e6368d1545f49b4c46284794e1f
