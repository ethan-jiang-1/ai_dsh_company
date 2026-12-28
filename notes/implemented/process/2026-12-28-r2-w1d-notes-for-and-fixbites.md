# Agent Note: notes:for 按最近提交排序 + escape-stats 保留 priorBugRefsByBug

Status: implemented

> Owns: `tools/lib/repo/backlog-ledger.ts#rollEscapeStats`
> Pin: `tests/tools/backlog-ledger.spec.ts`
> Supersedes: 无

## 问题

1. `pnpm notes:for src/host` 档内按 `tier` + 文件名字母升序，再 `slice(0,12)`：17 篇只显示前 12 篇，最新（2026-12-27）被隐藏。
2. `escape-ledger` 的 `isFixBite` 依赖 `priorBugRefs.length>0`，但 `backlog:gc` 写入 `escape-stats.json` 后 cold 记录没有 `priorBugRefs`（1,146 条 cold 记录 0 条有；L0 42 张卡有），GC 后 `FixBites` 归零。

## 决定

1. `probes/analyze/notes-audit-probe.ts` 的 `queryNotesForPath` 排序改为 `tier` 升序 → `gitCommitTime` 降序 → 文件路径升序（不用 mtime；`--json` 同序全量；仍 `slice(0,12)`）。
2. `tools/lib/repo/backlog-ledger.ts` 给 `EscapeStatsBucketBase`（daily/undated）加 `priorBugRefsByBug?: Record<string, readonly string[]>`；`DAILY_BUCKET_KEYS`/`UNDATED_BUCKET_KEYS` 允许该键；`parseStatsBucket` 校验形状；`ColdEscapeBugRecord` 加 `priorBugRefs`；`expandBucketRecords` 透传。
3. writer 侧：`PrunedFixedBugStatInput.priorBugRefs`；`MutableBucket.priorBugRefsByBug`；`makeMutableBucket` / `seedBucketFromBase` / `addBugToBucket` / `finalizeBucket`；`renderBacklogEscapeStatsFile` 的 `canonicalDay` 保留该键。
4. `tools/repo/backlog-gc.ts`：`BugCardMeta.priorBugRefs = extractPriorBugRefs(...)`，`prunedFixedStats` 传入 `rollEscapeStats`。

## 备选方案

- **notes:for 用文件 mtime 排序**：mtime 随 checkout 变化，不确定；改用 `gitCommitTime` + 文件路径 tie-break。
- **把 FixBites 存成独立 JSON**：多一份数据与 GC 同步点；改存 `escape-stats.json` 桶内。
- **给 `escape-ledger` 单独读 L2 git 历史**：慢且依赖 git；不做。

## 后果

- **买到**：`notes:for` 的 12 条窗口显示最近活跃 Note；GC 后 `priorBugRefsByBug` 仍可复算 FixBites（42 条可保留）。
- **付出**：`escape-stats.json` 桶结构新增可选键（严格 key 校验已同步）；`notes:for` 每次查询对命中篇各跑一次 `git log`（有缓存）。
- **未覆盖**：不改 `notes:for` 的 tier 语义；不做 Note 清扫。

## 验证

- `tests/checks/notes-audit-cli.test.ts`：git 提交时间新→旧排序（旧测试非 git 树时 tie-break 不变）。
- `tests/tools/backlog-ledger.spec.ts`：`rollEscapeStats → render → parse → buildPrunedColdBugsForStats → priorBugRefs` 往返、seed 再 roll 保留、非法 key 报 problem。
- `pnpm verify` / `pnpm typecheck` 全绿。
