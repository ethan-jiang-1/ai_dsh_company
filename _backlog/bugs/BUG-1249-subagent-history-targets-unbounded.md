---
status: 修复就绪
severity: P2
opened: 2026-12-27
---

# BUG-1249：subagentHistoryTargets 只限深度不限总量：无 cap/capped 计数，可拉起 N 次 pageHistory

> 严重级别：P2（有界性缺口：树大时 pageHistory 调用无上限，也无边界提示）｜发现：2026-12-27｜状态：修复就绪
>
> 来源：[用户故事第三轮](../research/user-story-e2e-round3/README.md) · 缺陷总表 [2026-12-27-defect-tally](../research/user-story-e2e-round3/2026-12-27-defect-tally.md)

## 症状

`subagentHistoryTargets` 只受 MAX_SUBAGENT_DEPTH=6 限制，没有总上限/capped 计数器（对照 `historyCandidates` 的 HISTORY_SCAN_CAP=20）。会话树里 catalog 子代理很多时，readPendingAcrossSessions 会对每个子代理各发 probe+page，并超过 20 根上限（subagent 目标单独追加）；无边界可报。

## 运行面

client attention 历史扫描目标构造 / 读取。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)" && npx vitest run tests/client/tabs/attention-tab.spec.ts -t "BUG-1249" --reporter=verbose
# 修复前（红）：25 个 catalog 子代理全部成为 pageHistory 目标（无总 cap、无边界）；修复后（绿）：≤21 次 page 调用 + 边界文案可见。
```

## 根因与证据

- `packages/company-pack/src/client/contract/attention-history.ts:402-478`（无总 cap；BFS 只限深度）。

## 失败类与同类排查

失败类 11（有界扫描）。同族 BUG-318（capped 静默）。

## 最低层下沉

client 纯函数。载体：`tests/client/contract/attention-history*.spec.ts`。

## 修复方案与范围

给目标总数设 cap 并回传 capped；超限时走边界文案。

## 已修判定

大 catalog 树：pageHistory 调用有上界且边界可见。
