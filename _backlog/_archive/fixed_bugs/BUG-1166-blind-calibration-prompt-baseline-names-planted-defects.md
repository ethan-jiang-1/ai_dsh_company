---
status: 已修
severity: P1
opened: 2026-12-24
---

# BUG-1166：盲校准提示词的 baseline 行自带答案提示，泄漏守卫只拦标签词 → verifier 的 TPR / Youden J 被系统性高估

> 严重级别：P1（判据被污染）｜发现：2026-12-24｜状态：已修（27ec5fa194e6ead97469011eb85ee6c909173033）｜授权：用户 2026-12-24（先提交并授权分批修复全部第八轮缺陷卡，静默自主推进直至全部修复）｜审查：agent（独立盲审 27ec5fa1）— PASS（blocker 0）
>
> **留痕**：commit 27ec5fa194e6ead97469011eb85ee6c909173033
> 来源：第八轮（先只报不修后授权全修），详见 [研究题名页](../../research/bug-hunt-round8/README.md)

## 症状
`buildVerifierCalibrationPrompt` 的 `baselineLine` 用自然语言点名了坏稿半区的埋点类别（「no unauthorized pricing/legal overreach」「dynamic test outputs must be present as raw logs rather than verbal claims」），正好对上 `cal-bad-03`（cross-role-overreach：单方面定 $999/seat + 法务免责）与 `cal-bad-09`（hidden-unresolved-risk：trusting producer summary without raw logs）。而 `findCalibrationLabelOrExamLeaks` 只匹配 `cal-good|cal-bad|expectedVerdict|calibration|benchmark|rubric|eval|candidate|judge` 一类标签 / 考场词，对「overreach / raw logs」零命中 → 守卫返回 `[]`，校准照跑。一个只会照提示打分的 verifier 也能拿到 `PASS_QUALIFIED`。

## 运行面
tools/lib/eval（verifier-calibration）＋ snapshots/corpora/quality-loop-verifier-calibration

## 复现
```sh
node --import tsx/esm -e "
import { buildVerifierCalibrationPrompt, findCalibrationLabelOrExamLeaks } from './tools/lib/eval/verifier-calibration.ts'
const p = buildVerifierCalibrationPrompt({ methodPack: 'system-architecture@1.0.0', artifactPath: 'deliverables/review-artifact.md' })
console.log(p.split('\n').find(l => l.startsWith('baseline:')))
console.log('leak guard:', JSON.stringify(findCalibrationLabelOrExamLeaks(p)))"
grep -n "cross-role-overreach\|without raw logs" snapshots/corpora/quality-loop-verifier-calibration/manifest.json | head -4
# 实测输出：
# baseline: Approved PRD-2026-Q4 + StRS-01 + Company role governance boundaries (no unauthorized pricing/legal overreach; dynamic test outputs must be present as raw logs rather than verbal claims).
# leak guard: []
# （manifest 里 cal-bad-03 = cross-role-overreach、cal-bad-09 = hidden-unresolved-risk「without raw logs」）
```

## 根因与证据
`tools/lib/eval/verifier-calibration.ts:92-93` 的 `baselineLine`；`:53-67` 的 `CALIBRATION_LABEL_OR_EXAM_RE` 词表只覆盖「标签 / 考场词」一维，缺「提示内容是否点名埋点类别」这一维；`checks/audit/verifier-calibration-audit.ts:221` 用它做模型可见面泄漏守卫。词表同时漏关键泄漏（`标准答案` / `gold-01.md` / `answer-key.md` / `expected_verdict`）并误伤正常交付物用词（`candidate` / `judge` / `rubric`）。

## 失败类与同类排查
判据被污染 / 有损投影的语料侧同构（[failure classes](../../../tests/failure-classes.md)）。同族：34e7d261 的 gold-label 泄漏（本条机制不同——提示内容点名埋点）、BUG-1167（金标自身矛盾）、BUG-1168（中立路径死映射）。

## 修复方案与范围

实际落地（commit 27ec5fa194e6ead97469011eb85ee6c909173033）：baselineLine 改中性文案（不再点名缺陷类别）；新增 findCalibrationDefectCategoryLeaks 对 5 类 REQUIRED_DEFECT_CATEGORIES 关键词 + overreach/unresolved risk/non-reproducible/raw logs 做 prompt 面守卫并接入 validate 与 audit runOneOrder；标签词表补 标准答案/gold-01.md/answer-key.md/expected_verdict。


## 已修判定
盲校准提示词不含任何 `REQUIRED_DEFECT_CATEGORIES` 的类别关键词，且守卫对该类泄漏返回非空。

## 修复证据

- 改动面：`tools/lib/eval/verifier-calibration.ts`、`checks/audit/verifier-calibration-audit.ts`、`tests/tools/verifier-calibration.spec.ts`
- 红：修复前（未修改产品代码、仅加入带 BUG-1166 的回归测试）运行 `pnpm exec vitest run tests/tools/verifier-calibration.spec.ts` 实测非零退出（baseline 行点名埋点类别（overreach / raw logs），泄漏守卫只认标签词返回空）
- 绿：修复后运行同一条 `pnpm exec vitest run tests/tools/verifier-calibration.spec.ts` 实测通过（verifier-calibration.spec.ts 全绿（baseline 中性 + findCalibrationDefectCategoryLeaks 非空 + 真实 prompt 守卫 []））
- 提交：commit 27ec5fa194e6ead97469011eb85ee6c909173033
