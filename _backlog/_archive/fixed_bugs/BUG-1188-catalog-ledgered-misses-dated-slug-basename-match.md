---
status: 已修
severity: P1
opened: 2026-12-27
---

# BUG-1188：成品目录把「已入台账」的日期前缀 slug 误标「未入台账」（基名归一缺失）

> 严重级别：P1（成品计数与台账真值不一致：live 未入台账 11→10；一个已入台账的成品被打成未入台账）｜发现：2026-12-27｜状态：已修（9c3118a0）｜授权：用户 2026-12-27（系统化扫描并分批修复 _backlog/bugs 28 张）｜审查：agent（独立盲审 9c3118a0）— PASS（首轮 1 blocker 修复后复验 BLOCKER=0；4 条非阻断留痕）
>
> 来源：[用户故事第二轮](../../research/user-story-e2e-round2/README.md) C-24
>
> **留痕**：commit 9c3118a05949d0671d1d8fbd1c761ec719134e29

## 症状

live 盘 `2026-11-05-reconciliation-product` 的 meta slug 写成日期前缀形式（metaProblems 只报「slug 字段写剥前缀形式」的 minor 问题），而台账行是基名 `reconciliation-product`（motion-ledger 第 84 行）。成品目录 `ledgered` 算 false → 页面标「未入台账」。live「未入台账 11」里含这一条，应为 10。同盘其它 dated-slug 没有基名台账行，仍是 false。

## 运行面

client UI：HQ 决策与成品 / 右栏档案室 → 成品目录的 `ledgered` 徽标与 count（`DeliverablesTab` ← `buildDeliverablesCatalog`）。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)" && npx vitest run --config runtime/tmp/hunt-hq-vitest.config.ts runtime/tmp/hunt-hq-candidate1.spec.ts
# 1 failed（断言正确行为）：expected false to be true
# stdout：metaProblems: [ 'slug 字段写剥前缀形式（不带日期前缀——日期住 kickoff 字段）' ]
# lunch = ledgerSlugsFromText(...) 只有 reconciliation-product → catalog entry ledgered:false
cd "$(git rev-parse --show-toplevel)" && npx tsx runtime/tmp/hunt-hq-ledgered-mismatch.ts
# 2026-11-05-reconciliation-product -> ledger match candidates: ["reconciliation-product"]
```

## 根因与证据

- `packages/company-pack/src/lib/deliverables/deliverables-catalog.ts:235`：`ledgered: input.ledgerSlugs.has(slug)` 直接拿 slug 查。
- `:185-190` `deliverableSlug(fields, dir, problems)` 只在 `slug:` 开头的 problem 才回退目录名；`metaProblemsOf` 报的是「slug 字段写剥前缀形式…」（:211-212）不以 `slug:` 开头 → slug 保留 `2026-11-05-reconciliation-product`。
- 台账侧无归一枚举；先例 BUG-546 已在卷宗(`motionSlugMatches`) 做基名双向匹配，成品目录这次没跟。

## 失败类与同类排查

失败类 1（纯逻辑 / 数据变换）→ 下游 UI count 错。同类：`motionSlugMatches` vs `ledgerSlugs.has` 两套 slug 归一；所有 slug↔ledger 消费者（卷宗、台账打开、catalog）。去重：BUG-546 是卷宗，BUG-1159 是 bad-shape fallback，不是这条。

## 最低层下沉

最低层 = 纯函数 `buildDeliverablesCatalog` 单测（已可用 `tests/lib/deliverables/*`）。无需浏览器。

## 修复方案与范围

把 ledgered 判定走共享的 slug 基名匹配（`motionSlugMatches`/`ledgerSlugs` 归一）；或让 deliverableSlug 对「日期前缀 slug 问题」也回退基名并行记 metaProblem。补 dated-slug↔base-ledger 用例与无匹配负例；不改变台账解析。

## 已修判定

同一 fixture：`ledgered === true`；live 目录「未入台账」由 11 变 10；没有基名匹配的 dated slug 仍 false。

## 修复证据

- 改动面：`packages/company-pack/src/lib/deliverables/deliverables-catalog.ts`、`tools/lib/company/deliverables-catalog.ts`、`tests/lib/deliverables/deliverables-catalog.spec.ts`
- 红：修复前（未改产品代码、只加入带 BUG-1188 的回归测试）运行 `npx vitest run tests/lib/deliverables/deliverables-catalog.spec.ts tests/client/tabs/deliverables-tab-states.spec.ts tests/client/ux/company-resources.spec.ts -t "BUG-1188|BUG-1205|BUG-1199|BUG-1204|BUG-1206|BUG-1207"` 实测 6 failed（BUG-1188：日期前缀 slug 的 ledgered 为 false）；同一条命令修复后绿。
- 绿：运行 `npx vitest run tests/lib/deliverables/deliverables-catalog.spec.ts tests/client/tabs/deliverables-tab-states.spec.ts tests/client/ux/company-resources.spec.ts -t "BUG-1188|BUG-1205|BUG-1199|BUG-1204|BUG-1206|BUG-1207"` 实测 6 passed；同批 6 套 84 用例全绿，typecheck/lint 绿。
- 提交：commit 9c3118a05949d0671d1d8fbd1c761ec719134e29
