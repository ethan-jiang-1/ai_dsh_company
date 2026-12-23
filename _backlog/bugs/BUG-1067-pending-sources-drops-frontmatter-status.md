---
status: 调查中
severity: P1
opened: 2026-12-23
---

# BUG-1067：pending-sources.ts 迁至 scanDocumentDetailed(...).structural 后静默丢弃 frontmatter 中的 pending-sources

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：调查中
>
> 来源：第七轮只报不修，详见 [研究题名页](../research/bug-hunt-round7/README.md)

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
修复回归 / 差分分裂（B9，RE-31 Ch.02/05）。（[failure classes](../../tests/failure-classes.md)）。

## 修复方案与范围
保留 `scan.frontmatterEndOffset` 区间内的 YAML 行（同时继续剔除围栏代码块内的行）。

## 已修判定
frontmatter 声明 `status: pending-sources` 时被检出，而围栏代码块内伪造样例仍被忽略。
