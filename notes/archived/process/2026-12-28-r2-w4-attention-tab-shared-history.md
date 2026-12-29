# Agent Note: AttentionTab 接 switchableHistory——覆盖时删 15s 轮询

Status: implemented
Archived: 2026-12-29

> Owns: `packages/company-pack/src/client/tabs/AttentionTab.tsx#AttentionTab`
> Pin: `tests/client/tabs/attention-tab.spec.ts`
> Supersedes: 无

## 问题

`AttentionTab` 自带一套跨会话历史扫描与 `HISTORY_REFRESH_MS = 15_000` 定时轮询，与 HQ 的 `switchableHistory`（共享历史）是第 3 套引擎：同一工作区同一批会话被重复读、边界横幅各算各的。

## 决定

把 `switchableHistory` 从 `client/index.ts` → `registerCompanyTabsWiring` → `CompanyTabRegistrationData.sharedHistory` → `OpsHubTab`/`LiveMatterDesk` → `AttentionTab` 的 `sharedHistory` prop 一路穿下去（都可选，旧测试桩不破）。`AttentionTab` 用 `useSyncExternalStore` 订阅；当 `ready && cwd === hostCwd` 时：`hist` 取共享快照的 `items` / `boundary`，`boundaries` 改用共享 boundary（candidates/asksCapped/window/failed/subagentsCapped），`historyLoading=false`，原生效直接 return（不再建 15s 定时器与 pageHistory 扫描）。

## 备选方案

- **保留轮询、只去除重复读**：两套引擎仍在；不选。
- **只是把 15s 定时器删掉，靠 pulse 触发**：共享历史缺席时（未 subscribe）会无数据；用"覆盖才跳过"更稳。

## 后果

- **买到**：共享历史覆盖时无重复扫描/轮询，边界由同一快照来；`AttentionTab` 不再是第 3 套引擎。
- **付出**：一条新的 prop 穿 4 层；共享快照边界字段映射（scanned 由 candidatesTotal−failed 推）。
- **未覆盖**：sharedHistory 未覆盖时仍走原扫描+15s（回退路径保留）；真 client-load 未跑。

## 验证

- `tests/client/tabs/attention-tab.spec.ts`：sharedHistory 覆盖时共享条目上屏且 `pageHistory` 未被调用。
- `tests/client/tabs/company-tab-registration.spec.ts`：既有 66 测试绿。
- `pnpm verify` / `pnpm lint` / `pnpm typecheck` 全绿。

相关：W4 [dup zero 共享 hook/scanner](2026-12-29-r2-w4-dup-zero-shared-hooks-and-title-scanner.md)。
