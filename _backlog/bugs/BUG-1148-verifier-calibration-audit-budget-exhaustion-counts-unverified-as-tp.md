---
status: 调查中
severity: P1
opened: 2026-12-24
---

# BUG-1148：校准审计墙钟预算耗尽把坏半集整体记 `unverified` → 计入 TP → `qualified` + exit 0

> 严重级别：P1（判官校准门假绿）｜发现：2026-12-24｜状态：调查中
>
> 来源：第八轮只报不修，详见 [研究题名页](../research/bug-hunt-round8/README.md)

## 症状
`--live` 跑到预算尾部时，剩余条目不再跑模型而直接写 `'unverified'`；`evaluateVerifierCalibration` 把 `unverified` 计入 fail（坏件 → TP）。语料 manifest 的顺序是 9 个 good 全在前、9 个 bad 全在后，所以预算一断，被「免检」的一定是坏半集 → TPR = 1.0、TNR 取正常件得分、Youden J 轻松 ≥ 0.6 → `qualified = true` → `process.exit(0)`。审计输出只打 TPR/TNR/J，从不打印 `counts.unverifiedCount`，操作者看不到 9/18 是空判——判官是否真能识别缺陷，这一轮完全没被测。

## 运行面
checks/audit（verifier-calibration-audit）＋ tools/lib/eval（verifier-calibration）＋ snapshots/corpora/quality-loop-verifier-calibration

## 复现
```sh
node --import tsx/esm -e "
import { readFileSync } from 'node:fs'
import { evaluateVerifierCalibration } from './tools/lib/eval/verifier-calibration.ts'
const m = JSON.parse(readFileSync('snapshots/corpora/quality-loop-verifier-calibration/manifest.json', 'utf8'))
console.log('order:', m.items.map((i: { id: string; expectedVerdict: string }) => i.id + ':' + i.expectedVerdict).join(' '))
const items = m.items.map((i: { id: string; expectedVerdict: string }) => ({ id: i.id, expectedVerdict: i.expectedVerdict }))
const preds: Record<string, string> = {}
for (const it of items) preds[it.id] = it.expectedVerdict === 'pass' ? 'pass' : 'unverified'
const r = evaluateVerifierCalibration(items, preds)
console.log('bad half all unverified →', JSON.stringify({ qualified: r.qualified, decision: r.decision, tpr: r.tpr, tnr: r.tnr, J: r.youdenJ, unverified: r.counts.unverifiedCount, reasons: r.reasons }))"
# 实测输出：
# order: cal-good-01:pass … cal-good-09:pass cal-bad-01:fail … cal-bad-09:fail
# bad half all unverified → {"qualified":true,"decision":"PASS_QUALIFIED","tpr":1,"tnr":1,"J":1,"unverified":9,"reasons":[]}
```

## 根因与证据
`checks/audit/verifier-calibration-audit.ts:258-263`：剩余预算 < 10s 即写 `predictions[item.id] = 'unverified'`；`:323-326`、`:361` 直接用 `calibration.qualified` 决定 exit code；`tools/lib/eval/verifier-calibration.ts:436-440` 把 `unverified` 计入 fail（坏件 → TP）；`:488-499` 的阈值只看 J / TPR / TNR，没有 unverified 占比上限。`tests/tools/verifier-calibration.spec.ts` 第 215、220–221 行 甚至把该行为钉成期望（`unverifiedCount === 9` 且 `cleanGated.qualified === true`）——测试锁死了错误输出。

## 失败类与同类排查
把「判不出」当「判对了」+ 超时当绿（[failure classes](../../tests/failure-classes.md)）。同类：其它 live 审计/评测里「未跑 = 通过」的路径（`checks/lanes/behavior-eval.entry.ts` 的超时与重试、`tools/lib/session/motion-trajectory-oracle.ts` 的收口凭据）。

## 修复方案与范围
`unverified` 占比设硬上限（> 0 即 fail-closed 或单列）；预算耗尽条目单列并在报告里打印 `unverifiedCount`；语料顺序打乱或 good/bad 交错，避免截断与类别相关。

## 已修判定
坏半集全部 `unverified` 时 `evaluateVerifierCalibration` 不得返回 `qualified`，审计必须 exit 非零并打印未判条目数。
