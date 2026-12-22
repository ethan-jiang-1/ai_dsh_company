---
status: 调查中
severity: P1
opened: 2026-12-23
---

# BUG-1004：BUG-998 不完整修复：parseSignoffReason 首行 [stance]/[line]/[detail] 吞标题且不平衡括号截断

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：调查中
> 来源：第六轮只报不修，详见 [研究题名页](../research/bug-hunt-round6/README.md)

## 症状
`request_signoff` 的 `line` 以 `[stance] `/`[line] `/`[detail] ` 开头时会吞掉首行并伪造高管立场；`detail` 含未配对括号（如 `Option A (26%`）往返截断 `summary`/`detail`；`extractSignoffDeliverableSlug('undeliverables/secret')` 误提 `secret`。

## 运行面
lib（审批）

## 复现
```sh
node --import tsx/esm -e "import { signoffReason, parseSignoffReason, extractSignoffDeliverableSlug } from './packages/company-pack/src/lib/accounting/signoff.ts'; console.log(parseSignoffReason(signoffReason({ line: '[stance] ceo | approve | ship it', summary: 'discount below floor' })), parseSignoffReason(signoffReason({ line: 'Margin', summary: 'Approve deal', detail: 'Option A (26%' }, (_, en) => en)), extractSignoffDeliverableSlug('undeliverables/secret'))"
# 首行被吞并生成伪 stance；detail 被劈成 26%；误提 secret
```

## 根因与证据
`packages/company-pack/src/lib/accounting/signoff.ts:142-169` 仅给 `METRIC_LINE_PREFIX` 加了 `lineIdx > 0`；`:86-97` 未在 `detail` 含不平衡括号时启用结构化 `[detail]`；`:238` 的 `DELIVERABLE_PATH_RE` 缺左边界。

## 失败类与同类排查
Printer↔Parser 往返不对称 / 第五轮修复不全（RE-51 Ch.03）。（[failure classes](../../tests/failure-classes.md)）。

## 修复方案与范围
全部扩展行前缀统一要求 `lineIdx > 0`；`detail` 含括号不平衡或行首标记时走结构化转义/前缀；`DELIVERABLE_PATH_RE` 加路径段左边界。

## 已修判定
含 `[stance]`/`[line]`/`[detail]`/`[metric]`、不平衡括号的任意 `SignoffRequest` 往返无损，`undeliverables/secret` 返回 `undefined`。
