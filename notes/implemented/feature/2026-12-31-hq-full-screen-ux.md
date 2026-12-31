# Agent Note: 梦之队整屏 UX 重塑与左栏热冷分层（左下档案室、原位阅卷与四页空间再造）

Status: implemented

> Owns: `packages/company-pack/src/client/ux/hq-archive-reader.tsx#HqArchiveReader`
> Pin: `tests/client/ux/company-hq-full-screen-ux.spec.ts`
> Supersedes: 部分 notes/implemented/feature/2026-12-30-hq-whole-screen-ia.md（左栏四入口同住 sidebar.panellist 的排布决定与 960px 窄卡片整屏画布；12-30 的四独立 main、无 HQ 四页签、规矩归角色、待批归总部、公司盘作用域与 0 会话单按钮空态继续有效）

> 2026-12-31；现行合同 = [`docs/contracts/client-ui.md`](../../../docs/contracts/client-ui.md)。
> **2026-12-31 部分取代**：底牌与红线页命名、重复原文件动作、悬停隐身调整按钮与底部常展策略面板已被 [`2026-12-31-company-guardrails-collaboration-ux.md`](./2026-12-31-company-guardrails-collaboration-ux.md) 取代（正名「公司与红线」、收敛为页头页内预览抽屉、两级协作分组与角色页只读联动、策略降级折叠并新增 `/company-charter` 零会话直读与极窄 CAS 原位直改）；左栏热冷分层、档案室原位阅卷、总部直派与角色工位框架继续有效。

## 问题

把 HQ 四页签迁成左侧四个一级入口之后，出现两类新问题：其一，档案室承载的是历史沉淀与归档成品，与「梦之队总部 / 公司角色 / 底牌与红线」三条高频工作入口同列左上 `sidebar.panellist`，混杂了热态工作流与冷态资料库；其二，四页拿到整屏空间后仍沿用页签时代的 960px 窄卡片堆叠，点击成品或高管档案仍把用户踢回聊天右栏，总部缺就地指派与就地采纳能力，底牌页截断章程正文且策略面板在宽屏仍按单列竖排。方案推敲见 `research:hq-full-screen-ux`（Review 02）。

## 决定

1. **左栏热冷分层（左上 3 条 + 左下 1 条）**：`sidebar.panellist` 只保留高频三条——梦之队总部（order 20）、公司角色（order 21）、底牌与红线（order 22）；历史档案室迁入 DSH 原生左下 `sidebar.footer.action`（`HqArchiveFooterAction`，order 20，置于设置按钮上方）。组件同时消费 `wide` 与 `usePanelInfo`，宽栏与 56px 折叠轨道（配原生 `Tooltip`）零改动 `vendor/dsh/` 对齐；四页仍各保独立 `main` key 与统一 `selectSection()` 路由。
2. **整屏画布分级与克制细节**：梦之队总部、公司角色概览与底牌与红线放宽至 `1120px` 画布，档案室主从双栏与单角色培养工位使用 `1320px` 宽屏画布；顶栏收薄为单行面包屑（有活跃会话时直报 `← 回到：<会话名>`，无标题时回退 `← 返回对话`）；列表改用 0.5px 极细分割线承载，去除嵌套卡片感。
3. **左下档案室：主从原位阅卷台（`HqArchiveReader`）**：单行工具条承载 `成品 | 动议台账` 切换、实时搜索、结果过滤、`专注阅读` 切换与重读；左 38% 按月份分组浏览并保留同源说明（`data-hq-archive-same-source`），右 62% 原位直读 `final.md`、一分钟摘要、草稿溯源高亮与高管草稿切稿，支持 `/` 检索与 `↑/↓` 切换；「在对话中打开」改为显式 opt-in 动作，避免误踢回聊天。`readLedger` 保持切到台账模式才懒加载，并随主会话 `companySessionPulse` 修订号自动重读。
4. **梦之队总部：语义简报 + 直派条 + 65/35 非对称双栏**：页头下提供一行语义简报（`data-hq-brief-line`）与就地直派条（`HqDispatchBar`，原生 `Menu` 选高管 + 快捷芯片，经既有草稿冲突守卫起单）；左 65% 为统一收件箱（开放规矩建议支持一键 `就地采纳` `/cultivation adopt`，0 待办自动收为单行清空条）与推进中清单（已交付条目直达档案室原位阅卷）；右 35% 为 6 高管快捷席位条，支持一击进角色页或直接开会。
5. **公司角色工位与默认角色桥**：Layer 2 `src/client/index.ts` 通过 `DefaultRoleBridge`（单向 `SnapshotStore`）桥接精选角色选择器与 HQ（保持 0 跨域边），角色卡墙标出 `[默认]` Tag、显露紧凑红线摘要并支持整卡下钻；单角色专页顶栏提供 6 角色快切胶囊，角色卡收为紧凑 Hero 并提供 `设为默认`，左栏用下划线标签切分「规矩与待批」与「职责档案与近期动议」（原位看职责、红线与近期动议，点 `阅卷 →` 直跳档案室聚焦），空态培养工坊提供 3 条可点开场白直启。
6. **底牌与红线书页化 + 宽屏策略三列**：`parseCompanyCharter` 提取 `bodyMarkdown`（同时兼容 YAML frontmatter 与旧版键值对）；左 42% 书页式章程卡展示正文预览并支持展开/收起全文，右 58% 红线清单带计数徽标与单条 `调整` 动作（预填定向 CEO 提示词）；下方 `StrategyPanel` 通过 CSS Container Query 在宽屏呈 3 列极细线网格、在窄右栏自动退回单列。

## 备选方案

- **继续把档案室留在左上 `sidebar.panellist` 并仅加一条横线分隔**：仍占据高频工作入口首屏注意力，且 `sidebar.panellist` 未提供分组语义；`sidebar.footer.action` 是 DSH 原生左下低频区，配合已禁用的 `ui-cordis` 单条目正好对齐设置键几何，不需任何 vendor 修改。
- **在整屏档案室复用 `DeliverablesTab` / `LedgerTab` 原样平铺**：它们面向 360px 右栏设计，点击即打开右栏 Tab 并切离主页面，无法发挥整屏主从原位阅卷优势，且跨 `tabs/` 与 `ux/` 引入兄弟域依赖（违反 `src-layering`）；抽 `HqArchiveReader` 直接复用 `contract/` 与 `lib/` 纯读模型，保持零跨域边。
- **在单角色专页再放一张 `company-role://` 右栏资源面板**：会把用户强行切回会话界面才能开右栏，破坏在角色页连贯调整规矩与核对职责的流；改为左栏原位切换「职责档案与近期动议」并保留显式跳转按钮。
- **用局部状态在 `ux/` 维护第二份默认角色**：会与 `preset-picker/` 的 `settingsController` 漂移形成双事实源；经 `client/index.ts` 的 `DefaultRoleBridge` 单向投影确保同源与 HMR 清理一致。

## 后果

- 买到：左栏热冷分层直观；四页均充分利用整屏宽度且零卡片套娃；档案室阅读与角色核对不再频繁踢回聊天；总部可直接分派任务并就地采纳规矩；底牌正文与策略面板宽屏可读性显著提升。
- 付出：`HqArchiveReader` 与 `ArchiveHubTab` 各自维护一套列表渲染（共享底层 `contract/deliverables-index` 与 `contract/motion-resource-text` 解析器）；若上游未来向 `sidebar.footer.action` 新增其他活跃按钮，横向 `.footerActions` 需重新确认单行宽度。`company-hq.tsx` 与 `company-hq.module.css` 体量增大，后续若继续扩展单页功能应拆出独立子模块。

## 验证

- [`tests/client/ux/company-hq-full-screen-ux.spec.ts`](../../../tests/client/ux/company-hq-full-screen-ux.spec.ts)：左下档案室宽/窄轨道、`aria-current` 与 `dispose` 清理；主从原位阅卷、草稿溯源切稿、专注模式、键盘导航与 opt-in 打开对话；总部直派、就地采纳规矩与快捷席位；角色页 `[默认]` 徽标、整卡下钻、6 角色快切、原位档案切签与可点开场白；章程正文解析/展开、单条红线调整、策略三列容器与全四页英文零中文泄漏。若撤回任一切片行为，对应断言变红。
- [`tests/client/company-client-lifecycle-and-surface.spec.ts`](../../../tests/client/company-client-lifecycle-and-surface.spec.ts) 与 [`tests/client/ux/company-hq-ia-02.spec.ts`](../../../tests/client/ux/company-hq-ia-02.spec.ts)：守卫 `sidebar.panellist` 三条与 `sidebar.footer.action` 一条的槽位计数、顺序、reload 对等与 unload 零残留；把档案室挪回 `panellist` 或漏清 `footer.action` 会红。
- [`tests/client/ux/company-hq-round3.spec.ts`](../../../tests/client/ux/company-hq-round3.spec.ts) 与 [`tests/client/ui/client-css.spec.ts`](../../../tests/client/ui/client-css.spec.ts)：守卫台账懒加载与 `companySessionPulse` 失效重读、以及 `:hover` 必须住 `@media (hover: hover)`；提前乱读台账或写裸 `:hover` 会红。
- 真实浏览器走查（`checks/lanes/ui-scene.entry.ts --isolated --audit-layout --slash-check` 与 `--lang en`）：守卫 `[data-hq-footer-archive]` 位于左下、四入口命中与 `aria-current`、宽屏画布无横向溢出、WCAG 对比度与英文视图清洁。结果见交付回执。
