# Agent Note: W5 第十六刀——wave3-b 再切一半出 wave3-b2.spec.ts

Status: implemented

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
