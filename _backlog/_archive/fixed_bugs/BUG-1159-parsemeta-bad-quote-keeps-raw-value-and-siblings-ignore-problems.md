---
status: 已修
severity: P1
opened: 2026-12-24
---

# BUG-1159：`parseMeta` 坏引号改为「保留原文」→ slug 变带引号垃圾串，两个兄弟消费者不消费 `problems`

> 严重级别：P1（治理面静默失真）｜发现：2026-12-24｜状态：已修（996cea8ba6cae2eef05ad82c3c76e5cebe44cad3）｜授权：用户 2026-12-24（先提交并授权分批修复全部第八轮缺陷卡，静默自主推进直至全部修复）｜审查：agent（独立盲审 996cea8b）— PASS（blocker 0）
>
> **留痕**：commit 996cea8ba6cae2eef05ad82c3c76e5cebe44cad3
> 来源：第八轮（先只报不修后授权全修），详见 [研究题名页](../../research/bug-hunt-round8/README.md)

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
语义变更只通知一个消费者 / 兄弟消费者未同步（[failure classes](../../../tests/failure-classes.md)）。同族：BUG-1068（本条是其修复引入的行为变更）、BUG-1140 / BUG-1142（孪生实现分裂）。

## 修复方案与范围

实际落地（commit 996cea8ba6cae2eef05ad82c3c76e5cebe44cad3）：TS 与 twin deliverableSlug 增 problems 第三参（slug 坏形状 problems 回落目录名），CatalogScanEntry/DeliverablesCatalogInputEntry 增 problems 并全链透传（host catalog、presented-ledger、deliverables-index、双侧 buildDeliverablesCatalog）；validateMeta 合并 parseMeta problems，META_SHAPE_BAD 对坏引号 meta 可见。


## 已修判定
`slug: "alpha` 这类坏形状下 `deliverableSlug` 回落目录名 `alpha`，presented 账本与 deliverables-index 不写入带引号的键。

## 修复证据

- 改动面：`packages/company-pack/src/lib/deliverables/deliverables-catalog.ts`、`packages/company-pack/src/host/ledger/presented-ledger.ts`、`packages/company-pack/src/host/ledger/catalog.ts`、`tools/repo/deliverables-index.ts`、`tools/lib/company/deliverables-catalog.ts`、`tests/host/ledger/presented-domain.spec.ts`、`tests/tools/meta-shape-parity.spec.ts`
- 红：修复前（未修改产品代码、仅加入带 BUG-1159 的回归测试）运行 `pnpm exec vitest run tests/host/ledger/presented-domain.spec.ts` 实测非零退出（slug: "alpha 坏引号时 deliverableSlug 用带引号原文，presented 账本写带引号 slug 键）
- 绿：修复后运行同一条 `pnpm exec vitest run tests/host/ledger/presented-domain.spec.ts` 实测通过（presented-domain.spec.ts 全绿（presentedFromEvent + recordPresented 后 slugs 为 alpha 而非 "alpha））
- 提交：commit 996cea8ba6cae2eef05ad82c3c76e5cebe44cad3
