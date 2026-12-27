---
status: 已修
severity: P1
opened: 2026-12-27
---

# BUG-1243：useCompanyData 的 streamWindow 未按会话归属：切换会话首帧把旧会话任务/活动并进新会话

> 严重级别：P1（跨会话残留：切 A→B 的首帧 B 的 tasks 里出现 A 的 OLD-TASK）｜发现：2026-12-27｜状态：已修（c0a42586）｜授权：用户 2026-12-27（系统化扫描并分批修复 _backlog/bugs 46 张）｜审查：agent（独立盲审 85ef86c4 → c0a42586 复验）— PASS（首轮 1 blocker：1242 只扣 stale pulse seat；修后 delta BLOCKER=0）
>
> 来源：[用户故事第三轮](../../research/user-story-e2e-round3/README.md) · 缺陷总表 [2026-12-27-defect-tally](../../research/user-story-e2e-round3/2026-12-27-defect-tally.md)
>
> **留痕**：commit c0a425864948d4673a38e092d4a34c4eb96ea471

## 症状

`useCompanyData` 的 `streamWindow`（events）只由 follow 的 useEffect 在渲染后重置：切换会话后第一次 render 仍用旧 events，`teamWithEventTasks(team, stream ? events : [])` 把 A 的历史事件任务并进 B 的 team。实测：render A（history team/task OLD-TASK）→ 切 B：首帧 B tasks = [NEW SESSION TASK, OLD SESSION TASK]，effect reset 后才正常。

## 运行面

client useCompanyData（live-matter-desk / 看板等 stream 模式的共享读模型）。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)" && npx vitest run tests/client/contract/company-data-lifecycle.spec.ts -t "BUG-1243" --reporter=verbose
# 修复前（红）：切 A→B 的首帧把 A 的 OLD-TASK 并进 B tasks；修复后（绿）：streamWindow 按 sessionId 归属，首帧不含旧事件。
```

## 根因与证据

- `packages/company-pack/src/client/contract/use-company-data.ts:123`、`:152`、`:178`：events state 只按 follow 的 useEffect 重置（after paint），render 时直接合并。
- 同族 BUG-1189（跨盘旧读模型残留）的 client 状态版本。

## 失败类与同类排查

失败类 9（跨 scope 残留）。同族 BUG-1189/1198。

## 最低层下沉

client hook 渲染（可 SSR 复现）。载体：`tests/client/contract/use-company-data*.spec.tsx`。

## 修复方案与范围

events 带 sessionId 归属（或 useMemo 按 sessionId 过滤）；切会话首帧不得混入旧事件。

## 已修判定

切换会话首帧不含旧会话 tasks/activity；稳定后一致。

## 修复证据

- 改动面：`packages/company-pack/src/client/contract/use-company-data.ts`、`tests/client/contract/company-data-lifecycle.spec.ts`
- 红：首修前（85ef86c4 前）同命令红（切 A→B 首帧把 A 的 OLD-TASK 并进 B tasks）；盲审补测（上一版修复仍红）运行 `npx vitest run tests/client/contract/company-data-lifecycle.spec.ts -t "BUG-1243"` 实测 1 failed | 1 passed | 10 skipped (12)，修后绿。
- 绿：运行 `npx vitest run tests/client/contract/company-data-lifecycle.spec.ts -t "BUG-1243"` 实测 2 passed | 10 skipped (12)；同批 4 套 76 用例、typecheck/lint/dup 绿。
- 提交：commit c0a42586
- 首修 85ef86c4 → 盲审 blocker 修复 c0a42586（最终）
