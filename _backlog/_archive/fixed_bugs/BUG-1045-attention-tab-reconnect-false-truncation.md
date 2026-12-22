---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1045：AttentionTab 单次 session/follow 重连后永久误报截断

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（0d7c53d8）｜授权：用户授权（2026-12-23 第六轮全部自主修完）｜审查：盲审（1d5bab12，PASS）
>
> **留痕**：commit 0d7c53d8
> 来源：第六轮只报不修，详见 [研究题名页](../../research/bug-hunt-round6/README.md)

## 症状
流重连再次下发 `history`（如 550 条）时，`eventsSeen` 累加到 1100 > `MAX_EVENTS` 且 `snapshotTruncated` 永不复位 `false`，健康空态被永久遮蔽为截断边界态。

## 运行面
client（页签）

## 复现
```sh
sed -n '168,180p' packages/company-pack/src/client/tabs/AttentionTab.tsx
# frame.kind === 'history' 时 setEventsSeen(seen => seen + incoming) 且不复位 snapshotTruncated
```

## 根因与证据
`packages/company-pack/src/client/tabs/AttentionTab.tsx:171-176`（对比 BUG-962 在 `cultivation-data.ts` 的修复）。

## 失败类与同类排查
有损 UI 投影 / 状态机失配（RE-51 Ch.03）。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
`frame.kind === 'history'` 时重置 `eventsSeen` 为 `frame.events.length` 并将 `snapshotTruncated` 设为 `frame.hasMore === true`。

## 已修判定
重连收到完整 550 条 `history` 后 `eventsTruncated` 与 `snapshotTruncated` 均为 `false`。

## 修复证据

- 改动面：`packages/company-pack/src/client/tabs/AttentionTab.tsx`、`tests/client/tabs/attention-tab-edge-paths.spec.ts`、`tests/client/tabs/attention-tab.spec.ts`
- 红：`pnpm exec vitest run tests/client/tabs/attention-tab-edge-paths.spec.ts tests/client/tabs/attention-tab.spec.ts`（修前重连下发 550 条 history 帧时 eventsSeen 累加且 snapshotTruncated 不复位）
- 绿：`pnpm exec vitest run tests/client/tabs/attention-tab-edge-paths.spec.ts tests/client/tabs/attention-tab.spec.ts`（全绿）
- 提交：commit 0d7c53d8
