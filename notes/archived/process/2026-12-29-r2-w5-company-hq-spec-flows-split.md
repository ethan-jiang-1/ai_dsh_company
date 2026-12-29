# Agent Note: W5 第十四刀——company-hq.spec.ts 尾部 6 个 describe 拆出 company-hq-flows.spec.ts

Status: implemented
Archived: 2026-12-29

> Owns: `tests/client/ux/company-hq-flows.spec.ts#BUG-776`
> Pin: `tests/client/ux/company-hq-flows.spec.ts`
> Supersedes: 无

## 问题

B3 拆出后 `tests/client/ux/company-hq.spec.ts` 仍 5,662 行：除了开头 `Wave S3 CompanyHqPage & HqCultivationConversationSlot` 主块外，尾部还堆着 6 个独立 describe（`registerWaveS3Ux 2B branch coverage`、`2B-2 四桶分支补全`、`2B round1 UI`、`BUG-864`、`2026-12-25 coverage`、`BUG-1197`）。

## 决定

把这 6 个 describe 连块搬到 `tests/client/ux/company-hq-flows.spec.ts`（1,297 行），复用 harness；新文件补 `happy-dom` env、`beforeEach(localStorage.clear)`、`BUG-776` 的 `// 负例留证`（`guard-red-record` 门禁要求，原先在旧文件头）；清 14 个 unused import。`company-hq.spec.ts` **5,662 → 4,386 行**。

## 备选方案

- **只拆一个 describe**：改动碎；整段尾部是同一「2B flows」主题，一起搬。
- **把 Wave S3 主块也拆**：它是一整个 describe（4,200+ 行、大量 `it`）——下一步可按 it 分组切。

## 后果

- **买到**：-1,276 行；W5 测试瘦身累计：Round3 490 / B3 901 / flows 1,297 / harness 78。
- **付出**：新文件 1,297 行（仍偏大）+ 清 import + 负例留证搬 1 条。
- **未覆盖**：company-hq.spec.ts 4,386 行（Wave S3 主块）；16+ 补丁测试；cultivation-copy 695。

## 验证

- `tests/client/` 1305 全绿（HQ 四 spec 77 绿）；`pnpm dup` 0 clones；typecheck/lint/verify 全绿。

相关：W5 [company-hq.spec Wave3 A/B/C 拆](2026-12-29-r2-w5-company-hq-wave3-split.md)。
