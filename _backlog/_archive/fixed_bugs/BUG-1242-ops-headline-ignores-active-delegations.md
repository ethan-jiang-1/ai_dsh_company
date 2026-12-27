---
status: 已修
severity: P1
opened: 2026-12-27
---

# BUG-1242：本案现场顶部在有 seat 时无视 activeDelegations：在跑的工作流被说成「已交稿 / 暂无在途协同」

> 严重级别：P1（假绿：activeDelegations>0 或 seat failed 时抬头仍说已完成/无在途）｜发现：2026-12-27｜状态：已修（c0a42586）｜授权：用户 2026-12-27（系统化扫描并分批修复 _backlog/bugs 46 张）｜审查：agent（独立盲审 85ef86c4 → c0a42586 复验）— PASS（首轮 1 blocker：1242 只扣 stale pulse seat；修后 delta BLOCKER=0）
>
> 来源：[用户故事第三轮](../../research/user-story-e2e-round3/README.md) · 缺陷总表 [2026-12-27-defect-tally](../../research/user-story-e2e-round3/2026-12-27-defect-tally.md)
>
> **留痕**：commit c0a425864948d4673a38e092d4a34c4eb96ea471

## 症状

`live-matter-desk` 顶部状态行 `activeCount = seats.length>0 ? seats.filter(running).length : reconciled.activeCount`：一旦有任意 seat（哪怕 done/failed），`pulse.activeDelegations` 被整个丢弃。实测：pulse {seats:[1 done], activeDelegations:1, activeSince} → 「本案 1 位高管已交稿」、无 [data-ops-elapsed]——active workflow（`wf:*`）或尚未有 seat 的 pending call 还在跑。另一例：单个 failed seat（activeDelegations 0）→ 抬头「本案现场当前暂无在途协同」，seat 行却 data-seat-status=failed。

## 运行面

client 右栏本案现场：顶部状态行 / active count 计算。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)" && npx vitest run tests/client/ux/company-hub-tabs.spec.ts -t "BUG-1242" --reporter=verbose
# 修复前（红）：done seat + activeDelegations=1 仍说「已交稿」；failed-only 说「暂无在途协同」；修复后（绿）：在途 + elapsed / 遇阻抬头。
```

## 根因与证据

- `packages/company-pack/src/client/tabs/live-matter-desk.tsx:514-518`：`activeCount = seats.length>0 ? seats.filter(running).length : reconciled.activeCount`。
- `:596-600`：状态行只据 activeCount 判 idle/done。
- 同族 BUG-583（已修）曾处理 pulse fallback；修法把 pulse fallback 全删形成本段空白。

## 失败类与同类排查

失败类 9（状态汇总丢维度）。同族 BUG-583。

## 最低层下沉

client 纯函数（mergeExecutiveSeats / 状态行模型）+ 渲染。载体：`tests/client/tabs/live-matter-desk*.spec.tsx`。

## 修复方案与范围

activeCount 合并 activeDelegations / pending call 数（不因子集 seats 非空就丢）；failed/unknown 也要进抬头态（不是 idle）。

## 已修判定

done seat + activeDelegations=1 → 不出现「已交稿」，出现 elapsed；failed-only → 不出现「暂无在途协同」。

## 修复证据

- 改动面：`packages/company-pack/src/client/tabs/live-matter-desk.tsx`、`packages/company-pack/src/client/locales.ts`、`tests/client/ux/company-hub-tabs.spec.ts`
- 红：首修前（85ef86c4 前）同命令红（done seat + activeDelegations=1 说「已交稿」；failed-only 说「暂无在途」）；盲审补测（上一版修复仍红）运行 `npx vitest run tests/client/ux/company-hub-tabs.spec.ts -t "BUG-1242"` 实测 1 failed | 1 passed | 21 skipped (23)，修后绿。
- 绿：运行 `npx vitest run tests/client/ux/company-hub-tabs.spec.ts -t "BUG-1242"` 实测 2 passed | 21 skipped (23)；同批 4 套 76 用例、typecheck/lint/dup 绿。
- 提交：commit c0a42586
- 首修 85ef86c4 → 盲审 blocker 修复 c0a42586（最终）
