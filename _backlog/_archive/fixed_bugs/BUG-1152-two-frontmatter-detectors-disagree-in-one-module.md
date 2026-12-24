---
status: 已修
severity: P1
opened: 2026-12-24
---

# BUG-1152：`markdown-shape-core` 内 `splitFrontmatter`（宽松）与 `frontmatterEndOffset`（已修）判据分裂 → frontmatter 内的 json 围栏被当权威账本

> 严重级别：P1（守卫与执行器判据分裂）｜发现：2026-12-24｜状态：已修（d4d53950370681dff8ba7ceaa7c57aa070248c26）｜授权：用户 2026-12-24（先提交并授权分批修复全部第八轮缺陷卡，静默自主推进直至全部修复）｜审查：agent（独立盲审 d4d53950）— PASS（blocker 0；首轮 3 blocker 修复于 d4d53950 复验全部清零）
>
> **留痕**：commit d4d53950370681dff8ba7ceaa7c57aa070248c26
> 来源：第八轮（先只报不修后授权全修），详见 [研究题名页](../../research/bug-hunt-round8/README.md)

## 症状
同一模块并存两套 frontmatter 检测器：`splitFrontmatter` 只要求首行 `---` 加后续某行 `---`（接受任意散文 / 空块 / 注释），`frontmatterEndOffset` 要求有字段、拒散文、键后必须空白或行尾。实测 12 组形状里 5 组结论相反。后果：写在 frontmatter 里的 ```json 围栏会被 `extractJsonBlock` 当成**权威需求账本**（因为 `frontmatterEndOffset` 拒绝该块 → 全块变成 structural body → 围栏被收集），而 `parsePrdHeader` 同时又把同一块当 frontmatter 读 `definition`——同一份文档在两个消费面被解释成两种结构。

## 运行面
lib/docs（markdown-shape-core / prd-check / requirements-check）＋ 所有 frontmatter 消费者

## 复现
```sh
node --import tsx/esm -e "
import { splitFrontmatter, scanDocumentDetailed } from './packages/company-pack/src/lib/docs/markdown-shape-core.ts'
import { extractJsonBlock } from './packages/company-pack/src/lib/docs/prd-check.ts'
const text = '---\nnote: x\n\`\`\`json\n{\"a\":1}\n\`\`\`\n---\nbody\n'
const split = splitFrontmatter(text)
const scan = scanDocumentDetailed(text)
console.log('split.present =', split.present, '| scan.frontmatterEndOffset =', scan.frontmatterEndOffset)
console.log('fences =', scan.fences.length)
console.log('extractJsonBlock =', JSON.stringify(extractJsonBlock(text)))"
# 实测输出：
# split.present = true | scan.frontmatterEndOffset = undefined
# fences = 1
# extractJsonBlock = {"ok":true,"value":{"a":1}}
```

## 根因与证据
`packages/company-pack/src/lib/docs/markdown-shape-core.ts:53-90` 的 `splitFrontmatter` 与 `:307-329` 的 `frontmatterEndOffset` 是两份独立实现；BUG-1073 只修了后者（散文 / 空块），L1 的「唯一权威 frontmatter 顶层标量解析原语」Note 只统一了标量解析、没有统一存在性判据。`packages/company-pack/src/lib/docs/prd-check.ts:115-124` 的 `extractJsonBlock` 用 `scanDocumentDetailed(text).fences`，因此 frontmatter 内的围栏会被收成顶层围栏。

## 失败类与同类排查
守卫 vs 执行器分裂（[failure classes](../../../tests/failure-classes.md)）。同根：BUG-1151（bootstrap 消费者被切到宽松检测器）、BUG-1153/1154/1155（同原语对其它消费者的严格化漂移）。

## 修复方案与范围

实际落地（commit d4d53950370681dff8ba7ceaa7c57aa070248c26）：splitFrontmatter 复用 frontmatterEndOffset 校验块有效性（isValidFrontmatterBlockLines），孤 \r 与 BOM/CRLF 按 normalizeDocument 归一，两套 frontmatter 检测器存在性判据完全一致。


## 已修判定
12 组形状下两个检测器结论一致；frontmatter 内的 ```json 围栏不被 `extractJsonBlock` 当权威账本。

## 修复证据

- 改动面：`packages/company-pack/src/lib/docs/markdown-shape-core.ts`、`tests/lib/docs/prd-check.spec.ts`
- 红：修复前（未修改产品代码、仅加入带 BUG-1152 的回归测试）运行 `pnpm exec vitest run tests/lib/docs/prd-check.spec.ts` 实测非零退出（7 组形状中 splitFrontmatter.present 与 scanDocumentDetailed.frontmatterEndOffset 不一致）
- 绿：修复后运行同一条 `pnpm exec vitest run tests/lib/docs/prd-check.spec.ts` 实测通过（prd-check.spec.ts 全绿（盲审另跑 1296 组合 fuzz 0 不一致））
- 提交：commit d4d53950370681dff8ba7ceaa7c57aa070248c26
