# Agent Note: escape-stats 持久化 priorBugRefsByBug（GC 后保留 FixBites）

Status: implemented
Archived: 2026-12-29

> Owns: `tools/lib/repo/backlog-ledger.ts#rollEscapeStats`
> Pin: `tests/tools/backlog-ledger.spec.ts`
> Supersedes: 无

## 问题

`escape-ledger` 的 `isFixBite` 依赖 `priorBugRefs.length>0`，但 `backlog:gc` 写入 `escape-stats.json` 后 cold 记录没有 `priorBugRefs`（1,146 条 cold 记录 0 条有；L0 42 张卡有），GC 后 `FixBites` 归零。

## 决定

1. `tools/lib/repo/backlog-ledger.ts` 给 `EscapeStatsBucketBase`（daily/undated）加 `priorBugRefsByBug?: Record<string, readonly string[]>`；`DAILY_BUCKET_KEYS`/`UNDATED_BUCKET_KEYS` 允许该键；`parseStatsBucket` 校验形状；`ColdEscapeBugRecord` 加 `priorBugRefs`；`expandBucketRecords` 透传。
2. writer 侧：`PrunedFixedBugStatInput.priorBugRefs`；`MutableBucket.priorBugRefsByBug`；`makeMutableBucket` / `seedBucketFromBase` / `addBugToBucket` / `finalizeBucket`；`renderBacklogEscapeStatsFile` 的 `canonicalDay` 保留该键。
3. `tools/repo/backlog-gc.ts`：`BugCardMeta.priorBugRefs = extractPriorBugRefs(...)`，`prunedFixedStats` 传入 `rollEscapeStats`。

## 备选方案

- **把 FixBites 存成独立 JSON**：多一份数据与 GC 同步点；改存 `escape-stats.json` 桶内。
- **给 `escape-ledger` 单独读 L2 git 历史**：慢且依赖 git；不做。

## 后果

- **买到**：GC 后 `priorBugRefsByBug` 仍可复算 FixBites（`planBacklogGc` 实测 40 条进入 prunedFixedStats；L0 42 张有 refs，其中 2 张 `已结` 不计）。
- **付出**：`escape-stats.json` 桶结构新增可选键（严格 key 校验已同步）。
- **未覆盖**：不改 `escape-ledger` 的 `isFixBite` 判据；不改 ledger epoch 结构。

## 验证

- `tests/tools/backlog-ledger.spec.ts`：`rollEscapeStats → render → parse → buildPrunedColdBugsForStats → priorBugRefs` 往返、seed 再 roll 保留、非法 key 报 problem。
- `tests/checks/backlog-gc-prior-refs.test.ts`：`planBacklogGc` 输出 40 条 `priorBugRefsByBug`；冷记录带 `priorBugRefs` 且 `isFixBite` 为真；不含 `已结` 卡。
