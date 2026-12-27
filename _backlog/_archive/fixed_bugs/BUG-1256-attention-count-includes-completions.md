---
status: 已修
severity: P1
opened: 2026-12-27
---

# BUG-1256：「待你拍板」计数把 completion 通知也算进去：1 条完成通知 → 显示「1 项待你拍板」

> 严重级别：P1（数字语义错：AttentionKind 含 completion，非待拍板；让 guide/session-chrome 的 count 与文案不符）｜发现：2026-12-27｜状态：已修（09b64109）｜授权：用户 2026-12-27（系统化扫描并分批修复 _backlog/bugs 46 张）｜审查：agent（独立盲审 09b64109 / delta 3440e8cc）— PASS（BLOCKER=0；首轮 6 条非阻断、首帧 loading 已补修并复验）
>
> 来源：[用户故事第三轮](../../research/user-story-e2e-round3/README.md) · 缺陷总表 [2026-12-27-defect-tally](../../research/user-story-e2e-round3/2026-12-27-defect-tally.md)
>
> **留痕**：commit 09b641099b1d4da050e4a6012151a3931b89d95b

## 症状

company-guide.tsx:186、:290 与 session-chrome.tsx:103-105、:145-148 的计数用全部 attention items（items.length / filtered by jumpTo），但文案写「待你拍板 / 待拍板」；AttentionKind 含 completion（lib/presence/attention.ts:28），完成通知不是决策。1 条 completion → “1 项待你拍板”，并让 CEO hover card 一直亮着。

## 运行面

client 今日案头 / 会话行 hover 卡计数。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)" && npx vitest run tests/client/ux/company-guide.spec.ts tests/client/ux/session-chrome.spec.ts -t "BUG-1256" --reporter=verbose
# 修复前（红）：1 条 completion 被算成「1 项待你拍板」/ CEO hover card 亮着；修复后（绿）：completion 不计入待拍板，question 才计。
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

## 修复证据

- 改动面：`packages/company-pack/src/lib/presence/attention.ts`、`packages/company-pack/src/client/ux/company-guide.tsx`、`packages/company-pack/src/client/ux/session-chrome.tsx`、`packages/company-pack/src/client/ux/ambient-chrome.tsx`、`tests/client/ux/company-guide.spec.ts`、`tests/client/ux/session-chrome.spec.ts`
- 红：修复前（未改产品代码、只加入带 BUG-1256 的回归测试）运行 `npx vitest run tests/client/ux/company-guide.spec.ts tests/client/ux/session-chrome.spec.ts -t "BUG-1256"` 实测 3 failed | 14 skipped (17)（completion 被算成「待你拍板」）；同一条命令修复后绿。
- 绿：运行 `npx vitest run tests/client/ux/company-guide.spec.ts tests/client/ux/session-chrome.spec.ts -t "BUG-1256"` 实测 3 passed | 14 skipped (17)；同批受影响 spec 与 typecheck/lint/dup 绿，`pnpm test` 全量 5096 passed。
- 提交：commit 09b641099b1d4da050e4a6012151a3931b89d95b
