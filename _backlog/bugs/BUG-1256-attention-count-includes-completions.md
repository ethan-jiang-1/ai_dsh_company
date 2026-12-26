---
status: 调查中
severity: P1
opened: 2026-12-27
---

# BUG-1256：「待你拍板」计数把 completion 通知也算进去：1 条完成通知 → 显示「1 项待你拍板」

> 严重级别：P1（数字语义错：AttentionKind 含 completion，非待拍板；让 guide/session-chrome 的 count 与文案不符）｜发现：2026-12-27｜状态：调查中
>
> 来源：[用户故事第三轮](../research/user-story-e2e-round3/README.md) · 缺陷总表 [2026-12-27-defect-tally](../research/user-story-e2e-round3/2026-12-27-defect-tally.md)

## 症状

company-guide.tsx:186、:290 与 session-chrome.tsx:103-105、:145-148 的计数用全部 attention items（items.length / filtered by jumpTo），但文案写「待你拍板 / 待拍板」；AttentionKind 含 completion（lib/presence/attention.ts:28），完成通知不是决策。1 条 completion → “1 项待你拍板”，并让 CEO hover card 一直亮着。

## 运行面

client 今日案头 / 会话行 hover 卡计数。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)"
sed -n '183,188p' packages/company-pack/src/client/ux/company-guide.tsx
sed -n '100,110p' packages/company-pack/src/client/ux/session-chrome.tsx
grep -n "completion" packages/company-pack/src/lib/presence/attention.ts | head -3
```

## 根因与证据

- `packages/company-pack/src/client/ux/company-guide.tsx:186`、`:290`（pendingCount = pendingItems.length）。
- `packages/company-pack/src/client/ux/session-chrome.tsx:103-105`、`:145-148`（同判据）。
- `packages/company-pack/src/lib/presence/attention.ts:28`：kind 含 completion；只有 approval/question/escalation 属待拍板。

## 失败类与同类排查

失败类 9（计数口径与文案不符）。同族 BUG-1184 的 attention 一致性问题。

## 最低层下沉

client 纯函数/SSR。载体：`tests/client/ux/company-guide.spec.ts` / `session-chrome.spec.ts`。

## 修复方案与范围

待拍板计数只统计 approval/question/escalation（或改文案为「待办」）；与 HQ/角标的 kind 过滤同一判据。

## 已修判定

仅 1 条 completion → guide 不显示「1 项待你拍板」；有 1 条 question → 显示 1。
