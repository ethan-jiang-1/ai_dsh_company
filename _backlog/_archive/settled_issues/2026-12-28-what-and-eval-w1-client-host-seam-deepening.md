---
status: 已结
opened: 2026-12-28
---

# 推敲：Wave 1 — Client 与 Host 高杠杆 Seam 深化及活缺陷根治

> 立卡：2026-12-28 ｜ 状态：已结 ｜ 类型：Task ｜ 毕业：做 ｜ 可关闭：是 ｜ 审查：agent（并行双轴独立只读盲审 Standards+Spec，BLOCKER=0）
>
> **结论/去向**：note — [implemented Note](../../../notes/implemented/architecture/2026-12-28-wave1-client-host-seam-deepening.md)

**问题与期望结果：** 按二轮 HEAD `bcc8b1be` 一手核真结果，分三子波次（W1A / W1B / W1C）深化 Client 与 Host 的高杠杆深模块 Seam，同时根治 `presence.ts` 漏终态、`C1` 三处历史漂移、异步加载态缺失与 `H3` 并发竞态，清理死面板与遗留文件台账。**已于 2026-12-28 完成 W1A（`f5cf3c36`）、W1B（`fc5998ca`）与 W1C 全部落地、验证与归档。**
**当前情况：** 代码、测试、基线、`implemented Note` 与契约指针均已收口。
**未决问题：** 无（本卡里程碑已收口；Wave 2 见对应活跃卡）。
**下一步：** 推进 Wave 2（叠层补丁测试合并、技能去冗减负与研究归档收口）。

## 范围与排除项

- **W1A（`Bounded<T>` + `presence.ts` 终态 + `C3`）**：复用既有 `lib/shared/bounded.ts` 的 `Bounded<T>` 增补 `boundedFromCount<T>`，迁移 6 个绕过 R1 的包装类型并修补 4 处静默截断泄漏；统一 `FAILURE_TURN_ENDS` 与 `isFailureTerminal` 修复 `lib/presence/presence.ts` 漏判 `'interrupted'` / `'max-tokens'`；提取 `useSessionProjectionValues` 替代 9 处重复订阅；在 `client/ux/company-resources.tsx` 提取 `useRefreshableResource` 与 `makeResourceReloader`（`C3`）。
- **W1B（`C1` + `useScopedAsyncLoad` + `H3`）**：在 `client/contract/` 构建统一 `buildPendingHistoryPlan` + `isAttentionItemInWorkspace` 修复 `attention-source.ts` / `company-hq.tsx` / `AttentionTab.tsx` 的 5 处漂移；提取 `useScopedAsyncLoad<T>` 补齐 4 处缺失异步加载态；在 `host/ledger/presented-domain.ts` 用 `ensureLedgerAndSync` / `recordLedgerAndSync` / `auditLedgerAndSync` 包住 `[mutate -> write -> regenerateCatalog -> exportNow]` 消除竞态（`H3`）。
- **W1C（`H1` + `C2-tail` + `H2`）**：在 `host/shared/tool-guard-attach.ts` 提炼两套小型 guard 挂载辅助（不强并 `tool-diet` / `duty-agent`）；清理零生产调用死面板（`PresencePanel`、`BudgetPanel`、`TasksPanel.tsx`、`ComposerStatusPill`）并同步基线；两步删除 `presented-ledger.ts` 遗留工作区文件台账并收紧 `HOST_CJK_RATCHET`。
- **明确排除**：零改动 `vendor/dsh/`；零新增第 59 道门禁；严禁新建 `BoundedResult<T>` 重复既有 `Bounded<T>`；遵守 `src-layering` 零跨域边与 `pack-shape` 5 文件 `.d.ts` 闭环。

## 已知与未决

- **研究出处**：[what-and-eval-not-how-harvest](../../research/what-and-eval-not-how-harvest/README.md)（重点见 [二轮勘误](../../research/what-and-eval-not-how-harvest/2026-12-28-round2-primary-source-verification-and-corrections.md)）。
- **历史 ADR 核对**：涉及 `src/README.md`、`docs/contracts/client-ui.md`、`docs/contracts/host-and-lib.md`；遵守 `4cef4248` / `80fbdda0` 之后的既有 `Bounded<T>` 与两页签边界。

## 方案与取舍

- **复用既有 `Bounded<T>` 而非另造 `BoundedResult<T>`**：避免影子原语与 R1 绕过。
- **拆分 `H1` 为宿主/单代理两种薄辅助而非强并 `tool-diet`/`duty-agent`**：尊重 `tools.restrict` 与 `setup(agentCtx)` 的真实生命周期差异。
- **共享 Client Seam 落 `client/contract/` 或 `lib/`**：保持 `src-layering` 客户端兄弟域零交叉引用。

## 验收标准

| 命令 | 断言 | 红形态 |
|---|---|---|
| `pnpm build:client && pnpm typecheck && pnpm lint && pnpm verify` | 构建、全部 tsconfig、静态审计 R1–R5（含 `--strict-surplus`）、`src-layering` 与 `pack-shape` 全绿 | 出现跨域边、新 CJK、未消费 `Bounded` 或 `.d.ts` 泄漏即红 |
| `pnpm test && pnpm coverage:ratchet` | 全量 keyless 回归与覆盖率棘轮通过（退场死文件走 `--drop`） | 终态误判、`C1` 漂移、`H3` 竞态或覆盖率无故下降即红 |
| `source tools/dev/env.sh && pnpm exec tsx checks/lanes/client-load.entry.ts && pnpm smoke:surface` | 真客户端装配、隔离 UI 场景与表面烟雾通过 | 插件加载异常、槽位残留或 UI 布局破损即红 |

## 落地证据

- **W1A（`f5cf3c36`）**：`Bounded<T>` 统一与 4 处静默截断修复、`FAILURE_TURN_ENDS` / `isFailureTerminal()`、`useSessionProjectionValues`、`useRefreshableResource<T>`；全量验证、覆盖率棘轮、`client-load` 与双轴盲审 `BLOCKER=0`。
- **W1B（`fc5998ca`）**：`H3` 原子账本同步锁（`ensureLedgerAndSync` / `recordLedgerAndSync` / `auditLedgerAndSync`）、`C1` 统一扫描计划与 fail-closed 工作区收口（修齐 5 处漂移）、`useScopedAsyncLoad<T>` 补齐 4 处加载与读败态；`build:client`、`typecheck`、`lint`、`verify`（58/58）与 `notes:audit --strict` 全绿。
- **W1C**：`H1` `host/shared/tool-guard-attach.ts`（两套薄辅助，不强并 `tool-diet`/`duty-agent`）、`C2-tail` 删除四只死面板并保留 `BUG-336`/`BUG-354`、`H2` 删除 7 个遗留文件台账符号并收紧 `HOST_CJK_RATCHET`；统一刷新 `BUG-COVERAGE.generated.md`、`coverage-baseline.json`（仅 `--drop` 已删 `TasksPanel.tsx`），并完成 Wave 1 全量验证、真实浏览器检查与双轴盲审收口。

## 关闭条件

- W1A / W1B / W1C 均完成红→绿验证、并行双轴独立盲审 `BLOCKER=0`、原子提交并产出 `implemented Note` 后迁入 `_archive/settled_issues/`（已满足）。
