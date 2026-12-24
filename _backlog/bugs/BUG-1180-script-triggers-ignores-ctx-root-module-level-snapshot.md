---
status: 调查中
severity: P1
opened: 2026-12-24
---

# BUG-1180：`script-triggers` 忽略 `ctx.root`——模块级 `import.meta.url` 快照，空树仍报 `×19`

> 严重级别：P1（门禁判的不是被测树 + 0 扫描对象当通过）｜发现：2026-12-24｜状态：调查中
>
> 来源：第八轮只报不修，详见 [研究题名页](../research/bug-hunt-round8/README.md)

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
判据读错树 + 0 扫描对象当通过（[failure classes](../../tests/failure-classes.md)）。同族：BUG-1171（11 道门禁空树假绿）。同类排查：其它在模块加载期求值、不吃 `ctx.root` 的门禁（`checks/gates/naming-contract.ts` 的 `defaultRoot`、`checks/gates/bare-path.ts` 的 `NOW_FILES`）。

## 修复方案与范围
`run` 改为按 `ctx.root` 现场 `inspectScripts(root)`；`triggerFiles.length === 0` 时 fail-closed；补 `tests/checks/` 自测（注入异常头注 → 必须 FAIL）。

## 已修判定
对零文件根调用 `script-triggers` 不再返回 `ok(×19)`；被检树缺头注的脚本会让门禁 FAIL。
