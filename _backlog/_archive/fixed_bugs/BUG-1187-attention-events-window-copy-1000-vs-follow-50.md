---
status: 已修
severity: P1
opened: 2026-12-27
---

# BUG-1187：AttentionTab 边界文案说「只保留最近 1000 条事件」，实际 follow 快照在 50 条消息处已截

> 严重级别：P1（边界文案与真实窗口不符：把 50-message 截断说成 1000 事件，误导覆盖判断）｜发现：2026-12-27｜状态：已修（5ae9de73）｜授权：用户 2026-12-27（系统化扫描并分批修复 _backlog/bugs 28 张）｜审查：agent（独立盲审 5ae9de73）— PASS（BLOCKER=0；首轮 3 blocker 修复后复验通过；2 条非阻断留痕）
>
> 来源：[用户故事第二轮](../../research/user-story-e2e-round2/README.md) C-20
>
> **留痕**：commit 5ae9de7368b9c3dda3999efbcbd49f673037b62b

## 症状

follow 打开快照因 vendor 默认 `maxMessages=50` 被截（`hasMore=true`）时，`eventsTruncated` 为真，AttentionTab 边界渲染「本会话只保留最近 1000 条事件」（`attention.eventsWindow` 的 MAX_EVENTS=1000）。实测同一 lead：`/api/session/page` maxMessages=50 → records 343 hasMore=true；maxMessages=800 → records 659 hasMore=false。文案里 1000 不是真实边界，读者会高估已覆盖范围。

## 运行面

client UI：AttentionTab 的边界行（`attention.eventsWindow`）。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)" && npx vitest run runtime/tmp/hunt-ops-attention-own.spec.ts --config runtime/tmp/hunt-ops-vitest.config.ts --reporter=verbose
# 输出：boundary text: true（DOM 含「本会话只保留最近 1000 条事件」）

cd "$(git rev-parse --show-toplevel)" && npx tsx runtime/tmp/hunt-ops-live-12.ts
# maxMessages=50 → records 343, hasMore=true; maxMessages=800 → 659 hasMore=false
```

## 根因与证据

- `packages/company-pack/src/client/tabs/AttentionTab.tsx:271` 的 `eventsTruncated = eventsSeen > MAX_EVENTS || snapshotTruncated` 与 `:322` 的文案 `MAX_EVENTS=1000` 混用了两种截断：**内存 events 数组**（1000）与 **follow 打开快照的消息窗**（vendor 默认 50 messages）。
- `snapshotTruncated` 来自 follow frame 的 `hasMore`；它并不说明「保留 1000 条事件」。

## 失败类与同类排查

失败类 9（client UI）/ 边界判据错。同类：all `attention.*Window` 文案与 `MAX_EVENTS`、`HISTORY_PAGE_MESSAGES`（跨会话 50 条消息的 history 窗口）。每个数字必须对得上实际来源。去重：无。

## 最低层下沉

最低层 = client Slot 级组件测试 + 真实 `/api/session/page` 测量（整条链路需要真 session 才能看到 50 窗；组件层可用假 follow frame `hasMore:true`）。现有载体：`attention-tab*.spec.ts`。

## 修复方案与范围

把「messages 窗截断」与「events 内存窗截断」拆成两种边界、分别文案（可用真实量或不自报具体数字）；数出 `eventsSeen` 不代表事件总量。不要只把 50 写成新常量。补 two-boundary spec。

## 已修判定

同一 `hasMore=true` 快照下，DOM 不再宣称「只保留最近 1000 条事件」（改说消息窗口/实际量），且仍告警被截。

## 修复证据

- 改动面：`packages/company-pack/src/client/tabs/AttentionTab.tsx`、`packages/company-pack/src/client/locales.ts`、`packages/company-pack/src/lib/presence/attention.ts`、`tests/client/tabs/attention-tab.spec.ts`、`tests/client/tabs/attention-tab-edge-paths.spec.ts`
- 红：修复前（未改产品代码、只加入带 BUG-1187 的回归测试）运行 `npx vitest run tests/client/tabs/attention-tab.spec.ts -t "BUG-1184|BUG-1186|BUG-1187"` 实测 3 failed（BUG-1187：hasMore 快照仍宣称「只保留最近 1000 条事件」）；同一条命令修复后绿。
- 绿：运行 `npx vitest run tests/client/tabs/attention-tab.spec.ts -t "BUG-1184|BUG-1186|BUG-1187"` 实测 3 passed；同批 7 套 192 用例 + 盲审后 4 套 124 用例全绿，typecheck/lint 绿。
- 提交：commit 5ae9de7368b9c3dda3999efbcbd49f673037b62b
