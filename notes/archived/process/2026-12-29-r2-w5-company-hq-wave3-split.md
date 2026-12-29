# Agent Note: W5 第十五刀——Wave S3 主 describe 按 it 切成 A/B/C 三个 spec

Status: implemented
Archived: 2026-12-29

> Owns: `tests/client/ux/company-hq-wave3-b.spec.ts#BUG-409`
> Pin: `tests/client/ux/company-hq-wave3-c.spec.ts`
> Supersedes: 无

## 问题

`tests/client/ux/company-hq.spec.ts` 4,386 行只剩一个 `Wave S3 CompanyHqPage & HqCultivationConversationSlot` describe（37 个 it + 1 个嵌套 describe）。

## 决定

按 it 边界切三段，各自包自己的 describe：
- main（`company-hq.spec.ts`，1,274 行）：基础/守卫（到 BUG-403 止）。
- `company-hq-wave3-b.spec.ts`（2,006 行）：W3 / 席位 / 工坊 / 四桶 / BUG-409..628 等。
- `company-hq-wave3-c.spec.ts`（1,149 行）：BUG-600 起 → 收件箱/签字/页签。
新文件补 harness、`happy-dom` env、`beforeEach(localStorage.clear)`；`guard-red-record` 抓到 BUG-409/410/446 的 `// 负例留证` 没随块走 → 搬到 B 文件头并压到 max-len ≤140；清 16 个 unused import。`company-hq.spec.ts` **4,386 → 1,274 行**（-3,112）。

## 备选方案

- **拆成 6-8 个小文件**：边界零碎；3 段先达成「单文件 ≤2,100 行」。
- **改 `describe` 共享 setup helper**：暂不需要，各块 beforeEach 只有一行。

## 后果

- **买到**：原 7,093 行巨无霸 spec → main 1,274 + 5 个分片（B 2,006 / C 1,149 / flows 1,297 / B3 901 / Round3 490）+ harness 78 = 6 文件。**所有 HQ spec ≤2,100 行**。
- **付出**：新增 2 个 spec 文件；3 条负例留证重写为短行；清 unused import。
- **未覆盖**：Wave3-B 仍 2,006 行；16+ 补丁测试文件；cultivation-copy 695 退役。

## 验证

- 6 个 HQ spec 77 绿、`tests/client/` 1305 全绿；`pnpm dup` 0 clones；typecheck/lint/verify 全绿。

相关：W5 [wave3-b2 拆出](2026-12-29-r2-w5-company-hq-wave3-b2-split.md)。
