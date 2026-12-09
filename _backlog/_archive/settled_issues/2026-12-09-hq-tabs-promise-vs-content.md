---
status: 已结
opened: 2026-12-09
---

# 推敲：总部 HQ 页签名实对齐与页签外观（要务 · 班子卡归位 · 原生页签控件）

> 立卡：2026-12-09 ｜ 状态：已结 ｜ 类型：Feature ｜ 毕业：做 ｜ 可关闭：是 ｜ 审查：agent（独立盲审）— 首轮 CHANGES REQUESTED（3 Blocker / 3 Major）：深链冷挂载不滚、EN 页签巡检静默跳过、en 词典自比、composer 判据放宽、journal RPC 断言失效、390+EN 长标签被压回；逐条修复后由无历史上下文的只读复核子代理逐项判 RESOLVED 并 APPROVE。用户视觉验收留给用户复核（本轮授权静默自主收口，未回填 verified）
>
> **结论/去向**：note — [2026-12-09-hq-tab-vocabulary-and-native-page-tabs.md](../../../notes/implemented/feature/2026-12-09-hq-tab-vocabulary-and-native-page-tabs.md)（决定的单一表述 =「HQ 页签名 = 页内承诺；同一事实只有一个家；页面级页签用上游原生 `SegmentedTabs`」）

**问题与期望结果：** 用户 2026-12-09 在观察窗看总部 HQ，对第一个页签「今日早报」提出质疑，并要求（a）用户点进去不莫名其妙、（b）视觉上一眼知道这是页签。期望：四个页签的名字都能被页内内容兑现；班子卡回到「高管班子」；页签行换成 DSH 原生页面级页签、与「返回对话」动作分开。**用户体验优先**：每一项改动都以「用户点开会不会意外」为判据。

**当前情况：** 研究与证据全部在 [研究题 hq-tabs-promise-vs-content](../research/hq-tabs-promise-vs-content/README.md)——首轮对照 [audit](../research/hq-tabs-promise-vs-content/2026-12-09-hq-tabs-audit.md)、方案推演与**二轮读码修正** [solution-exploration](../research/hq-tabs-promise-vs-content/2026-12-09-hq-tabs-solution-exploration.md)、可点击原型 [hq-tabs-proposal.html](../research/hq-tabs-promise-vs-content/ux/hq-tabs-proposal.html)。读码后确认的事实（落点 = [company-hq.tsx](../../../packages/company-pack/src/client/ux/company-hq.tsx)、[locales.ts](../../../packages/company-pack/src/client/locales.ts)）：

- 今日早报页含「核心高管团队」6 张班子卡（开会 / 查看档案 / 立规矩），而「高管班子」页签本体是培养板 + 对话工坊——**这是唯一真正错位的内容块**。
- 「底牌与规矩」页含底牌、签字红线、项目默认口径与**已立规矩库**，名已兑现；`hq.subtitle` 已覆盖四个页签；「已自动收起 N 条」是披露而非实现细节——首轮三处判断经读码撤回。
- 页签行现用 `SegmentedControl`（上游定位 = 少数「模式」切换，标签只能是 `string`）；DSH 自己的页面级页签（插件管理页、预设指南）用 `SegmentedTabs`（标签可放节点）。「返回对话」是同高描边按钮，与页签同排。
- 培养面的角色模型：左侧板可只读切换 6 角色，写操作与右侧工坊只属于当前会话角色（`viewerRole`）；`cultivationRole` 仓 `null` = 默认。

**未决问题：** 见 §已知与未决（均有默认值，实施不阻塞；D1 与视觉观感由用户在窗口验收）。

**下一步：** 用户点名实施 → 按 S1、S2 两片顺序落地；每片红→绿，收口附 Note 与独立盲审。

## 范围与排除项

范围（一个结果：HQ 四页签名实相符且页签一眼可辨）：

- **S1 搬家 + 改名（不换控件）**：①「核心高管团队」块从 overview 面板原样平移到 cultivation 面板顶部（`data-hq-exec-card` / `data-hq-start-role` / `data-hq-role-profile` / `data-hq-enact-role` 钩子与行为不变）；② `hq.tab.overview` zh「今日早报」→「要务」、en「Briefing」→「Priorities」；`hq.tab.ledger` zh「决策档案」→「决策与成品」、en「Outcomes」→「Decisions & Outcomes」；`hq.outcomes.title` zh「决策与成品档案」→「决策与成品」、en「Decision & Deliverable Archive」→「Decisions & Outcomes」（中英都保持「页签名 = 页内标题」）；③ 深链进培养面时滚到培养板（D1）；④ 同步 [src/README.md](../../../packages/company-pack/src/README.md) 里两处页签名描述。
- **S2 页签控件 + 返回位置 + 角标**：`SegmentedControl` → 上游 `SegmentedTabs`（`size="sm"`）；「返回对话」移到头部左上角作返回链接，页签独占一行；要务页签带待拍板数角标。

明确排除：

- **`vendor/dsh/` 零改动**；不用属性选择器覆盖上游内部 DOM 做下划线页签（被否备选，见方案）。
- 不改「底牌与规矩」「高管班子」两个页签名；不改 `hq.subtitle`；不删「已自动收起 N 条」；不动示范场景折叠逻辑。
- 不改内部键 `overview/ledger/strategy/cultivation`、`data-hq-space`、`openHq(...)` 入口（[company-guide.tsx](../../../packages/company-pack/src/client/ux/company-guide.tsx)、[index.ts](../../../packages/company-pack/src/client/index.ts) 多处依赖）。
- 不做：班子卡按卡下钻、每页「承诺句」、班子页签角标、HQ 与右栏「档案室」去重——均为后续独立问题（见未决）。

## 已知与未决

- 历史 ADR 与否决边界核对：`pnpm notes:for packages/company-pack/src/client/ux/company-hq.tsx` 与 `…/locales.ts` 各返回 4 篇活跃 Note（`dsh-native-ux-upgrade`、`flagship-ux-ui-dsh-showcase`、`manager-friendly-session-ux`、`bilingual-company` 等），均无页签命名 / 控件选择的约束；`notes/rejected/` 全树无 HQ / 页签相关否决护栏；现行合同 [client-ui.md](../../../docs/contracts/client-ui.md) 只记 HQ「四空间」，不钉页签名。无冲突。
- 文案是否被测试 / 金样钉住：页签中文名无测试断言（`tests/` 仅以 `[role="tab"]` 取元素）；`checks/lanes/ui-scene.entry.ts` 以 `/底牌与规矩|Charter/` 取页签——本卡不改这两个名，故不受影响。
- **D1（默认已定，实施前用户在窗口看一眼）卡墙落点与培养板可见性**：6 张卡约 350px，放页顶会把培养板与对话工坊推到下方；`cdp-probe` 有「培养 composer 首屏可见」断言，聊天里的培养入口 `openHq('cultivation', { cultivationRole })` 也要直达培养板。默认方案 = 卡墙在上 + **深链（带 `cultivationRole`）自动滚到培养板**，沿 BUG-594 `focusTarget` + `scrollIntoView` 先例；`cdp-probe` 断言改为「滚到 composer 后它完整落在视口内且页面无横向溢出」（不是「露一点头就算到」），改动理由写进 Note（这是有意的信息架构改动，不是为过检查而弱化）。备选 = 卡墙压成一行紧凑名册（需另做视觉，本卡不选）。
- 第 1 页签名「要务」：已被用户认可的推荐；落选候补 =「总览」。
- 后续问题（不在本卡）：① HQ「决策与成品」与右栏「档案室」用同一对组件重叠；② 班子角标（待确认规矩建议数，需新读数）；③ 每页承诺句；④ 若原生页签感仍不足，评估下划线（须覆盖上游内部 DOM，另写偏离原生的理由）。

## 方案与取舍

| 选择 | 取 | 舍 | 理由 |
|---|---|---|---|
| 第 1 页签名 | **要务** | 总览 / 进行中 / 保留「今日早报」补时间维度 | 页内是「要我出手 / 正在推进」，无时间维度，「今日」兑现不了；「总览」失去行动暗示 |
| 内容归属 | **只搬班子卡** | 同时搬示范场景 / 删「已自动收起」/ 班子卡下钻 | 读码证明后三者要么已合理、要么与培养面角色模型冲突；最小搬动 = 最小回归面 |
| 页签控件 | **`SegmentedTabs sm`（原生）** | 下划线（覆盖上游 DOM）/ 保留 `SegmentedControl` | DSH 页面级页签即此控件；标签可放角标；`id`/`panelId` 与现有 `SegmentedTabPanels` 命名一致；下划线偏离原生且与仓内 Hub 页签不一致 |
| 返回对话 | **头部左上返回链接** | 留在页签行 | 动作与导航同形同排会被读成第 5 个页签 |
| 角标 | **仅要务（待拍板数）** | 班子也带角标 | 数据已在组件内（`pendingItems`）；班子角标要新读数 |

决定的 owner：[company-hq.tsx](../../../packages/company-pack/src/client/ux/company-hq.tsx) 的 `HqSection` 类型（落地 Note 的 `Owns` 写 `…/company-hq.tsx#HqSection`），`Pin` = [company-hq.spec.ts](../../../tests/client/ux/company-hq.spec.ts)。

## 事实与读者

- 事实（新增 / 修改）：HQ 页签的名字、顺序、各页内容归属；页签行控件与头部布局；要务角标数。
- 唯一入口：[company-hq.tsx](../../../packages/company-pack/src/client/ux/company-hq.tsx) 的 `CompanyHqPage`；文案唯一家 = [locales.ts](../../../packages/company-pack/src/client/locales.ts)（zh / en 成对，`en` 零 CJK）。
- 读载体 / 写载体：读 = `useAttentionItems` 的 `pendingItems`（已在组件内）；写 = 无新增。
- 环境坏法：根（无会话 / 无工作区时 ledger 与 strategy 页走空态提示，行为不变）/ 叶（`hqPendingBounded`：历史窗口被截断时角标是下限）/ 内容（新公司 Day 0 横幅仍在要务页）/ 生命周期（cultivation 面板 `keepAliveVisited`，卡墙随面板挂载，切页签不重建工坊——BUG-482 守卫须保持绿）/ 来源（深链来自 `index.ts` 的 `openHq('cultivation', …)`）。

## 验收标准

> 判据 = 每条可机械复跑；每条带红形态（把改动还原 / 变异 → 红）。用户体验类的人判见末尾「人判」。

| # | 命令 | 断言（Given/When/Then） | 红形态 |
|---|---|---|---|
| S1-1 搬家 | `pnpm test tests/client/ux/company-hq.spec.ts` | Given 有主会话；When 选中 overview，Then `[data-hq-exec-card]` 为 0；When 选中 cultivation，Then `[data-hq-exec-card]` 为 6 且都在 `[data-hq-space="bench"]` 内；点任一 `[data-hq-start-role]` 仍以该 role 调 `startRoleSession` | 把卡墙块放回 overview 面板 → 两条断言红 |
| S1-2 页签名 | 同上 | Given zh；Then 四个 `[role="tab"]` 文本依序 =「要务 / 决策与成品 / 底牌与规矩 / 高管班子」；Given en；Then =「Priorities / Decisions & Outcomes / Charter & Rules / Executive Bench」（两条都写字面量，不拿词典自比）且 HQ 全文零 CJK（沿既有 BUG-308 断言） | 任一键改回旧文案 → 红 |
| S1-3 名 = 页内标题 | 同上 | Given zh 且有主会话；Then ledger 面板内 H2 文本 === ledger 页签文本 | 把 `hq.outcomes.title` 改回「决策与成品档案」→ 红 |
| S1-4 深链直达培养板 | 同上 | When `openHq('cultivation', { cultivationRole: 'cfo' })` 打开；Then 培养板节点的 `scrollIntoView` 被调 1 次；When 直接点 cultivation 页签；Then 不触发该滚动（先例：BUG-594 同款 spy 写法） | 删掉滚动或让它无条件触发 → 红 |
| S1-5 入口与既有守卫不回归 | 同上 | BUG-403（每个 tab 有匹配 tabpanel）、BUG-482（切走子页签不卸载工坊）、BUG-594（策略深链滚到 `[data-hq-strategy-section]`）、BUG-415（切会话复位 `cultivationRole`）全绿 | 任一变红 = 本片未完成，不得改断言迁就 |
| S2-1 控件与布局 | `pnpm test tests/client/ux/company-hq.spec.ts` | Then `[role="tablist"]` 由 `SegmentedTabs` 渲染（`data-size="sm"`）；其父节点不含「返回对话」按钮；「返回对话」在标题之前；每个 tab 的 `id` = `company-hq-segments-<value>`、`aria-controls` = `…-<value>-panel` | 换回 `SegmentedControl` 或把按钮放回页签行 → 红 |
| S2-2 角标 | 同上 | Given `pendingItems` 2 条；Then 要务 tab 内有 `2` 角标且带可读标题；Given 0 条；Then 无角标；Given `hqPendingBounded` 为真且有待办；Then 角标显示为下限（如 `2+`）；其它三个 tab 无角标 | 角标写死 / 忽略 bounded / 给其它 tab 也加 → 红 |
| S2-3 几何与对比 | `source tools/dev/env.sh && tsx checks/lanes/ui-scene.entry.ts --isolated --audit-layout --slash-check` | 1440×900 / 1024×800 / 390×844、Light+Dark：HQ 页零横向溢出，四个页签可见可点（含窄屏可滚动容器 `wk-tablist-scroll`；`[role="tablist"]` 自身不设 `overflow-x: auto`） | 去掉滚动容器 → 窄屏溢出红 |
| S2-4 活体全页签 | `source tools/dev/env.sh && tsx probes/browser-visual/cdp-probe.ts '<观察窗 URL>' --texts` | 4 个页签 hit-test 通过且点击后 tabpanel 提交；培养 composer 经滚动可达（D1）；WCAG AA ≥ 4.5:1（idx 0、2） | 页签被遮挡 / 面板不提交 → probe 红 |
| 通用 | `pnpm lint && pnpm typecheck && pnpm test tests/client && pnpm verify` | 全绿；`git diff --stat -- vendor/dsh` 为空；en 隔离跑 `tsx checks/lanes/ui-scene.entry.ts --isolated --lang en` 全绿 | 任一红 → 不得宣称完成 |

**人判（用户验收，不可机械替代）**：在观察窗（`pnpm window --detach`）里看四个页签与返回链接——① 第一眼是否像页签；② 点开每个页签是否都是名字承诺的东西；③ D1：从聊天点「培养」进来是否直接看到培养板、直接点「高管班子」页签是否觉得卡墙占位合理。观感不足则按「后续问题④」另开卡，不在本卡内追加。

## 关闭条件

S1、S2 的 `## 验收标准` 全部满足且 `## 落地证据` 完整；用户已在观察窗验收（`审查：用户 — …`）或记录跳过理由；Note 落 `notes/implemented/feature/`；独立只读盲审（`审查：agent（独立盲审）— …`）通过。不要求后续问题 ①–④ 已解决。

## 落地证据

### S1 + S2 · 页签词汇与页签控件（2026-12-09）

**系统面改动**

- `packages/company-pack/src/client/ux/company-hq.tsx`：班子卡墙整块从 `overview` 面板平移到 `cultivation` 面板顶部（`data-hq-*` 钩子与动作不变）；页签 `SegmentedControl` → `SegmentedTabs size="sm"`（`id`/`panelId` 沿用 `company-hq-segments-<value>`）；「返回对话」移出页签行、成为头部左上返回链接（`data-hq-back`）；要务页签角标（`data-hq-pending-badge`，有界时 `N+`）；新增 `cultivationBoardRef` + 切入本页的深链滚动；`useCultivationRecordSummaries` 的 `enabled` 由 `overview｜strategy` 收为 `strategy｜cultivation`。
- `packages/company-pack/src/client/ux/company-hq.module.css`：头部三段纵排（返回 / 标题 / 页签行）、页签行滚动容器、角标（warning 12% 底 + 11px/500）、`sr-only`；删掉只在旧布局成立的 `.wk-hq-header-actions [role="tab"]` 窄屏选择器。
- `packages/company-pack/src/client/locales.ts`（zh+en 成对）：`hq.tab.overview` 今日早报→要务 / Briefing→Priorities；`hq.tab.ledger` 决策档案→决策与成品 / Outcomes→Decisions & Outcomes；`hq.outcomes.title` 同步；新增 `hq.tab.pendingBadge`、`hq.tab.pendingBadgeBounded`。
- `tests/client/ux/company-hq.spec.ts`：新增 2 条用例（S1 归位/命名/深链；S2 控件/位置/角标）；5 处既有用例的断言宿主页随内容搬迁（BUG-390 顺序守卫、W3、BUG-415、BUG-600、V6.5 Slice 4），判据未放宽。
- `probes/browser-visual/cdp-probe.ts`：页签选择器改 `[data-company-hq]`；首屏断言改为 `execCount === 0` 并在高管班子页断言 6 张卡；培养 composer 判据由「首屏可见」改为「滚到 composer 后落在视口内」，理由写进 Note。
- `packages/company-pack/src/README.md`、`packages/company-pack/src/client/contract/cultivation-data.ts`：页签名 / 「高管班子」消费方描述同步。

**红 → 绿（实跑原话）**

- 新用例先红：`pnpm test tests/client/ux/company-hq.spec.ts` → `AssertionError: expected null to be 'sm'`（页签仍是 `SegmentedControl`，无 `data-size`）→ 换 `SegmentedTabs` 后 35 条用例全绿。
- 变异反证（改后临时植入、随即还原）：删掉「切入本页」跃迁守卫、把 `data-hq-space="bench"` 改名 → `Tests 1 failed | 32 skipped`，红在「HQ 页签名实对齐」用例；还原 → 绿。
- `pnpm test tests/client` → `Test Files 86 passed (86) / Tests 967 passed (967)`（中途 `client-css.spec.ts` 先红于 `font-weight: 600` / `border-radius: 8px`，改 500 与整圆后绿）。
- `pnpm lint` / `pnpm typecheck` → 零错。
- `source tools/dev/env.sh && pnpm exec tsx checks/lanes/ui-scene.entry.ts --isolated --audit-layout --slash-check` → `ALL PASS（自起实例 + 全部公司页签 + 浏览器错误环零命中）`；布局项 `hq.execCount=0`（三视口双主题）、`hq-segments.tabsOverflowX=visible`、`hq-tabs.count=4`、`cultivationComposerVisible=true`。
- 同车道 `--isolated --lang en --audit-layout` → `en 页面无中文残留（6 个页签/HQ 视图）· ALL PASS`（2 个右栏页签 + 4 个 HQ 页签，含改名后的 `Priorities / Decisions & Outcomes / Charter & Rules / Executive Bench`）；`--isolated --expected` → `金样一致（2 个页签）`（页签名不在金样内，无需刷新）。
- 窄屏 + 英文长标签实测（真 Chromium，1440→768→390 连续缩放）：390×844 下轨道 596px、外层滚动容器 366px 可横滚（`scrollable=true`）、四个标签各 148×30 无文字夹断、`docOverflow=false`；1440/768 不出现滚动。
- 环境备注：本机 Playwright 浏览器缓存缺失，按 workspace 内 `PLAYWRIGHT_BROWSERS_PATH=runtime/pw-browsers` 安装 chromium-headless-shell 后车道可跑（未改仓内任何驱动代码）。

## 抽象度

- 换公司要改吗？→ 不会：页签名是产品壳词汇，不含公司业务内容。
- 换产品类型要改吗？→ 不会：同上，不随 `productType` 变。
- 换做法要改吗？→ 不会：不涉及方法 / 流程内容。
- 只有机制本身变才改吗？→ 是：只有 HQ 的信息架构（页签词汇与归属）变才会改。
- 第二消费者（或单例例外）：单例例外——HQ 页签词汇只有 `CompanyHqPage` 一个消费者；复审日期 = 下一次 HQ 增删页签时；搬家成本低（文案键 + 一个块）；触发条件 = 新增第 5 个页签或班子卡再次被搬走。
- 搬家成本：低 ⇒ 先具体，放它该变的层（`locales.ts` + `company-hq.tsx`）。
