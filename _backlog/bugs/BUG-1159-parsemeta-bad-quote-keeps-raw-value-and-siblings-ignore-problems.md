---
status: 调查中
severity: P1
opened: 2026-12-24
---

# BUG-1159：`parseMeta` 坏引号改为「保留原文」→ slug 变带引号垃圾串，两个兄弟消费者不消费 `problems`

> 严重级别：P1（治理面静默失真）｜发现：2026-12-24｜状态：调查中
>
> 来源：第八轮只报不修，详见 [研究题名页](../research/bug-hunt-round8/README.md)

## 症状
BUG-1068 把坏引号 / 坏转义从「折成未声明」改成「保留原文 + 上报 `problems`」，但只通知了一个下游。`slug: "alpha`（漏右引号）现在解析成 `'"alpha'`，`deliverableSlug` 直接用它 → 已入台账的成品被判「未入台账」、presented 账本写入带引号的垃圾键、UI 显示带引号 slug；`presented-ledger` 与 `tools/repo/deliverables-index.ts` 两个消费者丢弃 `problems`，只有 catalog 打 warning。

## 运行面
host/ledger（presented-ledger / catalog）＋ tools/repo（deliverables-index）＋ Web 成品面板

## 复现
```sh
node --import tsx/esm -e "
import { parseMeta, deliverableSlug } from './packages/company-pack/src/lib/deliverables/deliverables-catalog.ts'
const body = 'slug: \"alpha\ntype: decision\nresult: accepted\n'
const parsed = parseMeta(body)
console.log('fields:', [...parsed.fields])
console.log('problems:', parsed.problems)
console.log('deliverableSlug:', JSON.stringify(deliverableSlug(parsed.fields, 'alpha')))"
# 实测输出：
# fields: [ [ 'slug', '"alpha' ], [ 'type', 'decision' ], [ 'result', 'accepted' ] ]
# problems: [ 'slug: unbalanced-quote' ]
# deliverableSlug: "\"alpha"
```

## 根因与证据
`packages/company-pack/src/lib/deliverables/deliverables-catalog.ts:110-118`：problem 时 `value` 保持 `rawValue`、只 push `problems`；`:183-186` 的 `deliverableSlug` 直接用 `fields` 里的值。兄弟消费者 `packages/company-pack/src/host/ledger/presented-ledger.ts:263` 丢弃 `problems` 并把该 slug 写进 `slugs` 账本（`:391`、`:537`），`tools/repo/deliverables-index.ts:64` 同样。旧口径 `packages/company-pack/src/lib/docs/yaml-scalar.ts:102-105` 是 problem → `''`（回落目录名）。

## 失败类与同类排查
语义变更只通知一个消费者 / 兄弟消费者未同步（[failure classes](../../tests/failure-classes.md)）。同族：BUG-1068（本条是其修复引入的行为变更）、BUG-1140 / BUG-1142（孪生实现分裂）。

## 修复方案与范围
坏形状字段在 `deliverableSlug` 与账本键上回落目录名（`problems` 非空时不得用原文当身份键）；或让三个消费者都消费 `problems` 并拒绝入账。

## 已修判定
`slug: "alpha` 这类坏形状下 `deliverableSlug` 回落目录名 `alpha`，presented 账本与 deliverables-index 不写入带引号的键。
