---
status: 已修
severity: P1
opened: 2026-12-27
---

# BUG-1217：streamAttention 每类只留 5 条：第 6 条被截掉却没有任何 capped / 边界（同 BUG-320 的静默消失）

> 严重级别：P1（边界静默：第 6 条 escalation 直接消失，无计数无提示）｜发现：2026-12-27｜状态：已修（09b64109）｜授权：用户 2026-12-27（系统化扫描并分批修复 _backlog/bugs 46 张）｜审查：agent（独立盲审 09b64109 / delta 3440e8cc）— PASS（BLOCKER=0；首轮 6 条非阻断、首帧 loading 已补修并复验）
>
> 来源：[用户故事第三轮](../../research/user-story-e2e-round3/README.md) · 缺陷总表 [2026-12-27-defect-tally](../../research/user-story-e2e-round3/2026-12-27-defect-tally.md)
>
> **留痕**：commit 09b641099b1d4da050e4a6012151a3931b89d95b

## 症状

`streamAttention` 对 escalations / completions 各 `slice(-STREAM_ITEM_CAP)`（5）后返回，但返回类型没有 capped 字段，AttentionBoundaries / AttentionTab 也没有这一维边界。给 6 条 escalation，只出 5 条，界面无任何提示——正是 BUG-320 早已定性的「第 6 条静默消失」。

## 运行面

lib attention `streamAttention` → AttentionTab/HQ boundary。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)" && npx vitest run --config _backlog/research/user-story-e2e-round3/probes/hunt-hq/vitest.config.ts _backlog/research/user-story-e2e-round3/probes/hunt-hq/stale.spec.tsx -t "streamAttention" --reporter=verbose
# [D] streamAttention input escalations: 6, out: 5
```

## 根因与证据

- `packages/company-pack/src/lib/presence/attention.ts:133`（`STREAM_ITEM_CAP = 5`）、`:283`（`...escalations.slice(-STREAM_ITEM_CAP), ...completions.slice(-STREAM_ITEM_CAP)`）。返回类型仅是数组。
- 对照 `pendingAsks` 的 `asksCapped` / `AttentionBoundaries.asksCapped`（BUG-320/327/330 已收口）。

## 失败类与同类排查

失败类 1 / 9（静默截断无边界）；同族 BUG-320、BUG-1187。去重：这是 streamAttention 自己的 per-kind cap，不是 pendingAsks/MAX_EVENTS。

## 最低层下沉

lib 纯函数 + AttentionTab boundary 渲染。载体：`tests/lib/presence/attention*.spec.ts` / `tests/client/tabs/attention-tab*.spec.ts`。

## 修复方案与范围

让 streamAttention 返回 `{items, capped:{escalations,completions}}`（或合并 capped 数），并加入 AttentionBoundaries 渲染；或去掉有损 cap。

## 已修判定

6 条 escalation → 5 条 + capped=1，边界文案出现；hq 也不得再当「只有 5 条」。

## 修复证据

- 改动面：`packages/company-pack/src/lib/presence/attention.ts`、`packages/company-pack/src/client/tabs/AttentionTab.tsx`、`packages/company-pack/src/client/locales.ts`、`tests/client/wiring/attention-stream-cap-round3.spec.ts`、`tests/client/tabs/attention-tab.spec.ts`
- 红：修复前（未改产品代码、只加入带 BUG-1217 的回归测试）运行 `npx vitest run tests/client/tabs/attention-tab.spec.ts -t "BUG-1217"` 实测 2 failed | 41 skipped (43)（每类 cap 后无 capped 边界文案）；同一条命令修复后绿。
- 绿：运行 `npx vitest run tests/client/tabs/attention-tab.spec.ts -t "BUG-1217"` 实测 2 passed | 41 skipped (43)；同批受影响 spec 与 typecheck/lint/dup 绿，`pnpm test` 全量 5096 passed。
- 提交：commit 09b641099b1d4da050e4a6012151a3931b89d95b
