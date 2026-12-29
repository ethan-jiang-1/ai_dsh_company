# Agent Note: W5 第二十刀——safe-file-edges.spec.ts 并回 safe-file.spec.ts

Status: implemented
Archived: 2026-12-29

> Owns: `tests/host/fs/safe-file.spec.ts#BUG-1023`
> Pin: `tests/host/fs/safe-file.spec.ts`
> Supersedes: 无

## 问题

W5 余项「16+ 补丁测试文件归零」：还能数到 6 个 `*-edge-paths` / `*-edges` / `*-regressions` 型补丁 spec（safe-file-edges、workspace-fence-guard-edges、agent-note-edges、cultivation-command-edges、cultivation-regressions、register-s3-ux-edge-paths）。它们与主 spec 同域、共享 fixture 概念，却各自复制 `temp`/`afterEach`。

## 决定

把原 safe-file-edges.spec.ts（381 行，已删）整块并回 `tests/host/fs/safe-file.spec.ts`：
- 复用主 spec 的 `made`/`temp`（把 `temp` 默认 prefix 改 `'safe-file-edges-'` 并接受无参调用）、`afterEach`；
- 合并 import（`existsSync` / `writeHostLocalText` / `RUN_BUNDLE_PATHS` / `vi`）；
- 删掉原 edges 文件。
合并后 26 个测试全过（原 265+? — 同集合）。补丁文件 6→5。

## 备选方案

- **清空「补丁文件」计数**：其余 5 个各有独立的测试宿主/类型（如 workspace-fence 的 `root/ws/other` 顶层变量与主 spec 冲突），逐个需要改名或重排；本轮只做最干净的一个。
- **只改名不合并**：不解决重复 fixture。

## 后果

- **买到**：`safe-file` 的边角断言与主判据同文件；少一个补丁文件与一组重复 fixture。
- **付出**：主 spec 从 264 → 约 620 行；读更集中。
- **未覆盖**：剩 5 个补丁文件、cultivation-copy 695。

## 验证

- `tests/host/fs/safe-file.spec.ts` 全绿；lint/verify 全绿。

相关：W5 [agent-note-edges 并回主 spec](2026-12-29-r2-w5-agent-note-edges-merge.md)。
