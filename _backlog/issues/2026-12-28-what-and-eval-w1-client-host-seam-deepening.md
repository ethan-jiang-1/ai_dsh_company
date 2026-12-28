---
status: 推敲中
opened: 2026-12-28
---

# 推敲：Wave 1 — Client 与 Host 高杠杆 Seam 深化及活缺陷根治

> 立卡：2026-12-28 ｜ 状态：推敲中 ｜ 类型：Task ｜ 毕业：做 ｜ 可关闭：否
>
> **结论/去向**：note — 待落地后在 `notes/implemented/architecture/` 新建并成链

**问题与期望结果：** 按二轮 HEAD `bcc8b1be` 一手核真结果，分三子波次（W1A / W1B / W1C）深化 Client 与 Host 的高杠杆深模块 Seam，同时根治 `presence.ts` 漏终态、`C1` 三处历史漂移、异步加载态缺失与 `H3` 并发竞态，清理死面板与遗留文件台账。
**当前情况：** 研究阶段已完成全部源码位置核真；待 Wave 0B 收口后进入 W1A 实施。
**未决问题：** 需在实施前逐文件复核 `C1` / `C2-tail` / `H2` 在最新 HEAD 下的引用闭环与覆盖率影响。
**下一步：** Wave 0B 提交后切回规划模式，生成 W1A→W1B→W1C 文件级执行计划并按子波次原子提交。

## 范围与排除项

- **W1A（`Bounded<T>` + `presence.ts` 终态 + `C3`）**：复用既有 `lib/shared/bounded.ts` 的 `Bounded<T>` 增补 `boundedFromCount<T>`，迁移 6 个绕过 R1 的包装类型并修补 4 处静默截断泄漏；统一 `FAILURE_TURN_ENDS` 与 `isFailureTerminal` 修复 `lib/presence/presence.ts` 漏判 `'interrupted'` / `'max-tokens'`；提取 `useSessionProjectionValues` 替代 9 处重复订阅；在 `client/ux/company-resources.tsx` 提取 `useRefreshableResource` 与 `makeResourceReloader`（`C3`）。
- **W1B（`C1` + `useScopedAsyncLoad` + `H3`）**：在 `client/contract/` 构建统一 `buildPendingHistoryPlan` + `usePendingHistory` 修复 `attention-source.ts` / `company-hq.tsx` / `AttentionTab.tsx` 的 5 处漂移；提取 `useScopedAsyncLoad<T>` 补齐 5 处缺失异步加载态；在 `host/ledger/presented-domain.ts` 用 `commitPresentedUpdate` 包住 `[mutate -> write -> regenerateCatalog -> exportNow]` 消除竞态（`H3`）。
- **W1C（`H1` + `C2-tail` + `H2`）**：在 `host/shared/tool-guard-attach.ts` 提炼两套小型 guard 挂载辅助（不强并 `tool-diet` / `duty-agent`）；清理零生产调用死面板（`PresencePanel`、`BudgetPanel`、`TasksPanel.tsx`、`ComposerStatusPill`）并同步基线；两步删除 `presented-ledger.ts` 遗留工作区文件台账并收紧 `HOST_CJK_RATCHET`。
- **明确排除**：零改动 `vendor/dsh/`；零新增第 59 道门禁；严禁新建 `BoundedResult<T>` 重复既有 `Bounded<T>`；遵守 `src-layering` 零跨域边与 `pack-shape` 5 文件 `.d.ts` 闭环。

## 已知与未决

- **研究出处**：[what-and-eval-not-how-harvest](../research/what-and-eval-not-how-harvest/README.md)（重点见 [二轮勘误](../research/what-and-eval-not-how-harvest/2026-12-28-round2-primary-source-verification-and-corrections.md)）。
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

## 关闭条件

- W1A / W1B / W1C 均完成红→绿验证、并行双轴独立盲审 `BLOCKER=0`、原子提交并产出 `implemented Note` 后迁入 `_archive/settled_issues/`。
