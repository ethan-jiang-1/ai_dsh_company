# Agent Note: Wave 1 深化 Client 与 Host 高杠杆 Seam 并根治活缺陷与遗留面

Status: implemented

> Owns: `packages/company-pack/src/client/contract/use-scoped-async-load.ts`
> Pin: `tests/client/contract/use-scoped-async-load.spec.ts`
> Supersedes: 无

## 问题

Wave 0A/0B 收口后，源码仍有六类高杠杆结构债与活缺陷：

1. **有界结果与终态语义分裂**：6 处包装类型绕过 `Bounded<T>` 且 4 处截断静默丢失；5 处失败终态集合各自维护，`lib/presence/presence.ts` 漏判 `'interrupted'` 与 `'max-tokens'`；9 处 `useSessions` 投影订阅重复手写。
2. **资源加载与异步态重复且漏态**：`company-resources.tsx` 两处面板重复刷新逻辑；`useHqCollaborationData`、`useHqCharterData`、`live-matter-desk.tsx`、`company-guide.tsx` 与 `HqRulesLibraryCard` 在加载或读败时闪现空态或静默吞错。
3. **跨会话待办计划漂移（C1）**：`attention-source.ts`、`company-hq.tsx`、`AttentionTab.tsx` 三处各写一套扫描计划，存在空白根未跳过、`localStorage` 培养工坊键永久禁用 `sharedHistory`、`AttentionTab` 对未知 `jumpTo` fail-open、子代理身份未编入 `pulseKey` 等 5 处漂移。
4. **账本写与派生索引导出脱离串行锁（H3）**：`presented-domain.ts` 在 `store.write()` 后即释放锁，`regenerateCatalog()` 与 `exportNow()` 在锁外运行，并发下旧账本可覆盖新索引。
5. **工具守卫挂载样板散落（H1）**：宿主级 `tools.guard` / pre-execute 事件（见 `vendor/dsh/packages/core/tools/src/events.ts`）与逐代理 `injectEachAgent` 守卫在多处重复实现。
6. **死面板与遗留工作区文件台账滞留（C2-tail / H2）**：`PresencePanel`、`BudgetPanel`、`TasksPanel.tsx`、`ComposerStatusPill` 已无生产调用但仍占用源码、样式、双语文案与覆盖率基线；`presented-ledger.ts` 的工作区文件台账读写函数与 `catalog.ts` 回退路径仍在盘面驻留。

## 决定

1. **W1A（`f5cf3c36`）**：
   - 在 `packages/company-pack/src/lib/shared/bounded.ts` 增补 `emptyBounded<T>()` 与 `boundedFromCount<T>()`，迁移 6 处绕过包装类型并删除 4 个无界测试专用包装；修补 `company-resources.tsx`、`hq-loaders.ts`、`role-interface-card.ts` 四处静默截断（区分写侧 `cappedInterfaceTitles` 与读侧 `truncatedInterfaces`，`pulseTruncated` 期间禁用切换按钮）。
   - 在 `packages/company-pack/src/lib/presence/presence-status.ts` 收口 `FAILURE_TURN_ENDS` 与 `isFailureTerminal()`，替换 5 处散落集合，补齐 `presence.ts` 与 `session-events.ts` 漏判终态。
   - 在 `packages/company-pack/src/client/contract/workspace-text.ts` 导出无额外分配的 `useSessionProjectionValues()`（保留非 React 调用面 `useLeadCompanySessionPulse` 无 `useMemo`），并在 `company-resources.tsx` 提炼 `useRefreshableResource<T>` 统一两处资源页签。
2. **W1B（`fc5998ca`）**：
   - **H3**：在 `packages/company-pack/src/host/ledger/presented-domain.ts` 抽出无锁辅助与 `resolveAuditRel()`，导出 `ensureLedgerAndSync`、`recordLedgerAndSync`、`auditLedgerAndSync`，将 `[mutate -> write -> regenerateCatalog -> exportNow]` 纳入同一 `serializeStore` 临界区，接线 `src/index.ts` 与 `deliverables-command.ts`（保留测试注入 `options.audit` 旁路避免嵌套死锁）。
   - **C1**：将 `buildCatalogParentMap` / `attentionItemCwdOf` 迁入 `packages/company-pack/src/client/contract/attention-history.ts`（`attention-source.ts` 保留重导出），新增 `buildPendingHistoryPlan` 与 fail-closed `isAttentionItemInWorkspace`；`attention-source.ts` 排除工坊标题及持久化工坊会话（含子代理），`company-hq.tsx` 不再因 `localStorage` 旧键永久禁用 `sharedHistory`，`AttentionTab.tsx` 改走统一扫描计划与父链收口（`scopedLive` 同步走 `subagentCatalog`）。
   - **异步加载 Seam**：新增 `packages/company-pack/src/client/contract/use-scoped-async-load.ts`（同步作用域切换重置、单调序号、`AbortController`、可选 `keepDataOnRefresh`），接线 `hq-loaders.ts`、`live-matter-desk.tsx`、`company-guide.tsx`，并为 `useCultivationRecordSummaries` 增补 `loading` / `unreadable`，补齐 6 组对称双语加载与读败文案。
3. **W1C**：
   - **H1**：新增 `packages/company-pack/src/host/shared/tool-guard-attach.ts`，仅提炼 `attachHostToolGuard`（接线 `duty-tool-guard.ts` 与 `prd-gate.ts`）和 `attachAgentToolGuard`（接线 `team-seat-guard.ts` 与 `compliance-guards.ts`），不强并生命周期异构的 `tool-diet.ts` 与 `duty-agent.ts`。
   - **C2-tail**：删除零生产调用的 `PresencePanel`、`BudgetPanel`、`TasksPanel.tsx`（含样式文件）与 `ComposerStatusPill`，同步清理 45 对死双语文案、`tabs.module.css` / `ux-shared.module.css` 死规则及 `coverage-baseline.json` 中退场键；将 `BUG-336` 与 `BUG-354` 守卫迁移到活的 `activityText` 路径保留查杀力。
   - **H2**：移除 `presented-ledger.ts` 中 7 个遗留工作区文件台账符号（保留 `presented-ledger-legacy.ts`、`presentedFinalDrift`、`RUN_BUNDLE_PATHS.presented` 与写围栏），`catalog.ts` 去掉旧文件回退读，移除 `carrier-registry.ts` 中 `presented.write` 项，迁移对应单测并收紧 `HOST_CJK_RATCHET`。

## 备选方案

- **另造 `BoundedResult<T>` 重复既有 `Bounded<T>`**：否决。会制造影子原语并继续绕过 R1。
- **把 `tool-diet.ts` 与 `duty-agent.ts` 强并进同一个守卫模块**：否决。二者分别绑定 `tools.restrict` 与 `setup(agentCtx)` 异步 `PreToolDecision`，生命周期不同源。
- **直接删除 `presented-ledger-legacy.ts` 或 `RUN_BUNDLE_PATHS.presented` 写围栏**：否决。前者支撑旧目录兼容与哈希漂移，后者阻止模型越权写入遗留路径。
- **保留死面板只为维持旧覆盖率基线或旧 `BUG-nnn` 挂点**：否决。通过迁移 `BUG-336` / `BUG-354` 到活函数并用 `--drop` 退场已删文件键，保留查杀力而不养僵尸代码。

## 后果

- **买到的**：有界结果、终态判定、跨会话待办计划、作用域异步加载、账本同步锁与工具守卫挂载均收敛到单一深模块；修复 `presence.ts` 漏终态、C1 五处漂移、H3 并发错序与四处加载闪空，并消除四只死面板与旧文件台账包袱。
- **付出的代价**：`client/contract/` 增加一个薄加载 hook（`use-scoped-async-load.ts`），`host/shared/` 增加一个薄挂载辅助（`tool-guard-attach.ts`）；退场死面板与遗留台账同步刷新了 `BUG-COVERAGE.generated.md`、`coverage-baseline.json` 与 `HOST_CJK_RATCHET`。

## 验证

- 有界结果、终态、投影 hook 与资源刷新由 `tests/lib/shared/bounded.spec.ts`、`tests/lib/presence/presence-board.spec.ts`、`tests/client/contract/workspace-text.spec.ts` 与 `tests/client/ux/company-resources.spec.ts` 钉住。
- H3 串行锁、C1 统一计划与作用域异步加载由 `tests/host/ledger/presented-domain.spec.ts`、`tests/client/contract/attention-history.spec.ts`、`tests/client/wiring/attention-source.spec.ts`、`tests/client/tabs/attention-tab.spec.ts`、`tests/client/contract/use-scoped-async-load.spec.ts`、`tests/client/ux/company-hq.spec.ts`、`tests/client/ux/company-hub-tabs.spec.ts` 与 `tests/client/ux/company-guide.spec.ts` 钉住。
- H1、H2 与 C2-tail 由 `tests/host/shared/tool-guard-attach.spec.ts`、`tests/host/ledger/catalog.spec.ts`、`tests/host/contract/company-root-safety.spec.ts`、`tests/client/tabs/company-panels.spec.ts`、`tests/client/ux/ambient-chrome.spec.ts` 与 `tests/client/ui/client-css.spec.ts` 钉住。
- 破坏性反证：恢复 `serializeStore` 提前放锁会使 H3 并发用例转红；去掉 `useScopedAsyncLoad` 作用域切换重置会使异步测试闪现旧数据；让 `AttentionTab` 退回 fail-open 会使 Drift 3 用例转红；移除 `BUG-336` / `BUG-354` 断言会使 `bug-coverage` 门禁转红。
