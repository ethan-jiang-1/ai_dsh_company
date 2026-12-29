# Agent Note: W5 第四刀——cultivation 错误文本原语抽出 cultivation-errors.ts

Status: implemented
Archived: 2026-12-29

> Owns: `packages/company-pack/src/host/cultivation/cultivation-errors.ts#cultivationErrnoCodeOf`
> Pin: `tests/host/cultivation/cultivation-command.spec.ts`
> Supersedes: 无

## 问题

`host/cultivation/cultivation.ts` 1675 行：errno/失败回执文本的 4 个 helper（`cultivationErrnoCodeOf` / `cultivationFailureReason` / `cultivationIoErrnoText` / `unsafeCultivationErrorText`）与命令语义混在一个文件。

## 决定

新建 `host/cultivation/cultivation-errors.ts`（74 行），搬走 4 个 helper（新文件另定义了同形的 `CultivationText`；cultivation.ts 里那份仍在，为重复声明）；cultivation.ts import + re-export 保持原导出名（tests 的 import 路径不变）。连带修正：
- `HOST_CJK_RATCHET`：cultivation.ts 222→216；新文件 6。
- `packages/company-pack/package.json` files 加 `lib/types/host/cultivation/cultivation-errors.d.ts`（pack-files d.ts 闭包）。
- `tests/host/cultivation/cultivation-command.spec.ts` 的 BUG-663 源码断言改读新文件。
- `cultivation.ts` 1675 → 1609 行。

## 备选方案

- **搬整个 command handler**：依赖太多；先搬纯文本 helper。
- **不更新 ratchet**：新文件 CJK 0 基线 → 红；必须跟着搬（已实测）。

## 后果

- **买到**：cultivation.ts -66 行；错误文案层独立可测。
- **付出**：ratchet 两行、package files 一行、BUG-663 断言路径。
- **未覆盖**：cultivation 的命令 handler 本体（1609 行）未拆；company-hq.tsx / 组件本体 / 测试瘦身。

## 验证

- `tests/host/cultivation/` 全绿；`pnpm lint` / `pnpm dup`（0 clones）/ `pnpm verify` 全绿。

相关：W5 [hq-section-store 抽出](2026-12-29-r2-w5-hq-section-store-extraction.md)。
