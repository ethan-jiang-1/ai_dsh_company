---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1067：pending-sources.ts 迁至 scanDocumentDetailed(...).structural 后静默丢弃 frontmatter 中的 pending-sources

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（c3cb03ef）｜授权：用户 2026-12-23「按照这个repo修复bug的流程, 静默自主推进，遇到困难自行克服，直到所有bug全部解决」｜审查：agent（独立盲审 c331d47e）— 修复全部 4 处 blocker（deliverables-catalog 结构化字段保留 # 注释剥离并将 problems 接入 host/ledger/catalog 告警、duty-owner-answer 转折连词切分保留跨逗号主谓、yaml-scalar 拒绝孤立代理项 0xD800..0xDFFF 并强化精确解码测试、markdown-shape-core 映射键要求 :[	 ]|$ 且零缩进列表仅跟空值键或列表项）及 NIT 后复验通过
>
> **留痕**：commit c3cb03ef
> 来源：第七轮只报不修，详见 [研究题名页](../../research/bug-hunt-round7/README.md)

## 症状
B9（`c207605c`）把代码围栏剥离替换为 `scanDocumentDetailed(text).lines.filter(line => line.structural)`；因 `scanDocumentDetailed` 将全部 YAML frontmatter 行标为 `structural: false`，导致写在 frontmatter 里的 `status: pending-sources` / `result: pending-sources` 被完全忽略。

## 运行面
lib（presence）

## 复现
```sh
node --import tsx/esm -e "
import { collectPendingSources } from './packages/company-pack/src/lib/presence/pending-sources.ts';
console.log(collectPendingSources({ markdown: '---\nslug: demo\nstatus: pending-sources\n---\nbody text' }));"
# 实测输出：[]
```

## 根因与证据
`packages/company-pack/src/lib/presence/pending-sources.ts`（行 39-44,51-54,115） 丢弃了 `scan.frontmatterEndOffset`，未像同类 `deliverables-catalog.ts:97-98` 与 `requirements-check.ts:517-518` 一样保留 frontmatter 行。

## 失败类与同类排查
修复回归 / 差分分裂（B9，RE-31 Ch.02/05）。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
保留 `scan.frontmatterEndOffset` 区间内的 YAML 行（同时继续剔除围栏代码块内的行）。

## 已修判定
frontmatter 声明 `status: pending-sources` 时被检出，而围栏代码块内伪造样例仍被忽略。

## 修复证据

- 改动面：`packages/company-pack/src/lib/presence/pending-sources.ts`
- 红：修复前 `pnpm exec vitest run tests/lib/presence/pending-sources.spec.ts` BUG-1067 pending-sources 丢失 frontmatter 中的 status/result: pending-sources
- 绿：修复后 `pnpm exec vitest run tests/lib/presence/pending-sources.spec.ts` 抽 isReadableMarkdownLine 保留 frontmatterEndOffset 区间并继续剔除围栏
- 提交：commit c3cb03ef
