---
status: 已修
severity: P2
opened: 2026-12-04
---

# BUG-506：`prd-check` 在英文模式下硬编码泄漏中文报错，且 `- acceptance:` 下空行直接截断全部 AC 判据

> 严重级别：P2（中等）｜发现：2026-12-04｜状态：已修｜审查：agent（独立盲审）— 0 阻断
>
> **留痕**：commit fe808030

## 症状

[prd-check.ts](../../../packages/company-pack/src/lib/docs/prd-check.ts#L158,L230,L450-L469,L576-L591) 存在两处结构与双语缺陷：
1. **英文模式泄漏中文**：`parsePrdDocument` 虽然接收 `tr: Tr = ZH_ONLY`，却在第 580 行（未闭合 HTML 注释）、第 586-587 行（`extractJsonBlock(normalized)` 漏传 `tr` 及 `'PRD：${block.error}'`）、第 590 行（缺/非法 `definition` 头），以及 `coerceMrd` 第 158 行、旧兼容 `coerceLegacyPrd` 第 230 行直接硬编码纯中文错误串。
2. **`acceptance` 遇空行静默截断**：`readRequirementFields` 第 450-469 行解析 `- acceptance:` 子项时，只要在 `- acceptance:` 与首条 `  - AC-001-1` 之间、或两条 `AC` 之间存在空行，就立即 `break` 出 `while` 循环，直接丢弃后续全部 `AC`（甚至误报 `acceptance must not be empty`）。

## 运行面

`lib`（`packages/company-pack/src/lib/docs/prd-check.ts`）。

## 复现

```sh
pnpm exec tsx -e "
import { parsePrdDocument } from './packages/company-pack/src/lib/docs/prd-check.ts';
const en = (_zh, enStr) => enStr;
console.log('a:', parsePrdDocument('<!-- unclosed', en).errors);
console.log('b:', parsePrdDocument('---\nlayer: PRD\ndefinition: bogus\n---\n', en).errors);
console.log('c:', parsePrdDocument('---\nlayer: PRD\ndefinition: headings\n---\n## Slices\n| Slice | Goal | Requirements |\n|---|---|---|\n| S1 | G | [REQ-001] |\n\n### REQ-001 T\n- userStory: u\n- source: [MR-001]\n- slice: S1\n- type: functional\n- priority: P0\n- status: draft\n- verification: test\n- acceptance:\n\n  - AC-001-1\n    - given: g\n    - when: w\n    - then: t\n', en).errors);
"
# 实测输出：a/b 为纯中文错误，c 误报 REQ-001.acceptance must not be empty
```

## 根因与证据

1. [prd-check.ts:158, 230, 580, 586-590](../../../packages/company-pack/src/lib/docs/prd-check.ts#L576-L591) 未将错误信息接入已传入的 `tr` 参数，且第 586 行调用 `extractJsonBlock(normalized)` 时漏传第 2 参数 `tr`。
2. [prd-check.ts:451-453](../../../packages/company-pack/src/lib/docs/prd-check.ts#L451-L453) 对 `acceptance` 块采用「非 `  - AC-###-#` 即退出」逻辑，未跳过块内空行（也未处理 `- given/when/then` 间的合法空行）。

## 失败类与同类排查

- 失败类：**`tr` 翻译参数透传缺口 + Markdown 缩进块解析不耐受空行**。
- 同类排查：`openQuestions` / `changeLog`（第 474-478 行）也用紧邻行循环（同样遇空行截断），可统一抽取块读取 helper 跳过非顶格空行。

## 修复方案与范围

- 将 `parsePrdDocument`、`extractJsonBlock`、`coerceMrd`、`coerceLegacyPrd` 的残余中文报错全部接入 `tr`；在 `acceptance`（及相关缩进列表字段）循环内允许并跳过空行直至遇到下一个顶格字段/标题或文件结尾。
- 零改 `vendor/dsh/`。

## 修复证据

- 改动面：`packages/company-pack/src/lib/docs/prd-check.ts`
- 红：`prd-check` 英文模式下报错漏出硬编码中文且 `- acceptance:` 下空行截断 AC 块；运行 `npx vitest run tests/lib/docs/prd-check.spec.ts` 中 `BUG-506` 相关断言红
- 绿：向 JSON/Legacy/切片解析路径透传双语 `tr` 且容忍 `acceptance`/列表内合法空行；同一命令 `npx vitest run tests/lib/docs/prd-check.spec.ts` 全绿
- 提交：commit fe808030
