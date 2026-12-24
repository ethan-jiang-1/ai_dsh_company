---
status: 调查中
severity: P1
opened: 2026-12-24
---

# BUG-1142：`parseMeta` 双实现分裂——带引号值 / 行内 `#` 注释 / frontmatter 上两侧结论相反

> 严重级别：P1（判据分裂）｜发现：2026-12-24｜状态：调查中
>
> 来源：第八轮只报不修，详见 [研究题名页](../research/bug-hunt-round8/README.md)

## 症状
`packages/company-pack/src/lib` 的 `parseMeta` 走 `scanDocumentDetailed` + frontmatter + `yamlScalarOrProblem`；`tools/lib/company` 的孪生 `parseMeta` 只做行级正则。同一段 meta：带引号值 `type: "decision"` 与行内注释 `type: decision # 决策` 在产品侧解析为 `decision`，在仓库审计侧解析为 `"decision"` / `decision # 决策`（随后 `validateMeta` 判「type 不在词表」）；带 frontmatter 的 meta 则相反——产品侧把 frontmatter 字段当普通字段先到先得，审计侧判合法。

## 运行面
tools/lib/company（`validateMeta` → `checks/lib/deliverables-audit.ts` → `checks/audit/deliverables-check.ts`）↔ packages/company-pack/src/lib

## 复现
```sh
node --import tsx/esm -e "
import { parseMeta as ts } from './packages/company-pack/src/lib/deliverables/deliverables-catalog.ts'
import { parseMeta as twin, validateMeta } from './tools/lib/company/deliverables.ts'
for (const body of ['slug: foo\ntype: \"decision\"\nresult: accepted\n', 'slug: foo\ntype: decision # 决策\nresult: accepted\n']) {
  console.log('TS  :', [...ts(body).fields])
  console.log('twin:', [...twin(body).fields])
  console.log('audit validateMeta problems:', validateMeta(body).problems)
  console.log('---')
}"
# 实测输出（节选）：
# TS  : [ [ 'slug', 'foo' ], [ 'type', 'decision' ], [ 'result', 'accepted' ] ]
# twin: [ [ 'slug', 'foo' ], [ 'type', '"decision"' ], [ 'result', 'accepted' ] ]
# audit validateMeta problems: [ 'type 不在词表：「"decision"」' ]
```

## 根因与证据
`tools/lib/company/deliverables.ts:110-125` 的 `parseMeta` 无 `yamlScalarOrProblem`、无 frontmatter 处理；`packages/company-pack/src/lib/deliverables/deliverables-catalog.ts:97-127` 两者都有。`tests/tools/meta-shape-parity.spec.ts` 的对拍把孪生实现喂 TS 解析器的 `fields`（`metaProblemsJs(parseMetaTs(body).fields)`），因此 parseMeta 层的分裂被喂法掩盖，夹具里也没有引号 / 注释 / frontmatter。

## 失败类与同类排查
双实现漂移 + 对拍喂法掩盖（[failure classes](../../tests/failure-classes.md)）。与 BUG-1140 同族（同一对孪生实现的第二个根因）。

## 修复方案与范围
孪生实现改为薄封装（复用 src 侧解析原语），或把 `parseMeta` 层纳入对拍（两侧都从 `body` 出发比 `fields` 与 `problems`）；parity 夹具补引号、行内注释、frontmatter、块标量。

## 已修判定
引号 / 行内注释 / frontmatter 三类输入在产品面板与仓库审计两侧给出同一 `fields` 与同一 `problems`。
