---
status: 已修
severity: P1
opened: 2026-12-27
---

# BUG-1198：HQ 规矩库的 role 筛选跨主会话/工作区切换残留 → 新盘明明有规矩却显示「暂无已生效规矩」

> 严重级别：P1（跨 scope 残留：切盘后先前的角色筛选仍在，隐藏新盘所有角色规则；可能诱使重加重复规则）｜发现：2026-12-27｜状态：已修（8a4e7ea1）｜授权：用户 2026-12-27（系统化扫描并分批修复 _backlog/bugs 28 张）｜审查：agent（独立盲审 8a4e7ea1）— PASS（首轮 1 blocker 修复后复验 BLOCKER=0；4 条非阻断留痕）
>
> 来源：[用户故事第二轮](../../research/user-story-e2e-round2/README.md) HQ 状态清空分支
>
> **留痕**：commit 8a4e7ea1c7975c73dac708a05f7e4b836a73ca05

## 症状

在 HQ 底牌与规矩页点某个角色 Pill（如 CFO）→ 切主会话 s1(/ws/a) → s2(/ws/b)，s2 有一条已采纳的 CEO rule：**切换后 CFO filter 仍是 `aria-pressed=true`**，列表文字「当前筛选下暂无已生效规矩。」，CEO rule 不可见。`rulesAction`/`rulesFeedback` 等都在 scope 切换时被重置了，单 `rulesFilterRole` 没有。

## 运行面

client UI：HQ → 底牌与规矩 → 已立规矩与待确认建议（`company-hq.tsx:565` 的 `useState<RoleId|'all'>('all')`，:677-684 的 scope reset effect）。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)" && npx vitest run --config runtime/tmp/hunt-hq-vitest.config.ts runtime/tmp/hunt-hq-unverified.spec.tsx -t "after switching main session" --reporter=verbose
# 1 failed（断言正确行为）：
# after scope switch: cfo filter pressed = true ; ceo rule visible = false
# list text: …当前筛选下暂无已生效规矩。
```

## 根因与证据

- `packages/company-pack/src/client/ux/company-hq.tsx:565`：`const [rulesFilterRole, setRulesFilterRole] = useState<RoleId | 'all'>('all')`。
- `:677-684` 的 `charterScopeKey` change effect 只 reset `rulesAction/rulesFeedback/bucketAction/bucketFeedback`，**没有** `setRulesFilterRole('all')`。
- 对照：`rulesFeedback` 等都在同 effect 清。

## 失败类与同类排查

失败类 9（client UI）/ scope 切换 state 残留（同族 BUG-1189）。同类：所有跨 scope 不 reset 的 UI state：`rulesFilterRole`、`interfaceRefreshTick` 之类；`deliverables`/`ledger` 的搜索已在 sessionId effect 清（DeliverablesTab.tsx:116-123、LedgerTab.tsx:119-121）。去重：无。

## 最低层下沉

最低层 = client Slot 级组件测试（同一 harness：点 CFO filter → 换 primary session → 断言 aria-pressed 与 rule 可见）。载体：`hunt-hq-unverified.spec.tsx` / `company-hq.spec.ts`。

## 修复方案与范围

把 `setRulesFilterRole('all')` 加入 charterScopeKey 的 reset effect（或在 scope key 变时统一重置 filter）；补跨 scope 的回归。

## 已修判定

scope switch 后 filter 为 all（`aria-pressed=false`），新盘 CEO rule 可见。

## 修复证据

- 改动面：`packages/company-pack/src/client/ux/company-hq.tsx`、`tests/client/ux/company-hq.spec.ts`
- 红：修复前（未改产品代码、只加入带 BUG-1198 的回归测试）运行 `npx vitest run tests/client/ux/company-hq.spec.ts tests/client/ux/company-hub-tabs.spec.ts -t "BUG-1189|BUG-1198|BUG-1194|BUG-1190|BUG-1195|BUG-1191|BUG-1185"` 实测 7 failed（其中 BUG-1198：切盘后 cfo filter 仍 pressed=true、新盘 CEO 规矩不可见）；同一条命令修复后绿。
- 绿：运行 `npx vitest run tests/client/ux/company-hq.spec.ts tests/client/ux/company-hub-tabs.spec.ts -t "BUG-1189|BUG-1198|BUG-1194|BUG-1190|BUG-1195|BUG-1191|BUG-1185"` 实测 7 passed；同批 3 套 84 用例全绿，typecheck/lint 绿。
- 提交：commit 8a4e7ea1c7975c73dac708a05f7e4b836a73ca05
