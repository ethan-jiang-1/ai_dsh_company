---
status: 调查中
severity: P1
opened: 2026-12-23
---

# BUG-1041：yamlScalarOrProblem 从不反转义引号串且漏处理 Tab #、行首 # 与 "foo"#bar

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：调查中
> 来源：第六轮只报不修，详见 [研究题名页](../research/bug-hunt-round6/README.md)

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
解析语义失真（RE-31 Ch.02）。（[failure classes](../../tests/failure-classes.md)）。

## 修复方案与范围
返回前按单/双引号规则反转义，未加引号注释改为识别行首 `#` 或 `[ \t]#`，加引号后非空白直跟 `#` 判错。

## 已修判定
上述 4 例及 `"foo"#bar` 均符合 YAML 标量语义。
