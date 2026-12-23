---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1068：deliverables-catalog.ts parseMeta 改用有损 yamlScalar 导致截断 # 与清空带尾随文本的引号值

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（c3cb03ef）｜授权：用户 2026-12-23「按照这个repo修复bug的流程, 静默自主推进，遇到困难自行克服，直到所有bug全部解决」｜审查：agent（独立盲审 c331d47e）— 修复全部 4 处 blocker（deliverables-catalog 结构化字段保留 # 注释剥离并将 problems 接入 host/ledger/catalog 告警、duty-owner-answer 转折连词切分保留跨逗号主谓、yaml-scalar 拒绝孤立代理项 0xD800..0xDFFF 并强化精确解码测试、markdown-shape-core 映射键要求 :[	 ]|$ 且零缩进列表仅跟空值键或列表项）及 NIT 后复验通过
>
> **留痕**：commit c3cb03ef
> 来源：第七轮只报不修，详见 [研究题名页](../../research/bug-hunt-round7/README.md)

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
有损解析回归（B9，RE-51 Ch.03 / RE-31 Ch.05）。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
使用 `yamlScalarOrProblem()` 将非法引号/尾随文本显式作为 problem 上报，并明确自由文本 `#` 语义（与 `charter-docs.ts` / `requirements-check.ts` 对齐）。

## 已修判定
带 ` #1` 或带尾随字符引号的 `meta.md` 不再静默截断或置空。

## 修复证据

- 改动面：`packages/company-pack/src/lib/deliverables/deliverables-catalog.ts`、`packages/company-pack/src/host/ledger/catalog.ts`
- 红：修复前 `pnpm exec vitest run tests/lib/deliverables/deliverables-catalog.spec.ts tests/host/ledger/catalog.spec.ts` BUG-1068 parseMeta 截断自由文本 # 并清空非法引号值且丢弃错误
- 绿：修复后 `pnpm exec vitest run tests/lib/deliverables/deliverables-catalog.spec.ts tests/host/ledger/catalog.spec.ts` 自由文本字段保留未加引号 #，结构化/引号字段走 yamlScalarOrProblem 并透传 problems 到 catalog 告警
- 提交：commit c3cb03ef
