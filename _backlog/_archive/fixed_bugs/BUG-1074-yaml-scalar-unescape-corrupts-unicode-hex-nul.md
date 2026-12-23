---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1074：yaml-scalar.ts unescapeQuotedScalar 静默将 \uXXXX / \xXX / \0 剥除反斜杠且 problem 为 null

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（c3cb03ef）｜授权：用户 2026-12-23「按照这个repo修复bug的流程, 静默自主推进，遇到困难自行克服，直到所有bug全部解决」｜审查：agent（独立盲审 c331d47e）— 修复全部 4 处 blocker（deliverables-catalog 结构化字段保留 # 注释剥离并将 problems 接入 host/ledger/catalog 告警、duty-owner-answer 转折连词切分保留跨逗号主谓、yaml-scalar 拒绝孤立代理项 0xD800..0xDFFF 并强化精确解码测试、markdown-shape-core 映射键要求 :[	 ]|$ 且零缩进列表仅跟空值键或列表项）及 NIT 后复验通过
>
> **留痕**：commit c3cb03ef
> 来源：第七轮只报不修，详见 [研究题名页](../../research/bug-hunt-round7/README.md)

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
静默数据破坏 / 双解析分裂（B10，RE-31 Ch.02）。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
复用 `js-yaml` 解析双引号标量，或对未支持的转义序列返回明确 `problem`（绝不静默丢反斜杠）。

## 已修判定
`\u0041`/`\x41`/`\0` 要么正确解码，要么返回非空 `problem`。

## 修复证据

- 改动面：`packages/company-pack/src/lib/docs/yaml-scalar.ts`
- 红：修复前 `pnpm exec vitest run tests/lib/docs/yaml-scalar.spec.ts` BUG-1074 unescapeQuotedScalar 静默剥除 \uXXXX/\xXX/\0 反斜杠
- 绿：修复后 `pnpm exec vitest run tests/lib/docs/yaml-scalar.spec.ts` 按 YAML 1.2 解码 \x/\u/\U 与简单转义，拒绝孤立代理项与非法转义报 invalid-escape
- 提交：commit c3cb03ef
