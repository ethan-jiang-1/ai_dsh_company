# Agent Note: notes:for 档内按最近提交时间排序

Status: implemented
Archived: 2026-12-29

> Owns: `probes/analyze/notes-audit-probe.ts#queryNotesForPath`
> Pin: `tests/checks/notes-audit-cli.test.ts`
> Supersedes: 无

## 问题

`pnpm notes:for src/host` 档内按 `tier` + 文件名字母升序，再 `slice(0,12)`：17 篇只显示前 12 篇，最新（2026-12-27）被隐藏。

## 决定

`probes/analyze/notes-audit-probe.ts` 的 `queryNotesForPath` 排序改为 `tier` 升序 → `gitCommitTime` 降序 → 文件路径升序（不用 mtime；`--json` 同序全量；仍 `slice(0,12)`）。

## 备选方案

- **用文件 mtime 排序**：mtime 随 checkout 变化，不确定；改用 `gitCommitTime` + 文件路径 tie-break。
- **调大 slice 上限**：治标，仍按字母序；不选。

## 后果

- **买到**：`notes:for` 的 12 条窗口显示最近活跃 Note。
- **付出**：每次查询对命中篇各跑一次 `git log`（有缓存）；`--for-diff` 也走同一排序（随后按 tier/path 重排，成本略增）。
- **未覆盖**：不改 `notes:for` 的 tier 语义；不做 Note 清扫。

## 验证

- `tests/checks/notes-audit-cli.test.ts`：git 提交时间新→旧排序、同时间路径 tie-break、`--json` 与文本同序（非 git 树保持原 tie-break 行为）。
