---
status: 调查中
severity: P1
opened: 2026-12-23
---

# BUG-1068：deliverables-catalog.ts parseMeta 改用有损 yamlScalar 导致截断 # 与清空带尾随文本的引号值

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：调查中
>
> 来源：第七轮只报不修，详见 [研究题名页](../research/bug-hunt-round7/README.md)

## 症状
B9（`c207605c`）在 `parseMeta` 中将原样 `String(match[2]).trim()` 改为 `yamlScalar(...)`，静默把 `Phase #1 release` 截断为 `Phase`，把 `"hello" trailing` 清空为 `''` 且丢弃错误原因。

## 运行面
lib（deliverables）

## 复现
```sh
node --import tsx/esm -e "
import { parseMeta } from './packages/company-pack/src/lib/deliverables/deliverables-catalog.ts';
console.log(Object.fromEntries(parseMeta('summary: Phase #1 release\ntitle: C# SDK\nquoted: "hello" trailing').fields));"
# 实测输出：{ summary: 'Phase', title: 'C# SDK', quoted: '' }
```

## 根因与证据
`packages/company-pack/src/lib/deliverables/deliverables-catalog.ts:104` 调用有损 `yamlScalar()` 丢弃了 `yamlScalarOrProblem()` 的错误码。

## 失败类与同类排查
有损解析回归（B9，RE-51 Ch.03 / RE-31 Ch.05）。（[failure classes](../../tests/failure-classes.md)）。

## 修复方案与范围
使用 `yamlScalarOrProblem()` 将非法引号/尾随文本显式作为 problem 上报，并明确自由文本 `#` 语义（与 `charter-docs.ts` / `requirements-check.ts` 对齐）。

## 已修判定
带 ` #1` 或带尾随字符引号的 `meta.md` 不再静默截断或置空。
