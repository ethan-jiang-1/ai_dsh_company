# Agent Note: W5 第十六刀——wave3-b 再切一半出 wave3-b2.spec.ts

Status: implemented
Archived: 2026-12-29

> Owns: `tests/client/ux/company-hq-wave3-b2.spec.ts#BUG-446`
> Pin: `tests/client/ux/company-hq-wave3-b2.spec.ts`
> Supersedes: 无

## 问题

上一刀后 `company-hq-wave3-b.spec.ts` 仍 2,006 行（3 个文件里最大），超过 W5 期望的 200–600 行高内聚甜点区。

## 决定

在 `it('Day-0 空总部…')` 边界把 wave3-b 切成两半：前半留 `company-hq-wave3-b.spec.ts`（875 行：W3/P1.6/P2/S1/BUG-409/410/415/445 等）；后半新 `company-hq-wave3-b2.spec.ts`（1,149 行：Day-0 / 工坊会话 / V6.5 / S2 / S4 / S4b 等）。新文件补 harness、`happy-dom` env、`beforeEach`，并把 BUG-446 的 `// 负例留证` 复制到 b2 头（`guard-red-record` 抓到缺失）；清 6 个 unused import。

## 备选方案

- **wave3-b 不再切**：2,006 行仍是「大文件」；继续按 it 边界切。
- **三刀切成 ~700×3**：当前一刀已到 1,149 上限以下，足够。

## 后果

- **买到**：HQ 7 个 spec 全部 ≤1,297 行（最大 wave3-c 1,149 / b2 1,149；最小 main 1,274? main 1274 仍是最大）。原 7,093 → 7 文件 + harness。
- **付出**：再新增 1 个 spec；BUG-446 留证双份。
- **未覆盖**：16+ 补丁测试、cultivation-copy 695 退役、双轴盲审。

## 验证

- 7 个 HQ spec 77 绿、`tests/client/` 1305 全绿；`pnpm dup` 0 clones；typecheck/lint/verify 全绿。

## 双轴盲审（W5 全段 93e3bca8..HEAD）修复续记

- BLOCKER 1：release sanitizer 的 .d.ts 清单（`files` / `keep` / `cleanTargets` 三处）未含 `cultivation-errors.d.ts` → 补上（`tools/lib/release/shipped-shape.ts`），`tests/repo/release/shipped-shape.spec.ts` 76 绿。
- BLOCKER 2：HQ spec 拆分后 `tests/BUG-COVERAGE.generated.md` 未重生成 → `pnpm exec tsx tools/repo/bug-coverage.ts --write`；full `pnpm test` 5239 / 467 files 绿。
- MINOR：`company-resources.tsx` 恢复 `MotionDossierInjected` / `MotionDossierTabProps` re-export；docs（src/README wiring 补 title-wiring、host/README 补 cultivation-errors、locale README、host-and-lib、probe 注释）同步；3 篇 W5 Note 的失真句已改。
- MAJOR：`coverage-ratchet` 17 项红（W1–W5 累积）后续已补齐 —— 见 [company-hq coverage 补齐](2026-12-29-r2-w5-company-hq-coverage-closure.md)；`--update` 已锁基线，ratchet PASS。

相关：W5 [locales 死键归零](2026-12-29-r2-w5-locale-dead-keys-removal.md)。

相关：W5 [company-hq coverage 补齐](2026-12-29-r2-w5-company-hq-coverage-closure.md)。
