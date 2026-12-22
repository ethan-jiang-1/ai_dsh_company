---
status: 已修
severity: P1
opened: 2026-12-22
---
# BUG-926：R5 凭据门禁只按源码标识符名识别 fs 读调用——`readFileSync as rf` 别名零违规

> 严重级别：P1（重要）｜发现：2026-12-22｜状态：已修｜授权：用户 2026-12-22「静默自主推进，直到所有bug全部解决」
>
> **留痕**：commit 3afdfbfd47ae78c851a46a99d3c17c8155ba94b8

## 症状
`6d18e51c` 新增的 `R5:no-raw-credentials-parse`（`checks/lib/company-static-audit.ts`）宣称把 `.credentials.yaml` 的读取收口到唯一 owner `tools/lib/dev/rotate-seats.ts` 的两个 helper，但 `callNameOf()` 只取调用点源码的 identifier 文本、不做符号/import 绑定解析：`import { readFileSync as rf } from 'node:fs'; rf('/tmp/.credentials.yaml','utf8')` 与 `const read = fs.readFileSync; read(...)` 都是 0 违规；同文件不别名（`readFileSync(...)`）报 1 条 R5。扫描面覆盖 `packages/ tools/ checks/ probes/`，该规则是 BUG-881/BUG-920 凭据泄漏面在 lint 侧的唯一机械门。

## 运行面
`tooling`（`checks/lib/company-static-audit.ts:2723-2732` 的 `callNameOf`/`isFsReadCall`；`CREDENTIALS_FS_READ_CALLEES` 名单 `:2664-2670`）。

## 复现
```sh
pnpm exec tsx runtime/tmp/round4/w1-probe.ts
```
实跑输出：
```text
=== R5 control (plain import + literal) ===
[ { "rule": "R5:no-raw-credentials-parse", "file": "tools/dev/x.ts", "line": 3, ... } ]

=== R5 aliased import (readFileSync as rf) ===
[]

=== R5 alias const read = fs.readFileSync ===
[]
```

## 根因与证据
- `checks/lib/company-static-audit.ts:2723-2732`：
  ```ts
  function callNameOf(call: ts.CallExpression): string | null {
    if (ts.isIdentifier(call.expression)) return call.expression.text
    if (ts.isPropertyAccessExpression(call.expression)) return call.expression.name.text
    return null
  }
  function isFsReadCall(call: ts.CallExpression): boolean {
    const name = callNameOf(call)
    return name !== null && CREDENTIALS_FS_READ_CALLEES.has(name)
  }
  ```
  只比较源码文本名，没有 `checker.getSymbolAtLocation` / import 绑定解析。
- `:2664-2670` 的 `CREDENTIALS_FS_READ_CALLEES` 是 `readFileSync` / `readFile` / `readHostLocalText` / `readFileInsideState` / `readTextInside` 名字集合。
- 端到端门禁（同探针 `w1-probe3.ts`）在临时树同时放 control/alias/block 三文件：只报 control 文件一条，alias 文件零违规。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#12`（文档 / 生成物 / 契约）与 `#2`（门禁自身）。
- 同类排查：`const read = fs.readFileSync; read(...)`（已实跑 → `[]`）；`const { readFileSync: rf } = await import('node:fs')`；`const { readFileSync: rf } = fs`。同根因 = 仅按源码标识符名判断 fs 读调用。

## 修复方案与范围
- 根因方向（未修）：改为按符号/import 绑定解析（或按「路径含 `.credentials.yaml` 的文件读取」做数据流，而不是按名字集合），并补「别名 import 也必须被拦」的负例。
- 材料和授权：本轮只报不修，未动生产代码；材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）**是**。

## 已修判定
- 临时树里别名写法 `import { readFileSync as rf } from 'node:fs'` / `const read = fs.readFileSync` 的调用点被报 R5；同文件不别名的 control 仍报 1 条。

## 修复证据

- 改动面：`checks/lib/company-static-audit.ts`、`tests/tools/company-static-audit.spec.ts`
- 红：修复前 `pnpm exec vitest run tests/tools/company-static-audit.spec.ts` 4 failed / 30 passed——新增的 BUG-926 别名 fixture 0 违规（`readFileSync as rf` 与 `const read = fs.readFileSync`）
- 绿：修后同一命令 `pnpm exec vitest run tests/tools/company-static-audit.spec.ts` → 34 passed（含 BUG-926..929 四组守卫）
- 提交：commit 3afdfbfd47ae78c851a46a99d3c17c8155ba94b8
