---
status: 调查中
severity: P0
opened: 2026-12-24
---

# BUG-1141：`company-root-carriers` 只认静态 import 的 fs 绑定 → `createRequire` / 动态 `import()` 写盘逃逸「未登记公司盘写入口」

> 严重级别：P0（阻断）｜发现：2026-12-24｜状态：调查中
>
> 来源：第八轮只报不修，详见 [研究题名页](../research/bug-hunt-round8/README.md)

## 症状
`company-root-carriers` 是本仓自定的 P0 级门禁（BUG-144/147/148/149/150「写入口自拼 `.dsh-company` 绕过 company-root」的机械对账）。它的 fs 绑定收集器只从 `ts.isImportDeclaration` 取绑定，因此 `const fsp = createRequire(import.meta.url)('node:fs/promises')` 与 `const fsp = await import('node:fs/promises')`（含解构别名）三种写法下，`writeFile` / `rename` / `rm` / `mkdir` / `copyFile` / `open` 全部不被识别为写调用——语义等价的静态 import 立刻红。实测 6 个变体里 3 个逃逸。

## 运行面
checks/gates（company-root-carriers）＋ packages/company-pack/src/host

## 复现
```sh
mkdir -p runtime/tmp/r8-repro && cat > runtime/tmp/r8-repro/bug-1141.ts <<'EOF'
import { mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { run } from '../../../checks/gates/company-root-carriers.ts'
const root = join(process.cwd(), 'runtime/tmp/r8-repro/carriers-root')
rmSync(root, { recursive: true, force: true })
mkdirSync(join(root, 'packages/company-pack/src/host'), { recursive: true })
const variants: Array<[string, string]> = [
  ['static namespace', "import * as fsp from 'node:fs/promises'\nexport const w = (p: string, d: string) => fsp.writeFile(p, d)\n"],
  ['createRequire namespace', "import { createRequire } from 'node:module'\nconst fsp = createRequire(import.meta.url)('node:fs/promises')\nexport const w = (p: string, d: string) => fsp.writeFile(p, d)\n"],
  ['dynamic import namespace', "export const w = async (p: string, d: string) => { const fsp = await import('node:fs/promises'); return fsp.writeFile(p, d) }\n"],
  ['dynamic import destructured', "export const w = async (p: string, d: string) => { const { writeFile: wf } = await import('node:fs/promises'); return wf(p, d) }\n"],
]
for (const [label, code] of variants) {
  writeFileSync(join(root, 'packages/company-pack/src/host/probe-writer.ts'), code, 'utf8')
  const fails: string[] = []
  run({ root, ok: () => {}, fail: (_n: string, d: string) => { fails.push(d.slice(0, 60)) }, warn: () => {} })
  console.log(label, '→ detected:', fails.length > 0)
}
EOF
node --import tsx/esm runtime/tmp/r8-repro/bug-1141.ts
# 实测输出：
# static namespace → detected: true
# createRequire namespace → detected: false
# dynamic import namespace → detected: false
# dynamic import destructured → detected: false
```

## 根因与证据
`checks/gates/company-root-carriers.ts:197` 的绑定收集只遍历 `sf.statements` 里的 `ts.isImportDeclaration`；`:269-283` 的短名判定依赖 `fsAmbiguousAliases` / `isFsNamespaceExpr`，二者只由静态 import 填充；`collectDecl` 只处理 `VariableDeclaration` 的 `PropertyAccess` / `Identifier` / `ObjectBindingPattern` initializer，不处理 `require(...)` 与 `AwaitExpression(import(...))`。BUG-1113 的「已修判定」写「含 `as wf` 别名的未登记 `.dsh-company` 写入全部被检出」，与实现不符。

## 失败类与同类排查
门禁按语法形状 allowlist → 换等价写法即失明（[failure classes](../../tests/failure-classes.md)）。同类排查：门禁里其它「按 import 形状识别」的判据（`checks/gates/src-layering.ts`、`checks/gates/preset-row-deps.ts` 的动态 import 分支、`checks/lib/company-static-audit.ts` 的 `getBuiltinModule` 判据）。

## 修复方案与范围
绑定收集扩到 `createRequire(...)('node:fs*')`、`require('node:fs*')`、动态 `import('node:fs*')`（含 `await` 与解构别名），并对「无法静态判定」的形态 fail-closed（要求登记进 `checks/lib/carrier-registry.ts`）。

## 已修判定
上述四种写法里任一种未登记的公司盘写调用都让 `pnpm verify` 的 `company-root-carriers` FAIL。
