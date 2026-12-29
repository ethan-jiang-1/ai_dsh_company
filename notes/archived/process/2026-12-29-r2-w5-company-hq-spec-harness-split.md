# Agent Note: W5 第十二刀——company-hq.spec.ts 抽共享 harness + Round 3 拆出

Status: implemented
Archived: 2026-12-29

> Owns: `tests/client/ux/company-hq-harness.ts#mountHq`
> Pin: `tests/client/ux/company-hq-round3.spec.ts`
> Supersedes: 无

## 问题

`tests/client/ux/company-hq.spec.ts` 7,093 行：8 个 describe 共享一套本地 helper（`makeT` / `hqPageProps` / `mountHq` / `emptyCultivationFiles` / `emptyContextSources` 等）却无法被别的文件复用 → 拆文件时只能复制（`spec-duplicates` 门禁会红）。

## 决定

1. 新 `tests/client/ux/company-hq-harness.ts`（78 行）：导出 `CULTIVATION_COPY`、`makeT`、`HqPageProps`/`HqPageTestInput` 等类型、`HQ_VIEWS`、`hqIconProps`、`hqPageProps`、`hqSlotProps`、`passthroughSessionProvider`、`emptyCultivationFiles`、`mountHq`、`emptyContextSources`。
2. 把最后一个 describe（`HQ Round 3 与动作失败边界`，BUG-1212/1214/1215/1218）整块拆到 `tests/client/ux/company-hq-round3.spec.ts`（490 行），从 harness import；该文件头补 4 条 `// 负例留证`（`guard-red-record` 门禁要求）。
3. 两个文件里 50 个 unused import 自动清掉（eslint 驱动）。
- `company-hq.spec.ts` **7,093 → 6,544 行**（-549）。

## 备选方案

- **直接复制 helper 到新文件**：spec-duplicates 门禁红；不行。
- **一次拆完 8 个 describe**：每块依赖不同，先跑通「harness + 1 块」模式。

## 后果

- **买到**：spec 单文件 -549 行；后续 describe 可继续按同模式拆；harness 可复用。
- **付出**：新 2 个文件；`guard-red-record` 需要搬注释；unused import 清理。
- **未覆盖**：company-hq.spec.ts 仍 6,544 行（还有 7 个 describe），16+ 补丁测试文件未清零。

## 验证

- `tests/client/` 1305 全绿（含 company-hq.spec.ts + company-hq-round3.spec.ts 77 绿）；`pnpm dup` 0 clones；`pnpm verify` / lint / typecheck 全绿。

相关：W5 [company-hq.spec 拆 B3](2026-12-29-r2-w5-company-hq-spec-b3-split.md)。
