# Agent Note: W5 第二十一刀——agent-note-edges.spec.ts 并回 agent-note-tree.spec.ts

Status: implemented
Archived: 2026-12-29

> Owns: `tests/tools/agent-note-tree.spec.ts#parseNoteEdges`
> Pin: `tests/tools/agent-note-tree.spec.ts`
> Supersedes: 无

## 问题

W5 余项「补丁测试文件归零」：旧 agent-note-edges spec（已删，191 行）与 `tests/tools/agent-note-tree.spec.ts`（147 行）同属 notes/ 判据面却各自一个 spec；前者是纯边角判据（Owns/Pin/Supersedes 解析），可并入同一文件的 notes 语法测试。

## 决定

把 agent-note-edges 整块（含它自己的 `root`/`surface`/`afterAll`）并到 `agent-note-tree.spec.ts` 尾部；合并 import（`afterAll`、`NOTE_EDGE_KEYS`/`edgeValue`/`headingSlug`/`noteEdgeProblems`/`parseNoteEdges`）；删原 edges 文件。`.github/workflows/ci.yml` 的 tests 白名单里去掉已删的旧 agent-note-edges spec（retired-path 抓到才改）。合并后 25 个测试全过；补丁文件 5→4。

## 备选方案

- **并入新建 agent-note.spec.ts**：不减少文件数；沿用 tree spec 作 notes 语义家。
- **改 ci 里的引用到 tree**：ci 本来就有 tree，删重即可。

## 后果

- **买到**：少一个补丁 spec + 一组重复 harness；notes 语法断言集中一处。
- **付出**：tree spec 147→~330 行；ci 白名单同步。
- **未覆盖**：剩 4 个补丁文件（workspace-fence-guard-edges、cultivation-command-edges、cultivation-regressions、register-s3-ux-edge-paths）、cultivation-copy 695。

## 验证

- `tests/tools/agent-note-tree.spec.ts` 25 绿；full `pnpm test`、verify、lint、typecheck 全绿。

相关：W5 [cultivation edges/regressions 并回主 spec](2026-12-29-r2-w5-cultivation-edge-regression-merges.md)。
