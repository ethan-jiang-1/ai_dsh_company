---
status: 已结
opened: 2026-12-31
---

# 推敲：HQ 首批加载不得把「尚未读到」说成 0 待拍板 / 0 项推进中

> 立卡：2026-12-31 ｜ 状态：已结 ｜ 类型：Feature ｜ 毕业：做 ｜ 可关闭：是 ｜ 审查：agent（独立盲审，Standards+Spec BLOCKER=0）
>
> **结论/去向**：note — [Note](../../../notes/implemented/feature/2026-12-31-hq-loading-state-honesty.md)

**问题与期望结果：** 真实窗口首次进入 HQ，1.0s 的摘要显示 `0 待拍板 · 0 项推进中`，2.5s 变 `3 项推进中`，4.5s 才变 `1 项待你拍板`；工作区也会先显示「暂无会话」「未初始化公司盘」。期望：异步列表/历史尚未 ready 时，HQ 的同一条摘要不能扮演确定事实；应给明确的读取态，ready 后再显示真实数字。要修的是状态语义，不是给这一处文案加个延迟。

**当前情况：** [研究题名页](../research/ui-e2e-adjustment-audit/README.md) C3 的 4 个时间点来自同一 context；`SessionListState.phase`（`pending|ready`）与 `deriveHqEffectiveHistory().loading` 已经存在，但 `overviewBriefLine` 直接用 `pendingItems.length` / `formalSessionEntries.length`；`HqCompanyScopeMenu` 在 `effectiveCompanyCwd` 为空时显示「未初始化公司盘」。

**下一步：** 先查清 `session list phase`、`workspace phase`、`effectiveHistoryLoading` 各自何时切换，做一个最小状态实验（记录 1/2.5/4.5s 三个点），再把「未 ready 显示什么」统一到同一个派生状态。

## 范围与排除项

- **范围内**：HQ overview 的摘要/角标（待拍板、推进中、高管就绪）与公司盘标题整数；用已有 `phase` 与 `effectiveHistoryLoading` 建立统一 `loading` 派生；测试覆盖 pending→ready 的两种画面。
- **排除项**：不改 vendor/dsh 的侧栏「暂无会话」渲染（上游只读）；不改历史扫描策略、不缩短等待时间；不新增 Host RPC；不碰 404 `changes.summary`（另列未定性）。
- 若公司盘标题由异步 workspace 源单独驱动，只修本包可读的 `HqCompanyScopeMenu` 显示；上游侧栏行为只做诊断记录。

## 已知与未决

- `SessionListPhase` 在 `vendor/dsh/packages/api/session-controller/src/client/sessions/manager.ts` 定义 `pending | ready`；`useSessions(state => state.phase)` 可直接读。workspace snapshot 也有 `phase`（`useWorkspaces` 快照里看到）。
- 现有 `hqPendingBounded` 已有「边界不完整」含义，不能直接拿来当「加载中」文案；需要新的派生名和 copy，避免把「已扫描但被截断」误标为加载。

## What 契约

- **Current -> Desired**：摘要里把未完成读取的集合长度当确定 0（并先给 `0 待拍板 / 0 项推进中`）→ 在 phase=pending 或历史扫描未完成时只显示一个「正在读取公司状态…」的加载语义，等真 ready 后再以原子方式显示整行数字。
- **失败路径 User Stories**：① session list pending 时绝不能说 0 → 加载完成后出现 1 待拍板；② workspace 列表未 ready 时公司盘标题不显示「未初始化公司盘」；③ 真的没有会话（phase=ready 且空）要恢复现在的正常 0/空态，不把空态永久变成加载；④ 历史扫描失败/截断仍按既有边界提示，不是一直 loading。
- **Schema / 硬不变量**：`phase === 'pending'` 与 `effectiveHistoryLoading` 是加载事实的唯一源；不引入定时器/延迟假象；ready+空集合才可显示 0；已有 `hqPendingBounded` 的语义和边界数字不改变。
- **预约定公开 Seam**：`CompanyHqPage` 的 `overviewBriefLine` 纯派生（由 `useSessions(s=>s.phase)` 与 `effectiveHistoryLoading` 驱动）；`pnpm test tests/client/ux/company-hq-full-screen-ux.spec.ts` 以 pending/ready 两套 selector 断言文案；真实浏览器用 4 个时间点量测。
- **Out of Scope**：vendor 侧栏的「暂无会话」、所有业务载入文案的大一统（本次只做 HQ 摘要/公司盘）；不改变数据加载顺序。

## 方案与取舍

候选：在 `CompanyHqPage` 派一个 `hqOverviewLoading`（sessionPhase pending || effectiveHistoryLoading || workspacePhase pending），为 `overviewBriefLine` 加一句 loading 分支并让 scope 菜单在 workspace pending 时用加载占位。取舍：只 gate 本包的摘要/标题，不把上游侧栏也纳入本卡。先用页面实测/组件测确认 phase 的切换点，再定实现。

## 事实与读者

- 事实（新增/修改）：HQ 顶部摘要的加载语义、公司盘标题的加载占位。
- 唯一入口：`useSessions(state => state.phase)`、`useEffectiveHqHistory().loading`、`useWorkspaces(state => state.phase)`（待实验确认）；读的人 = HQ 页头与 `HqCompanyScopeMenu`。
- 读载体 / 写载体：只读 snapshot；不写盘。
- 环境坏法：首次加载慢、空库、无工作区、历史扫描失败、workspace 列表刷新中。

## 验收标准

| 命令 | 断言 | 红形态 |
|---|---|---|
| `pnpm test tests/client/ux/company-hq-full-screen-ux.spec.ts` | `phase='pending'` 时无「0 待拍板 / 0 项推进中」，出现加载文案；ready+空时仍显示 0；ready+非空时显示真实 1/3 数字 | 回退为直接显示 `pendingItems.length` 即红 |
| `pnpm test tests/client/ux/company-hq.spec.ts tests/client/ux/company-hq-wave3-b2.spec.ts` | 现有空态、欢迎区、0 会话断言不回归 | ready 时误显示加载或空态测试破 |
| `pnpm typecheck && pnpm lint` | 新 selector/派生类型合法 | phase 类型缺失即红 |
| `pnpm verify` | 门禁全绿 | 文档/索引形状错即红 |

## 落地证据

- 改动面：`packages/company-pack/src/client/ux/company-hq.tsx`、`packages/company-pack/src/client/locales.{zh,en}.ts`、`docs/contracts/client-ui.md`、测试与 `notes/implemented/feature/2026-12-31-hq-loading-state-honesty.md`。
- 实跑：`pnpm test tests/client/ux/company-hq-full-screen-ux.spec.ts`（pending→ready 测试通过）；`pnpm verify`（ALL PASS）；真窗 1.0s/1.5s 显示「正在读取公司状态…」、2.0s 显示 `1 项待你拍板 · 3 项推进中 · 6 位高管就绪`，未再现「0 待拍板」。

- 共同门禁：`pnpm test` 全量通过；`pnpm verify` ALL PASS；`ui-scene --isolated --audit-layout --slash-check` 与 `--lang en` ALL PASS。

## 关闭条件

- pending→ready 两条画面都有自动化断言；`pnpm verify` 全绿；独立盲审 `BLOCKER=0`；Note 同 diff 写成并归档。
