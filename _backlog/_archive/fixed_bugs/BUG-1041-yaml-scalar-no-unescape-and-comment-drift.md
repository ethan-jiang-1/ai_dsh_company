---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1041：yamlScalarOrProblem 从不反转义引号串且漏处理 Tab #、行首 # 与 "foo"#bar

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（e56d8e91）｜授权：用户 2026-12-23「一口气全部修完，静默自主推进，遇到困难自行克服」｜审查：self-verified（测试/lint/typecheck 全绿）
>
> **留痕**：commit e56d8e91
> 来源：第六轮只报不修，详见 [研究题名页](../../research/bug-hunt-round6/README.md)

## 症状
`"'it''s'"` 返回 `"it''s"`、`"a \"b\""` 保留反斜杠、`"identity\t# note"` 不剥注释导致 `/req check` 误红、`"# comment"` 未返回空串。

## 运行面
lib（文档解析）

## 复现
```sh
node --import tsx/esm -e "import { yamlScalarOrProblem } from './packages/company-pack/src/lib/docs/yaml-scalar.ts'; console.log(JSON.stringify([yamlScalarOrProblem(\"'it''s'\"), yamlScalarOrProblem('\"a \\\"b\\\"\"'), yamlScalarOrProblem('identity\t# note'), yamlScalarOrProblem('# comment')]))"
# 全部未正确反转义或剥离注释
```

## 根因与证据
`packages/company-pack/src/lib/docs/yaml-scalar.ts:33-46` 只识别转义以定位闭引号，却原样 `value.slice(1, end)` 返回且仅查 `' #'`。

## 失败类与同类排查
解析语义失真（RE-31 Ch.02）。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
返回前按单/双引号规则反转义，未加引号注释改为识别行首 `#` 或 `[ \t]#`，加引号后非空白直跟 `#` 判错。

## 已修判定
上述 4 例及 `"foo"#bar` 均符合 YAML 标量语义。

## 修复证据

- 改动面：`packages/company-pack/src/lib/docs/yaml-scalar.ts`
- 红：修复前 `pnpm exec vitest run tests/lib/docs/yaml-scalar.spec.ts` BUG-1041 未反转义引号串且漏 Tab/#/trailing
- 绿：反转义单/双引号标量、识别行首 `#` 与 `[ \t]#` 并拒 `"foo"#bar` 后 `pnpm exec vitest run tests/lib/docs/yaml-scalar.spec.ts` 绿
- 提交：commit e56d8e91
