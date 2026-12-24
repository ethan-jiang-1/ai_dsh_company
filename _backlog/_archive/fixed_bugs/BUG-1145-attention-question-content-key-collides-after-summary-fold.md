---
status: 已修
severity: P1
opened: 2026-12-24
---

# BUG-1145：attention 跨源去重用 160 字折叠后的 `what` 当键 → 两条不同挂起问询被静默抵消

> 严重级别：P1（静默丢数据）｜发现：2026-12-24｜状态：已修（8706bafb8a87d48f547003809d85379d2c656031）｜授权：用户 2026-12-24（先提交并授权分批修复全部第八轮缺陷卡，静默自主推进直至全部修复）｜审查：agent（独立盲审 8706bafb）— PASS（blocker 0）
>
> **留痕**：commit 8706bafb8a87d48f547003809d85379d2c656031
> 来源：第八轮（先只报不修后授权全修），详见 [研究题名页](../../research/bug-hunt-round8/README.md)

## 症状
`questionContentKey` 用 `kind + jumpTo + what` 做 live↔history 的 1:1 预算抵消，而 `what` 已被 `attentionSummary` 折叠空白并截到 160 字加省略号。同一会话里两条前缀相同（>160 字）的不同问询（或同 toolName + 同 reason 前缀的审批）刷新后只剩一条；`boundaries` 一切正常，面板还宣称计数精确——挂起问询从「等你处理」里消失且没有任何提示。

## 运行面
packages/company-pack/src/lib/presence（attention）＋ client（AttentionTab / CompanyHq / mergedAttention 三个消费面板）

## 复现
```sh
node --import tsx/esm -e "
import { attentionSummary, mergeAttention } from './packages/company-pack/src/lib/presence/attention.ts'
const prefix = '请确认第 3 步的预算口径：'.repeat(20)
const q1 = prefix + '方案 A（保守）', q2 = prefix + '方案 B（激进）'
console.log('raw differ:', q1 !== q2, '| summary equal:', attentionSummary(q1) === attentionSummary(q2))
const merged = mergeAttention(
  [{ kind: 'question', sessionId: 's1', what: attentionSummary(q1), since: 100 }],
  [{ kind: 'question', who: 's1', id: 'hist-q2', what: attentionSummary(q2), time: 90, jumpTo: 's1' }],
)
console.log('live 1 + history 1 => merged', merged.length, '(expected 2)')
console.log('control short distinct =>', mergeAttention(
  [{ kind: 'question', sessionId: 's1', what: 'Q-A?', since: 100 }],
  [{ kind: 'question', who: 's1', id: 'h', what: 'Q-B?', time: 90, jumpTo: 's1' }],
).length)"
# 实测输出：
# raw differ: true | summary equal: true
# live 1 + history 1 => merged 1 (expected 2)
# control short distinct => 2
```

## 根因与证据
`packages/company-pack/src/lib/presence/attention.ts:392-395` 的 `questionContentKey` 直接用 `item.what`；`:108-111` 的 `attentionSummary` 折叠 `\s+`（含全角空格 `\u3000`）并截到 `ATTENTION_SUMMARY_MAX = 160`；`:316-353` 用该键做预算抵消。同文件 `:378-385` 的 `attentionItemKey` 明确写着「绝不回落到 `what`——同文两条会撞 key（BUG-312 就是这么冒出来的）」：主键修了，跨源预算键没修。

## 失败类与同类排查
有损投影 / 归一化过度清洗（[failure classes](../../../tests/failure-classes.md)）。同族：BUG-299 / BUG-312 / BUG-325（主键与预算键两条路径）；`attention-parity.property.spec.ts` 的差分用例只用短文本，产不出前缀碰撞。

## 修复方案与范围

实际落地（commit 8706bafb8a87d48f547003809d85379d2c656031）：questionContentKey 优先用未截断 detail；只有被截断的摘要（长度>=ATTENTION_SUMMARY_MAX 且以 … 结尾）返回 null 不作跨源身份；liveQuestionBudget 与 liveApprovalContentBudget 两处调用对 null 做守卫（不设预算不扣减）。


## 已修判定
两条前缀相同但正文不同的挂起问询在 live↔history 合并后仍为 2 条，且 `boundaries` 计数与条目数一致。

## 修复证据

- 改动面：`packages/company-pack/src/lib/presence/attention.ts`、`tests/client/wiring/attention.spec.ts`
- 红：修复前（未修改产品代码、仅加入带 BUG-1145 的回归测试）运行 `pnpm exec vitest run tests/client/wiring/attention.spec.ts` 实测非零退出（前缀相同（>160 字）的两条不同问询被 attentionSummary 折叠成同串后跨源预算键撞 key → 合并后丢 1 条）
- 绿：修复后运行同一条 `pnpm exec vitest run tests/client/wiring/attention.spec.ts` 实测通过（attention.spec.ts 全绿（两条前缀相同不同问询合并后仍为 2 条））
- 提交：commit 8706bafb8a87d48f547003809d85379d2c656031
