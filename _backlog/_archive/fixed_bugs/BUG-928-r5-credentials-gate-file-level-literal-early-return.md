---
status: 已修
severity: P1
opened: 2026-12-22
---
# BUG-928：R5 凭据门禁的文件级早退：源码里没有完整 `.credentials.yaml` 字面量就整文件 `return []`——拼接/helper 绕过

> 严重级别：P1（重要）｜发现：2026-12-22｜状态：已修｜授权：用户 2026-12-22「静默自主推进，直到所有bug全部解决」
>
> **留痕**：commit 3afdfbfd47ae78c851a46a99d3c17c8155ba94b8

## 症状
`findRawCredentialsParseViolations` 开头要求源码文本里包含字面 `.credentials.yaml` 或 `CREDENTIALS_FILE`，否则整文件不分析。把字面量拆开（`.credentials` + `.yaml`、数组 join）或从别处 import 一个返回路径的 helper（本文件不含字面量）、门禁零违规；这是门禁唯一的路径信号，不是快路径。

## 运行面
`tooling`（`checks/lib/company-static-audit.ts:2879`；常量 `:2657-2658`）。

## 复现
```sh
pnpm exec tsx runtime/tmp/round4/w1-probe.ts
```
实跑输出：
```text
=== R5 concatenated path signal ===
[]
=== R5 imported path helper (no literal in file) ===
[]
```

## 根因与证据
- `checks/lib/company-static-audit.ts:2879`：
  ```ts
  if (!text.includes(CREDENTIALS_FILE_MARKER) && !text.includes(CREDENTIALS_FILE_CONST_NAME)) return []
  ```
  `CREDENTIALS_FILE_MARKER = '.credentials.yaml'`、`CREDENTIALS_FILE_CONST_NAME = 'CREDENTIALS_FILE'`。
- 被测代码（w1-probe.ts）：
  ```ts
  import { readFileSync } from 'node:fs'
  const CRED = '.credentials' + '.yaml'
  export function readKey(home: string) { return readFileSync(home + '/' + CRED, 'utf8') }
  ```
  以及 import 一个只含字面量、自己并不读文件的 `credentialsPath()` helper → 0 违规。
- 同文件另有 control（直接字面量）报 1 条，证明分析器在跑。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#12` 与 `#2`（门禁自身）。
- 同类排查：`const f = '.credentials' + '.yaml'`；`['.credentials','yaml'].join('.')`；`` `${home}/.credentials.${ext}` ``（ext 变量）；import `credentialPath()` helper；`path.join(home, '.credentials' + '.yaml')`。同根因 = 早退判据要求完整字面量。

## 修复方案与范围
- 根因方向（未修）：去掉「无字面量就整文件不分析」的前置；或对常量拼接/import helper 求值兑路径。补「拼接 + helper」负例。
- 材料和授权：本轮只报不修，未动生产代码；材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）**是**。

## 已修判定
- 上述拼接与 import-helper 两种写法都能被报 R5（至少能进入人工 review 失败），而 control 保持 1 条。

## 修复证据

- 改动面：`checks/lib/company-static-audit.ts`、`tests/tools/company-static-audit.spec.ts`
- 红：修复前 `pnpm exec vitest run tests/tools/company-static-audit.spec.ts` → 4 failed / 30 passed——BUG-928 的拼接 fixture 0 违规
- 绿：修后同一命令 `pnpm exec vitest run tests/tools/company-static-audit.spec.ts` → 34 passed（含 BUG-926..929 四组守卫）
- 提交：commit 3afdfbfd47ae78c851a46a99d3c17c8155ba94b8
