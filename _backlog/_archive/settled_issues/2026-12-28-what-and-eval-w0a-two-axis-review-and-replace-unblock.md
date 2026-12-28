---
status: 已结
opened: 2026-12-28
---

# 推敲：Wave 0A — 并行双轴盲审、领域词表与 `Replace, don't layer` 工具解除阻塞

> 立卡：2026-12-28 ｜ 状态：已结 ｜ 类型：Task ｜ 毕业：做 ｜ 可关闭：是 ｜ 审查：agent（并行双轴独立只读盲审 Standards+Spec，BLOCKER=0）
>
> **结论/去向**：note — [implemented Note](../../../notes/implemented/process/2026-12-28-what-and-eval-two-axis-review-and-replace-unblock.md)

**问题与期望结果：** 消化 `06-what-and-eval-not-how` 思想与二轮一手源码审计结果，建立审查态 `CODING_STANDARDS.md` 与零实现细节 `GLOSSARY.md`，将 `docs/policy.md §P5` 升级为并行双轴独立只读盲审，瘦身重复流程文档，并修掉阻碍 `Replace, don't layer` 的 3 处真实工具缺陷。**已于 2026-12-28 提交至 `dc31cba0` 并完成独立盲审收口。**
**当前情况：** 已全部交付、通过全量 keyless 验证并归档。
**未决问题：** 无。
**下一步：** 延续推进 Wave 0B（Verifier 救治与 Eval 升级）、Wave 1 与 Wave 2 活跃问题卡。

## 范围与排除项

- **范围内**：根 `CODING_STANDARDS.md` / `GLOSSARY.md`（登记进 `asset-lanes.ts` 与 `docs-only.ts`）、`docs/policy.md §P5` 并行双轴盲审、`AGENTS.md` 薄指针、`close-out-definition/SKILL.md` 与 `_backlog/methods/bug-fix.md` 减负、以及 3 处工具修复（`coverage-baseline.ts`、`company-static-audit.ts`、`live-pointer-paths.spec.ts`）。
- **明确排除**：零改动 `vendor/dsh/`；零新增第 59 道门禁；零修改 `packages/company-pack/` 运行时代码。

## 已知与未决

- **研究出处**：[what-and-eval-not-how-harvest](../../research/what-and-eval-not-how-harvest/README.md)（二轮 4 路一手源码深审勘误）。
- **历史 ADR 核对**：遵守 `policy.md §P0/§P2` 与 `notes/rejected/process/2026-12-27-mechanical-comment-stripping-shadow-budgets-and-debate-proof.md`，保留全部 `BUG-NNN` 注释与既有门禁上限 58。

## 方案与取舍

- **新建 `CODING_STANDARDS.md` 与 `GLOSSARY.md` 而非并入 `AGENTS.md`**：`AGENTS.md` 受 8 KB 预算硬限且属常驻入口；将审查规范与领域词表拆到按需文件，避免常驻膨胀。
- **就地修复 3 处 `Replace, don't layer` 工具缺陷而非绕过门禁**：修正 `--drop` 同名误拦、`--prune` 孤儿豁免元数据清理与 `.spec.tsx` 活指针截断，为 Wave 1/2 的合并删旧测试扫清机械障碍。

## 验收标准

| 命令 | 断言 | 红形态 |
|---|---|---|
| `pnpm typecheck && pnpm lint` | 全部 tsconfig 面与 `company-static-audit --strict-surplus` 零违规 | 类型错误或审计违规即红 |
| `pnpm verify && pnpm notes:audit --strict` | 58/58 门禁通过（仅允许非发版期 `WARN dist-freshness`），0 死路径/孤儿 Note | 门禁失配、超字节预算或未挂链 Note 即红 |
| `pnpm test tests/tools/coverage-baseline.spec.ts tests/tools/company-static-audit.spec.ts tests/repo/docs/ tests/repo/budget/asset-lanes.spec.ts tests/repo/release/docs-only.spec.ts` | `--drop` 同名修复、`--prune` 元数据保护与 `.spec.tsx` 活指针单测全绿 | 回退任一修复或误删默认基线即红 |

## 落地证据

- **提交与改动面**：提交 `dc31cba0`（22 files changed）；新增 `CODING_STANDARDS.md`、`GLOSSARY.md` 与 `notes/implemented/process/2026-12-28-what-and-eval-two-axis-review-and-replace-unblock.md`；修改 `docs/policy.md`、`AGENTS.md`、`.agents/skills/close-out-definition/SKILL.md`、`_backlog/methods/bug-fix.md`、`checks/lib/coverage-baseline.ts`、`checks/lib/company-static-audit.ts`、`tests/repo/docs/live-pointer-paths.spec.ts`、`tools/lib/core/asset-lanes.ts` 与 `tools/lib/release/docs-only.ts`。
- **实跑命令与结果**：`pnpm typecheck`、`pnpm lint`（scanned=282 violations=0）、`pnpm verify`（58/58 PASS，1 预期 `WARN dist-freshness`）、`pnpm notes:audit --strict`、targeted `pnpm test`（19/19 files, 224/224 passed）与 `pnpm test:checks tests/checks/audit-scripts.test.ts tests/checks/verify-cli.test.ts`（20/20 passed）全绿。
- **独立盲审**：并行双轴只读盲审（Standards + Spec+Interrogate）发现 1 个 blocker（内存 `options.baselines` 路径误触默认基线文件）及多条建议，全部修复并补回归测试后复验 `BLOCKER=0`。

## 关闭条件

- 全部改动落库提交、验证全绿、并行双轴盲审 `BLOCKER=0` 且 `implemented Note` 已成链（已满足）。
