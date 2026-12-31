# Agent Note: HQ 首批加载不把未就绪写成 0 待拍板

Status: implemented

> Owns: `packages/company-pack/src/client/ux/company-hq.tsx#hqChromePending`
> Pin: `tests/client/ux/company-hq-full-screen-ux.spec.ts`
> Supersedes: 无

> 2026-12-31；现行合同 = [`docs/contracts/client-ui.md`](../../../docs/contracts/client-ui.md)。

## 问题

首进 HQ 实测：1.0s 摘要为 `0 待拍板 · 0 项推进中`，2.5s 变 `3 项推进中`，4.5s 才变 `1 项待你拍板`；工作区/公司盘也短暂显示「暂无会话」「未初始化公司盘」。这正是把 `[]` 默认值当确定事实（见 research:ui-e2e-adjustment-audit 的 C3）。`SessionListState.phase`（`pending|ready`）、workspace snapshot 的 `phase` 与 `effectiveHistoryLoading` 已存在，但摘要没有读它们。

## 决定

- `CompanyHqPage` 读 `useSessions(state => state.phase)`，并用 `useWorkspacePhase(useWorkspaces)` 安全读可选 workspace hook 的 `phase`；定义 `hqChromePending = sessionListPhase === 'pending' || workspacePhase === 'pending'`。
- `overviewBriefLine` 在 `hqChromePending || effectiveHistoryLoading` 为真时只显示 `hq.brief.loading`（`data-hq-brief-loading`），不输出任何待拍板/推进中/高管就绪数字；ready 且加载完才恢复既有整行数字。
- overview 正文同一条件下只渲染 `hq.brief.loading` 的加载块（`data-hq-overview-loading`），不再先把空盘欢迎区（`data-hq-day0-welcome`）当事实亮出。
- `companyScopeControl` 在 `hqChromePending` 时不渲染，避免把未知当前盘说成「未初始化公司盘」。
- 不改 vendor 侧栏的「暂无会话」；只修本包可读的 HQ 摘要与公司盘标题。

## 备选方案

- 改文案为「0（加载中）」：仍把 0 当事实，流式数字不可信。
- 用定时器延迟 3 秒再显示：是猜时间，列表快时假空转、慢时假零仍出现。
- 把 `hqPendingBounded` 直接当 loading：它同时表示边界截断/失败，语义会变形，因此新增派生而不是偷用它。

## 后果

- 买到：pending→ready 不再先给假 0，真无会话（ready+空）仍是原来的 0 空态；公司盘标题不在加载时误报。
- 付出：HQ 首屏比原来多一条统一的加载态文案；读取 baseline 依赖 `phase` 字段（测试 fake 缺字段时按 ready 兼容处理）。

## 验证

- [`tests/client/ux/company-hq-full-screen-ux.spec.ts`](../../../tests/client/ux/company-hq-full-screen-ux.spec.ts) 新增 pending→ready 测试（pending 含 `data-hq-brief-loading` 且无 0 数字，ready 后回旧文案）。
- 真窗复验：1.0s/1.5s 为「正在读取公司状态…」，2.0s 后出现 `1 项待你拍板 · 3 项推进中 · 6 位高管就绪`，无「0 待拍板/0 项推进中」。
