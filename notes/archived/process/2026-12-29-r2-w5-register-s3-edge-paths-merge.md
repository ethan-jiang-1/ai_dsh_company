# Agent Note: W5 第二十三刀——register-s3-ux-edge-paths.spec.ts 并回 company-hq.spec.ts

Status: implemented
Archived: 2026-12-29

> Owns: `tests/client/ux/company-hq.spec.ts#workspaceFileExists`
> Pin: `tests/client/ux/company-hq.spec.ts`
> Supersedes: 无

## 问题

W5 余项「补丁测试文件归零」：旧 register-s3-ux-edge-paths spec（已删）（73 行）只测 `registerWaveS3Ux` 两处边界（main 槽 `workspaceFileExists` 真走 workspaceFiles.list；mainView 的孤儿 subagent 不崩）。它依赖的 harness/imports 与 `company-hq.spec.ts` 完全同源（`createCompanySlotRuntime`、`registerWaveS3Ux`、`createStartupHandlers`、`HQ_VIEWS` 等已在主 spec）。

## 决定

把该 edge spec 的 `describe('registerWaveS3Ux 边界补测')` 整块并到 `company-hq.spec.ts` 尾部；不再重复 import 与 `HQ_VIEWS` 定义（用 harness 导出的同一份）。删旧文件；修 active research doc 里被 bare-path 抓到的 旧 register-s3-ux-edge-paths spec（已删） 反引号引用（改成不加反引号并注明已并回）。合并后 `company-hq.spec.ts` 16 个测试全过；补丁文件 2→1。

## 备选方案

- **并到 company-hq-flows 等分片**：都行；main spec 本就有 registerWaveS3Ux 的 BUG-398 用例，主题最近。
- **保留 edge 文件只剩 1 个**：目标未达；继续并。

## 后果

- **买到**：只剩 1 个补丁文件（workspace-fence-guard-edges）；registerWaveS3Ux 断言集中。
- **付出**：main spec 尾部多 70 行；一条 research doc 的历史指针改写。
- **未覆盖**：workspace-fence-guard-edges（顶层 `root/ws/other` 与主 spec 冲突需改名）、cultivation-copy 695。

## 验证

- `tests/client/ux/company-hq.spec.ts` 16 绿；full `pnpm test`、verify、lint、typecheck 全绿。

相关：W5 [workspace-fence-guard-edges 并回主 spec](2026-12-29-r2-w5-workspace-fence-guard-edges-merge.md)。
