---
status: 已修
severity: P2
opened: 2026-12-27
---

# BUG-1244：mergeExecutiveSeats 把 presence 行的 unknown mode 强制成 continuable → 错显示「推门直聊」/错 mode

> 严重级别：P2（判据不一致：tree-only 同 node 是 unknown，row+tree 变 continuable）｜发现：2026-12-27｜状态：已修（c0a42586）｜授权：用户 2026-12-27（系统化扫描并分批修复 _backlog/bugs 46 张）｜审查：agent（独立盲审 85ef86c4 → c0a42586 复验）— PASS（首轮 1 blocker：1242 只扣 stale pulse seat；修后 delta BLOCKER=0）
>
> 来源：[用户故事第三轮](../../research/user-story-e2e-round3/README.md) · 缺陷总表 [2026-12-27-defect-tally](../../research/user-story-e2e-round3/2026-12-27-defect-tally.md)
>
> **留痕**：commit c0a425864948d4673a38e092d4a34c4eb96ea471

## 症状

`mergeExecutiveSeats` 的 presence-row 分支：`mode: isExternal ? 'unknown' : (nodeMode !== 'unknown' ? nodeMode : 'continuable')`。row c1 + tree node {mode:'unknown'} → seat.mode='continuable'（同 node 无 row 时保持 'unknown'）。UI 因此显示「推门直聊」并给 openMemberAside 传 continuable；对真实 one-shot/unknown 的子代理是错的。

## 运行面

client 本案现场：mergeExecutiveSeats 的 mode 归一。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)" && npx vitest run tests/client/ux/company-hub-tabs.spec.ts -t "BUG-1244" --reporter=verbose
# 修复前（红）：row + tree node mode unknown 被强改 continuable；修复后（绿）：保持 unknown。
```

## 根因与证据

- `packages/company-pack/src/client/tabs/live-matter-desk.tsx:348`：`mode: isExternal ? 'unknown' : (nodeMode !== 'unknown' ? nodeMode : 'continuable')`。
- 契约：mode 应如实区分 continuable / one-shot（契约文案 & BUG-1185 同族）。

## 失败类与同类排查

失败类 9（判据 fallback 过宽）。同族 BUG-1185。

## 最低层下沉

client 纯函数（mergeExecutiveSeats）。载体：`tests/client/tabs/live-matter-desk*.spec.tsx`。

## 修复方案与范围

unknown 时保持 unknown（不要造 continuable）；只按真实 catalog/summary mode 显示动作。

## 已修判定

unknown mode 的 seat 不显示「推门直聊」，mode 保持 unknown。

## 修复证据

- 改动面：`packages/company-pack/src/client/tabs/live-matter-desk.tsx`、`tests/client/ux/company-hub-tabs.spec.ts`
- 红：修复前（未改产品代码、只加入带 BUG-1244 的回归测试）运行 `npx vitest run tests/client/ux/company-hub-tabs.spec.ts -t "BUG-1244"` 实测 1 failed | 21 skipped (22)（unknown mode 被强改成 continuable）；同一条命令修复后绿。
- 绿：运行 `npx vitest run tests/client/ux/company-hub-tabs.spec.ts -t "BUG-1244"` 实测 1 passed | 21 skipped (22)；同批 4 套 76 用例、typecheck/lint/dup 绿。
- 提交：commit c0a42586
- 首修 85ef86c4 → 盲审 blocker 修复 c0a42586（最终）
