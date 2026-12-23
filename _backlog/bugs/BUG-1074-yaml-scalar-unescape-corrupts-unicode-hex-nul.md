---
status: 调查中
severity: P1
opened: 2026-12-23
---

# BUG-1074：yaml-scalar.ts unescapeQuotedScalar 静默将 \uXXXX / \xXX / \0 剥除反斜杠且 problem 为 null

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：调查中
>
> 来源：第七轮只报不修，详见 [研究题名页](../research/bug-hunt-round7/README.md)

## 症状
B10（`e56d8e91` / `BUG-1041`）在双引号反转义里仅映射 `\n`/`\t`/`\r`，其余所有转义直接剥去反斜杠输出字面字符，导致 `"\u0041"` 被静默破坏为 `u0041`、`"\x41"` 变为 `x41`、`"\0"` 变为 `0` 且 `problem: null`。

## 运行面
lib（docs / yaml-scalar）

## 复现
```sh
node --import tsx/esm -e "
import { yamlScalarOrProblem } from './packages/company-pack/src/lib/docs/yaml-scalar.ts';
console.log(yamlScalarOrProblem('"\\u0041"'), yamlScalarOrProblem('"\\x41"'), yamlScalarOrProblem('"\\0"'));"
# 实测输出：{ value: 'u0041', problem: null } { value: 'x41', problem: null } { value: '0', problem: null }
```

## 根因与证据
`packages/company-pack/src/lib/docs/yaml-scalar.ts:28-42` 未实现 YAML 规范的 `\u`/`\U`/`\x`/`\0` 或对其 fail-closed 报 `problem`。

## 失败类与同类排查
静默数据破坏 / 双解析分裂（B10，RE-31 Ch.02）。（[failure classes](../../tests/failure-classes.md)）。

## 修复方案与范围
复用 `js-yaml` 解析双引号标量，或对未支持的转义序列返回明确 `problem`（绝不静默丢反斜杠）。

## 已修判定
`\u0041`/`\x41`/`\0` 要么正确解码，要么返回非空 `problem`。
