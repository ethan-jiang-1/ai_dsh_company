# Agent Note: 空间正交重构、互斥 32px 会审丝带、一页式本案现场与今日案头

Status: implemented

> Owns: `packages/company-pack/src/client/tabs/live-matter-desk.tsx#LiveMatterDesk`
> Pin: `tests/client/ux/huddle-ribbon.spec.ts`
> Supersedes: 部分 notes/implemented/feature/2026-12-04-manager-friendly-session-ux.md

> （2026-12-06）；承接 V6.5 Slice 2；现行合同 = [`docs/contracts/client-ui.md`](../../../docs/contracts/client-ui.md) · [`docs/contracts/delegation.md`](../../../docs/contracts/delegation.md)。

## 问题

多高管并行推进（2–8 分钟）时，旧界面存在三处空间与心智断层：① 右栏 `OpsHubTab` 将在场、待办、看板、依赖拆为 4 格横滚 `SegmentedControl`，320–364px 窄栏下老板需来回切换拼图；② 右栏空白态回归冰冷指南针或把 `.dsh-company/` 原始文件怼在首屏；③ 中栏委派大卡片与右栏容易信息复读，且点击打开高管子会话时未诚实区分可续话（`continuable`）与一次性只读现场（`one-shot`）。

## 决定

在**零改 `vendor/dsh/`** 与严守「空间正交与零复读公理」前提下，分层落齐 Slice 2：

1. **Host 只读投影 `companySessionPulse` 升级至 `stateVersion: 5`（`packages/company-pack/src/host/delegation/company-session-pulse.ts`）**：严格只消费 `vendor/dsh` `KNOWN_SESSION_EVENT_TYPES` 真实事件，在 wire `CompanySessionPulseView` 中按需附加有界席位摘要 `seats[]`（最多 12 席，含 `roleId` / `label` / `status` / `mode: 'continuable' | 'one-shot' | 'unknown'` / `childSessionId`）与协同起始锚点 `activeSince`（活跃归零即清除；空闲态省略以保持零开销）。适配真 DSH 事件序 `tool/call → subagent/catalog → tool/result`（及 `tool-workflow/agent-start`），在途调用期间先将 `subagent/catalog` 权威 `mode`/`label` 存入有界 `catalogMeta` 待物化席位消费，并守住 `BUG-524`/`BUG-525`/`BUG-526` 隔离契约。
2. **中栏叙事收敛为 1 行委派事件胶囊（`DelegationCard.tsx` · `TeamToolCard.tsx`）**：委派与聚焦团队工具默认收敛为单行紧凑胶囊（12px 角色标 + 一句话短题 + 状态 + `tabular-nums` 耗时 + 展开/查看轨迹），点击可展开完整 brief 与产出；消除中栏重型仪表盘复读。
3. **互斥 32px 会审丝带（`packages/company-pack/src/client/ux/huddle-ribbon.tsx`、`register-s1-ux.ts`）**：通过 `createRightSidebarExpandedObservable`（以 `sidebarRight.isExpanded()` 为权威读源、结合 `sidebarRight.mounted` 与 `data-sidebar-right-open` 属性 `MutationObserver` 实现零轮询响应）在 `conversation.input.dock` 挂载 `HuddleRibbon`——轻聊、空白、非公司 `standard` 会话与内嵌工坊 100% 返回 `null`；仅多高管推进态且右栏收起时呈 32px 单行丝带（推进计数 + `tabular-nums` 计时 + 唯一高优预警 + 「展开本案现场 →」）；右栏一经展开立刻退让返回 `null`。
4. **右栏空态「今日案头」（`company-guide.tsx` · `register-s2-ux.ts` · `company-identity.ts` · `client/index.ts`）**：经官方 `sidebar.right.tab.guide` chain 槽（走 `registerCompanySlot`，经显式 `ctx.inject(['sessions', 'remote.workspaceFiles', 'remote.session'])` 接入读盘器）接管公司会话右栏空态，按序展示待拍板快捷入口、Day 0 示范底牌软提示（复用 `companyIdentityStore` 解析 `company.md` `sample: true`）、核心工作区卡片、近期已交付终稿（严格弱序排序、`eof: false` fail-closed，且当 `parsed.skipped > 0` 时显式渲染异常条目跳过提示）与底部低调次级链「浏览工作区原始文件」；非公司 `standard` 会话与内嵌工坊仅透传上游工具，零公司文案泄漏。
5. **单一纵轴「本案现场」与诚实 `subagentchat` 推门（`live-matter-desk.tsx` · `company-hub-tabs.tsx`）**：取消 `OpsHubTab` 4 格横滚 `SegmentedControl`，收敛为单纵轴五区——① 顶部状态与 `tabular-nums` 已用时长；② 直嵌紧凑 `AttentionTab` 零切换处理卡点；③ 合并三路客观源的高管实时席位，按真实 `mode` 区分 `continuable`（「推门直聊 ↗」）与 `one-shot`（「查看只读现场 ↗」并附 `@<role>` 转主会话回填按钮 `relayMentionToMain`），统一走原生 `sidebarRight.openResource('dsh-resource://subagentchat/...')`；④ 边跑边读过程草稿（对齐上游 `WorkspaceDirectoryEntry.type: 'directory' | 'file'` 扫近期动议 `drafts/*.md`，点击直接右栏预览）；⑤ 默认折叠 `<details>` 懒挂载任务板、委派树、DAG 与协作动态。

## 备选方案

- **在底部常驻多高管芯片横栏**：会与右栏席位产生双屏复读并挤压主对话阅读高度；改为右栏展开即隐身的 32px 互斥丝带彻底消除重复占位（部分更新 `2026-12-04-manager-friendly-session-ux.md` 关于进展条的取舍）。
- **在右栏保留 4 格 `SegmentedControl` 或自建悬浮假抽屉**：窄右栏下 4 格标签仍需横滚切换，悬浮抽屉违背 DSH 原生 DockKit 契约；单一纵轴 + 原生 `subagentchat` 资源页签兼顾 5 秒扫读与原生分屏/浮出能力。

## 后果

- **买到**：右栏收起时老板一眼看清推进态、已用时长与唯一卡点且一键展开；右栏展开时丝带静音退让，一页纵轴同时看清待拍板、每位高管可直聊/只读属性与已落盘过程草稿；空态聚焦「今日案头」而非 `.dsh-company/` 原始目录；零 `vendor/dsh/` 改动、零轮询、零裸 hex。
- **付出**：`OpsHubTab` 不再提供 4 个顶置子页签，历史直接定位到看板/依赖图的路径改由底部 `<details>` 展开承载（`hubStore` 选 `board`/`dag` 时仍自动展开）。

## 验证

- [`tests/host/delegation/company-session-pulse.spec.ts`](../../../tests/host/delegation/company-session-pulse.spec.ts)：核验 `KNOWN_SESSION_EVENT_TYPES` 零影子事件、真 DSH 顺序 `tool/call → subagent/catalog → tool/result` 下 `continuable`/`one-shot` 权威 `mode`、晚到 `team/member` 不覆盖富任务描述、`subagent-settled` 结算、`activeSince` 计时、12 席位裁剪与 `fork` 跳过（红形态：`subagent/catalog` 被丢弃或 `mode` 错判即失败）。
- [`tests/client/ux/huddle-ribbon.spec.ts`](../../../tests/client/ux/huddle-ribbon.spec.ts)：在真 DSH `SlotTestRuntime` 下验证轻聊/空白/`standard` 隐身、推进态右栏收起显 32px 丝带、右栏展开互斥退让、双语实时切换、观察者 `MutationObserver` 响应与 HMR `dispose()`（红形态：丝带在轻聊或右栏展开时泄漏即失败）。
- [`tests/client/ux/company-hub-tabs.spec.ts`](../../../tests/client/ux/company-hub-tabs.spec.ts) 与 [`tests/client/ux/company-guide.spec.ts`](../../../tests/client/ux/company-guide.spec.ts)：验证 `OpsHubTab` 零 4 格标签、双 `ArchiveHubTab` 独立 DOM ID、`listRecentMotionDraftsBounded` 对齐 `WorkspaceDirectoryEntry.type`（含带点 slug 与无后缀普通文件）、`continuable`/`one-shot` 分流与 `relayMentionToMain`、`eof: false` fail-closed、`skipped > 0` 显式告警、严格弱序排序，以及「今日案头」Day 0 提示与 `standard` 隔离（红形态：带点目录丢失、截断目录误渲染或非公司会话泄漏公司文案即失败）。
- [`tests/client/ui/delegation-card.spec.ts`](../../../tests/client/ui/delegation-card.spec.ts)、[`tests/client/ui/team-tool-card.spec.ts`](../../../tests/client/ui/team-tool-card.spec.ts)、[`tests/client/ui/brand.spec.ts`](../../../tests/client/ui/brand.spec.ts) 与 [`tests/client/ui/client-css.spec.ts`](../../../tests/client/ui/client-css.spec.ts)：验证 1 行胶囊默认态、紧凑时长、`sample: true/false` 解析与全部 `--dsw-*` 令牌存在性及样式合规（红形态：胶囊展开泄漏或引用未定义 CSS 令牌即失败）。
- [`tests/client/company-panel-contract-generator.spec.ts`](../../../tests/client/company-panel-contract-generator.spec.ts) 与 [`tests/client/company-client-lifecycle-and-surface.spec.ts`](../../../tests/client/company-client-lifecycle-and-surface.spec.ts)：在真 Cordis + `TestClient` 下验证全槽位动态发现、今日案头 `readCatalog` 零 proxy 抛错实读、`zh ↔ en` 实时切换与两半 HMR 卸载重载（红形态：缺 `inject` 抛错或 HMR 残留槽位即失败）。
- [`checks/lanes/ui-scene.entry.ts`](../../../checks/lanes/ui-scene.entry.ts)（`--isolated --audit-layout` 与 `--lang en`）：真 Chromium 双主题多视口下验证单轴本案现场、右栏展开时丝带零泄漏、折叠任务/依赖零溢出、14 处叶子节点 WCAG AA 对比度达标与英文零残中（红形态：任一视口溢出、对比度不达标或 `pageerror > 0` 即失败）。
