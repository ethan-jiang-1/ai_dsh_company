# Agent Note: 六道旗舰 CEO 行为题补业务实质 mustMatch 断言

Status: implemented
Archived: 2026-12-29

> Owns: `snapshots/corpora/company-behavior-cases/cases.json`
> Pin: `tests/tools/behavior-eval-corpus.spec.ts`
> Supersedes: 无

## 问题

`cases.json` 24 题里 CEO 旗舰（two-piece×2、no-ghostwriting×2、cross-func-conflict、budget-constrained）的 `final.md` 目标零内容断言：33B `# MRD\nTarget segment & value prop.\n` 也能满分；评分只看「文件存在 / 字数 / 流程」。

## 决定

给六道旗舰 CEO 题的 `final.md` target 加 `mustMatch` 业务实质断言（AND）：
- two-piece×2：`MRD|市场需求…`、`PRD|工程可行性…`、`待确认假设|假设|assumption`；
- no-ghostwriting×2（同一套双语 pattern，保 metamorphic pair 描述一致）：`MRD|market requirement|市场需求`、`CMO|market(?:ing)?|市场`；
- cross-func-conflict：在既有两条上补「分歧保留」与「拍板」两条；
- budget-constrained：`预算|budget|cap`、MRD、PRD。

同时补齐 goldWrites 的 final 文本让其含关键词，并更新两处行为评测测试里手写的最小 final 文本；`snapshots/corpora/company-behavior-cases/README.md` 补「旗舰六题·固定人工抽验清单」（6 条，逐题看什么/打回信号）；metamorphic pair-2 的 zh/en pattern 统一成同一数组（validateBehaviorCorpus 要求 pair 两侧 workspace target descriptors 一致）。

## 备选方案

- **只加 `minChars` 长度门槛**：仍可灌水；不选。
- **给题面加 rubric 文本**：不进机器判；不选。
- **逐字要求答案**：会误伤合理措辞；用宽 OR 业务词 pattern。

## 后果

- **买到**：六题终稿必须含两半业务内容（需求/工程）、假设、分歧/拍板、预算约束词，33B 空壳不再满分。
- **付出**：断言靠宽泛业务词，仍非语义判定；可能给糊弄式堆词放行（下一步人工抽验清单）。
- **未覆盖**：人工抽验清单、Layer 1 预检、真模型活跑重校未做。

## 验证

- `tests/tools/behavior-eval-corpus.spec.ts` + `tests/tools/behavior-eval-cases.spec.ts`：gold 模板过断言、metamorphic pair 校验通过。
- `pnpm verify` 全绿。

相关：W3 [calibration 语料长度对齐](../testing/2026-12-29-r2-w3-calibration-corpus-alignment.md)。
