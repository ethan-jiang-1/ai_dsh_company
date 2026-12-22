---
status: 已修
severity: P1
opened: 2026-12-22
---
# BUG-927：R5 凭据 taint 在「含任意局部声明的 block」内整段失效——`shadowed.size === 0` 的全局闸

> 严重级别：P1（重要）｜发现：2026-12-22｜状态：已修｜授权：用户 2026-12-22「静默自主推进，直到所有bug全部解决」
>
> **留痕**：commit 3afdfbfd47ae78c851a46a99d3c17c8155ba94b8

## 症状
`collectScopeCredVars` 的 block 分支把块内**所有**变量声明名收进 `innerShadowed`（不管是否遮蔽外层），随后 `visitLocal` 用 `shadowed.size === 0` 当「是否给变量初始化式打凭据污点」的全局前置条件。于是把路径拼进 `if (home) { ... }` 块里、块外再 `readFileSync(p)`，门禁零违规；不做 `if` 块的同一三行代码会命中。影响面同 BUG-926。

## 运行面
`tooling`（`checks/lib/company-static-audit.ts:2836-2842` 的 block shadow 收集、`:2844-2847` 的 `shadowed.size === 0` 闸）。

## 复现
```sh
pnpm exec tsx runtime/tmp/round4/w1-probe2.ts
```
实跑输出：
```text
=== control: no block (taint propagates) ===
[ { "rule": "R5:no-raw-credentials-parse", "line": 6, ... } ]

=== block-local var kills taint (shadowed.size===0 guard) ===
[]
```

## 根因与证据
- 被测代码：
  ```ts
  import { readFileSync } from 'node:fs'
  export function readKey(home: string) {
    let p = ''
    if (home) {
      const suffix = '.credentials.yaml'
      const full = home + '/' + suffix
      p = full
    }
    return readFileSync(p, 'utf8')
  }
  ```
- 根因：`checks/lib/company-static-audit.ts:2836-2842` 把块内 `VariableStatement` 的所有标识符声明名塞进 `innerShadowed` → `shadowed.size !== 0` 恒成立 → `:2844-2847` 的 `shadowed.size === 0 && ts.isVariableDeclaration(...)` 分支整段跳过；`p = full` 的 `checkExpr` 虽执行，但 `full` 从未进 `vars`，污点链断。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#12` 与 `#2`（门禁自身）。
- 同类排查：任何 block（`if`/`for`/`try`/裸块）里只要有任意 `const x = 1`，该块内新声明的凭据路径变量就不再被追踪；嵌套 block 层层扩大。同根因 = `collectScopeCredVars` 的 shadow 集合粒度。

## 修复方案与范围
- 根因方向（未修）：shadow 判断按「这个被赋值的名字是否真被内层声明遮蔽」逐名判断，而不是拿整个 `shadowed` 是否为空当全局闸；补 block-local 负例。
- 材料和授权：本轮只报不修，未动生产代码；材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）**是**。

## 已修判定
- block 内声明后缀/路径（不管块里还有没有别的变量）后读取 `.credentials.yaml` 仍报 R5 违规（与无 block control 同）。

## 修复证据

- 改动面：`checks/lib/company-static-audit.ts`、`tests/tools/company-static-audit.spec.ts`
- 红：修复前 `pnpm exec vitest run tests/tools/company-static-audit.spec.ts` → 4 failed / 30 passed——BUG-927 的 block-local fixture 0 违规
- 绿：修后同一命令 `pnpm exec vitest run tests/tools/company-static-audit.spec.ts` → 34 passed（含 BUG-926..929 四组守卫）
- 提交：commit 3afdfbfd47ae78c851a46a99d3c17c8155ba94b8
