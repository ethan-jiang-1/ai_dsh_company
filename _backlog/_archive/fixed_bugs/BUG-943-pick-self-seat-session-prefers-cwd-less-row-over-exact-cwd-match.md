---
status: 已修
severity: P2
opened: 2026-12-22
---
# BUG-943：`pickSelfSeatSession` 把 cwd 缺失的 self 行与精确匹配行同权、按 `find` 顺序——较新的无 cwd self 会话赢过同 cwd 正确席位，采纳/拒绝重新跨工作区错投

> 严重级别：P2（次要）｜发现：2026-12-22｜状态：已修｜授权：用户 2026-12-22「静默自主推进，直到所有bug全部解决」
>
> **留痕**：commit 9455f4f3

## 症状
BUG-905 的修复把 `pickSelfSeatSession` 写成 `matches.find(row => row.cwd === primaryCwd || row.cwd === undefined)`。`sessionSummaryList` 按 updatedAt 倒序（`company-hq.tsx:412-417`），若先出现一行 cwd 缺失的 self 席位（旧摘要/缺字段，它可能更新在前）、后面才有 `cwd === primaryCwd` 的行，则返回无 cwd 行 → `company-hq.tsx:1067` 的 `selfSessionId` 指向别的 workspace 的席位会话 → Bucket 3 的采纳/拒绝（handleSuggestionAdopt/handleSuggestionReject）跨工作区错投（BUG-892 的原始影响）。

## 运行面
`client`（`packages/company-pack/src/client/contract/workspace-text.ts:621-628` 的 `pickSelfSeatSession`、`client/ux/company-hq.tsx:1057-1067`、`:412-417`）。

## 复现
```sh
pnpm exec tsx runtime/tmp/round4/w8-probe.ts
```
实跑输出：
```text
A pickSelfSeatSession = self-new-cwdless
```

## 根因与证据
- 探针输入：`matches=[{id:'self-new-cwdless', cwd:undefined, updatedAt:200},{id:'self-old-samecwd', cwd:'/ws/current', updatedAt:100}]`、`primaryCwd='/ws/current'`；期望（已知 cwd 不回落到别的 cwd 的 self 会话）选 `self-old-samecwd`，实际 `self-new-cwdless`。
- `workspace-text.ts:627`：`return matches.find(row => row.cwd === primaryCwd || row.cwd === undefined)`。
- 对照 `primaryCwd === undefined` 分支 `return matches[0]` 无此问题；BUG-905 之前是「没有精确 match 就 undefined」。
- 这是 BUG-905 修复引入的排序回咬（同函数）。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#9`（client UI）与 `#1`（纯逻辑）。
- 同类排查：`safeCompanyWorkspaceId` 的 BUG-924 修法用 find 回查 path，不涉 cwd 回退；`filterLivePendingByWorkspace` 对 cwd 未知的放宽（`:541`）与 `pickSelfSeatSession` 的优先级是两回事。

## 修复方案与范围
- 根因方向（未修）：先精确匹配 `matches.find(row => row.cwd === primaryCwd)`，无精确-match 时才回落到 cwd===undefined 的候选（且可要求唯一）；补「无 cwd 行更新在前」负例。
- 材料和授权：本轮只报不修，未动生产代码；材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）**是**。

## 已修判定
- 上述输入返回 `self-old-samecwd`；无精确 cwd 匹配时仍可回落到 cwd 缺失行（不倒退 BUG-905）。

## 修复证据

- 改动面：`packages/company-pack/src/client/contract/workspace-text.ts`、`tests/client/contract/workspace-text.spec.ts`
- 红：临时把 pickSelfSeatSession 回退为 `cwd === primaryCwd || cwd === undefined`后 `pnpm exec vitest run tests/client/tabs/attention-tab.spec.ts tests/client/wiring/attention-source.spec.ts tests/client/contract/workspace-text.spec.ts` → 4 failed / 70 passed（BUG-943 断言红）
- 绿：接回后 `pnpm exec vitest run tests/client/tabs/attention-tab.spec.ts tests/client/wiring/attention-source.spec.ts tests/client/contract/workspace-text.spec.ts` → 74 passed
- 提交：commit 9455f4f341739dded38cd269ad06d9864246250b
