---
status: 调查中
severity: P1
opened: 2026-12-24
---

# BUG-1145：attention 跨源去重用 160 字折叠后的 `what` 当键 → 两条不同挂起问询被静默抵消

> 严重级别：P1（静默丢数据）｜发现：2026-12-24｜状态：调查中
>
> 来源：第八轮只报不修，详见 [研究题名页](../research/bug-hunt-round8/README.md)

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
有损投影 / 归一化过度清洗（[failure classes](../../tests/failure-classes.md)）。同族：BUG-299 / BUG-312 / BUG-325（主键与预算键两条路径）；`attention-parity.property.spec.ts` 的差分用例只用短文本，产不出前缀碰撞。

## 修复方案与范围
跨源抵消键改用稳定身份（问询 id / callId / 事件 seq）而非折叠后的文本；确需文本兜底时用未截断原文的哈希，并保留长度与前缀信息。

## 已修判定
两条前缀相同但正文不同的挂起问询在 live↔history 合并后仍为 2 条，且 `boundaries` 计数与条目数一致。
