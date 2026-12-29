# Agent Note: W5 第十三刀——company-hq.spec.ts 的 B3 大块拆出 company-hq-b3.spec.ts

Status: implemented
Archived: 2026-12-29

> Owns: `tests/client/ux/company-hq-b3.spec.ts#BUG-1189`
> Pin: `tests/client/ux/company-hq-b3.spec.ts`
> Supersedes: 无

## 问题

`tests/client/ux/company-hq.spec.ts` 仍 6,544 行，其中末尾 `B3 · HQ 跨 scope 状态、错误态与席位路由` 一个 describe 就近 900 行（6 个 BUG 守卫）。

## 决定

把 `B3` describe（含它前面的 6 条 `// 负例留证`、`5370` 起）整块拆到 `tests/client/ux/company-hq-b3.spec.ts`（901 行），复用 `company-hq-harness.ts`；新文件加 `happy-dom` env、`beforeEach(localStorage.clear)`；enclosing import 按使用筛出、清 14 个 unused import。`company-hq.spec.ts` **6,544 → 5,662 行**。

## 备选方案

- **先拆更小的 describe**：B3 是最大自洽块，先拿它验证 harness 复用模式可扩展。
- **不动原文件只加新文件**：spec-duplicates 会红；必须搬走。

## 后果

- **买到**：-882 行；W5 测试瘦身从 1 块扩到 2 块（Round3 490 + B3 901）；原 spec 剩 5,662 行/6 个 describe。
- **付出**：新文件 901 行；再清一次 unused import。
- **未覆盖**：company-hq.spec.ts 5,662 行、16+ 补丁测试、cultivation-copy 695。

## 验证

- `tests/client/` 1305 全绿（HQ 三 spec 合计 77 绿）；`pnpm dup` 0 clones；`pnpm verify` / lint / typecheck 全绿。

相关：W5 [company-hq.spec 拆 flows](2026-12-29-r2-w5-company-hq-spec-flows-split.md)。
