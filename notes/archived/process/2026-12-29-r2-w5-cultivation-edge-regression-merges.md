# Agent Note: W5 第二十二刀——cultivation 的 edges/regressions 两个补丁 spec 并回主 spec

Status: implemented
Archived: 2026-12-29

> Owns: `tests/host/cultivation/cultivation-command.spec.ts#proposalRunContext`
> Pin: `tests/host/cultivation/cultivation-command.spec.ts`
> Supersedes: 无

## 问题

W5 余项「补丁测试文件归零」：「`/cultivation` 命令用法早退边界」（cultivation-command-edges 369 行）与「培养账本读写模型回归」（cultivation-regressions 145 行，BUG-708..712）都住 `tests/host/cultivation/`，与主 spec `cultivation-command.spec.ts` 同域同 harness，却各自成文件。

## 决定

把两个 edges/regressions spec 整块并进 `tests/host/cultivation/cultivation-command.spec.ts`（原 1280 行）：
- 合并 import（`ToolRunContext`/`ToolCallId`、`methodSkillText`、`SLUG_RE`/`nodeCultivationStorage`/`cultivationStorageModule`、`ROOT`、`renameSync`）；无顶层标识符冲突（`proposalRunContext`、`record`）。
- 保留 regressions 的 负例留证 头部（BUG-708..712）随块搬入。
- 删除两个旧 spec；改了 3 篇 Note 的旧 spec 指针（含 notes-link / bare-path / live-pointer 三向），并重生成 `tests/BUG-COVERAGE.generated.md`（1517 行）。
合并后 74 个测试全过；补丁文件 4→2。

## 备选方案

- **只并一个**：两个同域，一起并省一轮；且两者无 hooks 冲突。
- **改 spec 名保留**：不解决「补丁文件归零」。

## 后果

- **买到**：cultivation 命令面测试集中为一份 1280→约 1800 行主 spec；少两个补丁文件。
- **付出**：4 篇 Note/击杀门禁的指针跟随更新；BUG-COVERAGE 重生成。
- **未覆盖**：剩 2 个补丁文件（workspace-fence-guard-edges、register-s3-ux-edge-paths）；cultivation-copy 695。

## 验证

- 合并 spec 74 绿；full `pnpm test`、verify、lint、typecheck 全绿；live-pointer-paths.spec 过。

相关：W5 [register-s3-ux-edge-paths 并回 company-hq.spec](2026-12-29-r2-w5-register-s3-edge-paths-merge.md)。
