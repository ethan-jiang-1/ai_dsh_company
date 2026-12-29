---
topic: full-ui-ux-surface-audit
intent: 补齐 Round 1–2 的全站界面与交互盲区（达 130 张实测截图 + 隔离 ZH/EN + 3 条真写闭环），并逐项推敲每组 UI/UX 修正背后的 client / lib / host / vendor 配合逻辑，确保按波实施零盲区、零破坏性回归
---

# Round 3 全覆盖补齐走查与配合逻辑架构核验报告（2026-12-30）

> 本报告收口三轮全站 UI/UX 深度审计：在 Round 1（基线 37 屏 + 110+ 文件静态审计）与 Round 2（活观察窗 14 页 80 屏逐页实操）基础上，补齐全部可构造盲区至 **130 张实测截图（100% 目视审片）+ 隔离 ZH/EN 双语 + 3 条真实端到端写闭环**，并对 **8 大核心修正簇** 完成 `client / lib / host / vendor` 全链路配合逻辑推敲。
>
> 全程未改动 `packages/`、`vendor/dsh/`、`company-workspace/`、`checks/` 或 `tests/`；两处隔离临时目录 `runtime/tmp/round3-iso-*` 均在 `finally` 中停止并删除，活观察窗已恢复浅色模式（`rgb(255, 255, 255)`）。

---

## 1. Round 3 全覆盖补齐实测总览

### 1.1 累计覆盖规模

| 轮次 | 覆盖手段 | 截图数量 | 关键范围 |
|---|---|---:|---|
| Round 1 | 活观察窗爬行 + 源码全量静态语义审计 | 37 张（独立 scratch） | 首屏 / HQ / 右栏 / 深色 / 3 视口 + `src/client/` 110+ 文件 |
| Round 2 | 活观察窗非破坏性逐页实操（Parts A–F） | 80 张 | 全站 14 页 Light / 真 Dark / `1440×900` / `1024×800` / `390×844` |
| Round 3 | 盲区补齐（Part G 20 屏 + G02 2 屏 + H1 隔离 ZH 20 屏 + H2 隔离 EN 10 屏） | 新增 50 张（`full-walkthrough/` 合计 **130 张**） | 展开态、次工作区、轻聊隔离、`standard` 预设隔离、3 条真写闭环、EN 全页 CJK 扫雷 |

### 1.2 本轮新补齐的已实测表面

1. **活观察窗补齐（Part G / G02）**：
   - 委派折叠组展开（`G01a`：`已完成，用时 2分6秒`，展开 118 张委派卡，确认 `delegationCount: 118`）；
   - 普通轻聊会话（`G02a` `调整CEO能力的途径`、`G02b` `下周市场重点一句话`）：验证保持安静「微信轻感」（无 TurnTail / HuddleRibbon / Strategy / Checks 噪音）；
   - 次工作区切换（`G03` `rehearsal-workspace` 对话、`G04a` 其右栏「今日案头」、`G04b` HQ 徽章切换为 `当前公司盘：rehearsal-workspace`）；
   - 原始文件页签（`G05` `浏览工作区原始文件`，抓出 `UX-13`）；
   - 「一句话立规矩」展开补充细节框（`G06`）；
   - 培养专页「工作笔记素材」与「怎么养」（`G07a/b/c`，抓出 `UX-15`）；
   - 动议卷宗点击无锚点引用 `ceo.md`（`G08`，抓出 `UX-17`）；
   - 右栏页签右键菜单 `["关闭⌥⌘W","关闭其他标签页","督战分屏","清净专注"]` 与右栏全屏模式（`G09a/b`）；
   - 真深色模式 Hero 与角色选择器（`G10a/b`，抓出 `UI-43`：`coContrastIssues=1/14`，描述文字暗色对比度 `3.99:1`）；
   - 设置弹窗其余三页（`G11a` 通用设置、`G11b` 模型、`G11c` 远程连接）。

2. **隔离种盘 ZH + 3 条真实端到端写闭环（Part H1，`H01`–`H09c`）**：
   - 非空 HQ「需要你拍板」+ 页签角标 `1`（`H01`：`coContrastIssues=0/36` 实为 `browser-audit.ts` 跳过 `aria-hidden="true"` 漏检）；
   - `SignoffToolView` + 顶栏 `待办 1`（`H02a`）、非空 `AttentionTab` + `pending-sources` 恢复卡泄漏（`H02b`，抓出 `UX-14`）；
   - `CompanyUserText` 芯片 `@VP-Eng` / `@CFO` / `REQ-001`（`H03`，抓出 `UI-42` 双图标与 TurnTail 两套外观）；
   - `standard` 预设隔离（`H04a/b`）：100% 干净零公司元素泄漏（同时实证上游 `@` 在 `standard` 模式下仍列出裸 UUID 会话，确认属于上游边界）；
   - `interruptedCeo` 与 `deliveredBlocked`（`H05a/b`）；
   - **写闭环 1（项目策略）**：切换为 `商业软件与定制开发 · 托管与持续运维` → 输入框策略胶囊同步 → 恢复自动（`H07a/b/c`），功能通畅；
   - **写闭环 2（一句话立规矩）**：提交 → 绿色 Toast 含一键「撤销」→ HQ `已立规矩` 出现行 → 验证表单展开 → 撤销（`H08a/b/c/d`），功能通畅；
   - **写闭环 3（培养专页完整生命周期）**：选择会话背景卡 → 提交 → 采纳 → 非空「已采纳的方法」（`H09a/b/c`，抓出 `UX-16` 与 `UI-41`：`H09b` 实测 `coContrastIssues=4/75`，警告 Tag `1.96:1`、成功 Tag `2.09:1`、信息 Tag `3.75:1`；`H09c` 实测 `coContrastIssues=3/76`）。

3. **隔离种盘 EN + 自动中文残留扫雷（Part H2，`H10a`–`H10j`）**：
   - 全部 10 屏目视审片完毕，自动 CJK 扫描器结果 `cjkLeaks: {"H10a":[], ..., "H10j":[]}`（**0 中文泄漏**）；
   - 英文版复现同类结构缺陷并暴露文案硬伤：`H10g` Hero 角色下拉 `coContrastIssues=6/15`（亮色描述仅 **`2.13:1`**，`rgb(173, 178, 184)` on `rgb(255, 255, 255)`）；`H10e` `Back to Executive Bench` 漂在页面正中 + `"My double: CEO"` / `"My double has no adopted method yet."`  awkward 直译；`H10c` `Company Charter` 左侧拉出 ~550px 空白；`H10d` 12 个实心黑按钮且 `Cultivate` 折到第 2 行；`H10f` placeholder `e.g. Always list three cost-reduction options bef` 右端切字；`H10b` 单复数硬编码 `1 deliverables` 与黑话 `0 with no wall clock`。

### 1.3 诚实覆盖边界声明（不自我美化）

- **3 处需活体 RPC / 多节点环境的组件无法仅从已关闭 JSONL 水合**，已改做 **TSX / CSS / 状态机全源码审计**：
  1. `BoardDecisionCard`（`packages/company-pack/src/client/ux/board-decision-card.tsx`）：需进行中的 `pendingInteraction` RPC（已查实非 `rpc` 提交态锁死风险与 `<Tag tone="warning">` 对比度继承问题）；
  2. `SignoffComposerCard`（`packages/company-pack/src/client/ux/signoff-card.tsx`）：需进行中的 `request_signoff` 审批 RPC（已查实其键盘/IME/最小化与 `<Tag tone="warning">` 对比度继承）；
  3. `HqFourBucketsCard`（`packages/company-pack/src/client/ux/hq-overview-sections.tsx`）：需 multi-node Hub 协作配置（已核对其 4 桶操作状态机与 `remoteSeatGateError` 对接边界）。
- **3 帧重复截图说明**：`H06a/b`（`MotionDossierTab` 统一复核结果）与 `H10i`（EN 动议卷宗）在 Part H 中因 `Alt+Shift+3` 落入输入框焦点域被吞（即 `UX-18`）而分别重复了 `H05b` 与 `H10h`；`MotionDossierTab` 本身已在 `E11`–`E14`、`F01`、`G08` 完成实测审片并做全源码核验。

---

## 2. Round 3 新发现缺陷台账（`UX-13`–`UX-18`、`UI-41`–`UI-43` 及 `UI-39` 根因闭环）

| ID | 类别 | 严重度 | 证据 | 现象与源码根因 |
|---|---|---|---|---|
| **UX-13** | UX | **P0** | `G05` | **「浏览工作区原始文件」打开 100% 空白文件树**：`company-workspace/` 下仅有隐藏点目录 `.dsh-company/`，上游 `files` 页签默认隐藏点项，整页只剩极淡 `隐藏项未显示`（`packages/company-pack/src/client/ux/company-guide.tsx:434-453`）。 |
| **UX-14** | UX | **P0** | `H02b`, `E07` | **作战室把无关动议的「缺外部材料」恢复卡与全盘 124 份历史草稿泄漏进当前无关会话**：`listRecentMotionDraftsBounded` 扫全工作区 `.dsh-company/deliverables/*/drafts/` 并默认读取最新日期目录 `ceo.md` 跑 `collectPendingSources`（`packages/company-pack/src/client/tabs/live-matter-desk.tsx:93-138, 547-595`），导致 `红线审批与待决问询测试` 弹出 `2026-12-20-pending-sources-demo` 的缺料恢复卡。 |
| **UX-15** | UX | **P1** | `G07a/b/c` | **培养专页「工作笔记素材」无视当前高管且在「不用你操作」旁挂刺眼琥珀告警 Tag**：在「培养 CFO」下展开 `85 待审`，倾倒全部 6 角色原始 slug 链（`CEO 28 待审`、`VP-Eng 19 待审`…，`task-5`、`journal · ...`）（`packages/company-pack/src/client/cultivation/CultivationBoard.tsx:112`、`CultivationBoardSections.tsx:414-469`）。 |
| **UX-16** | UX | **P1** | `H09a/b/c`, `H08b/c`, `H10e` | **培养专页非空提交/采纳生命周期多处漏气**：① 背景卡重复 `第 1 轮 · 第 1 轮`（`CultivationCompose.tsx:543-544`）；② 「已采纳的方法」主标题用内部 ID `method-20261230-003123-dowq`，且把 `[已撤回]` 混留在已采纳列表（`CultivationBoardSections.tsx:198-215`）；③ 采纳后直接吐出宿主 CLI 命令串 `命令行：/cultivation verify ... /cultivation revoke ...`（`host/cultivation/cultivation.ts:1086` + `CultivationBoardSections.tsx:353`）；④ 动词不统一：HQ 写「这条有效」（`H08b/c`），培养页写「这条有用」（`H09c`）；⑤ EN 直译 `"My double: CEO"` / `"My double has no adopted method yet."`（`H10e`）。 |
| **UX-17** | UX | **P1** | `G08` | **动议卷宗点击无 `#section` 的引用（如 `ceo.md`）时重复渲染原始 Markdown `<pre>`**：干净渲染的草稿上方多叠一个带 `#`/`##`/`**` 的 `<pre>` 复述前 4 行（`packages/company-pack/src/client/ux/motion-dossier-tab.tsx:318, 555-560` + `contract/motion-resource-text.ts:99-109`）。 |
| **UX-18** | UX | **P1** | `H05a/b`, `H06a`, `H10i`, `E18` | **全局快捷键 `Alt+Shift+1/2/3` 双重故障**：① `company-triggers-shortcuts.ts:229` 在 `input.context.region === 'editable'` 时直接 `return`，而打开会话后 DSH 自动聚焦输入框，导致最常见状态下静默失效；② `Digit1`（`ops-presence`）与 `Digit2`（`ops-attention`）均打开已改成单纵轴的 `company-ops`（`company-triggers-shortcuts.ts:171-240`、`tabs/company-hub-tabs.tsx:73`），两个键几乎无区分度。 |
| **UI-41** | UI | **P0/P1** | `H01`, `H02a/b`, `H03`, `H05b`, `H09b/c`, `H10b` | **浅色模式全站琥珀警告 Tag 与角标系统性跌破 WCAG AA**：实测 `warning` Tag 仅 **`1.96:1`**（`rgb(245, 158, 11)` / `rgb(254, 243, 226)`）、`success` Tag **`2.09:1`**、`info` Tag **`3.75:1`**。源头：`vendor/dsh/packages/client/ui-primitives/src/client/Tag.module.css:49-52` 与 `packages/company-pack/src/client/ux/company-hq.module.css:51-62` 直接将亮语义色叠在 10%–12% 浅底；仓内 `packages/company-pack/src/client/tabs/tabs.module.css:80` 已有现成的 `color-mix(in srgb, var(--dsw-alias-state-warn-primary) 65%, var(--dsw-alias-label-primary))` 双主题解法。 |
| **UI-42** | UI | **P1** | `H03`, `H05b`, `H10h`, `G02b` | **`CompanyTurnTailCard` 两套割裂视觉形态 + `@role` 芯片双图标重叠**：未交付态渲染 2 行大图标瓦片卡 + `outline`/`ghost` 混搭按钮，已交付态渲染单行紧凑条（`ux/company-turn-tail.tsx:235-294`）；`@VP-Eng`/`@CFO` 芯片同时渲染彩色圆点 `●`（`ux/company-user-text.module.css:7-14`）与 `ReferenceChip` 会话圆标 `◯`（`ux/company-user-text.tsx:182`）。 |
| **UI-43** | UI | **P1** | `G10b`, `H10g` | **真深色 Hero 下拉仍向上遮住品牌，EN 下拉复现 `2.13:1` 对比度失效**：`preset-picker/CuratedPresetSeat.tsx:121-130` 未固定向下/紧凑高度；`CuratedPresetSeat.module.css:70-76` 使用 `--dsw-alias-label-caption`（亮色 **`2.13:1`**、暗色 **`3.99:1`**），而同目录 `CuratedPresetSettingsSection.module.css:77-83` 已正确使用 `--dsw-alias-label-secondary`。 |
| **UI-39（根因闭环）** | UI/Wiring | **P1** | `D01`, `D09`, `F03` | **`>_ company-diagnostics` 命令条污染用户聊天流**：查明上游 `vendor/dsh/packages/client/ui-sidebar-right/src/client/session-view.ts:34` 在快切会话取消 retain 时调用 `console.error('Sidebar Session opening failed:', Error('Session reference "..." is released'))`，被 `client/index.ts:153, 193-197` 的 `installErrorCapture` → `createErrorRelay` 捕获并经 `/company-diagnostics` 写入可见对话流（`runtime/harness-home/logs/company-client-errors.log` 已有实证）。 |

---

## 3. 8 大核心修正簇的配合逻辑架构核验（Client + Lib + Host + Vendor 边界）

> 目标：每一项 UI/UX 改进都先核清上下游数据结构、状态机、命令契约、并发竞态与 `vendor/dsh` 边界，杜绝「只改样式/文案导致逻辑打架或静默回归」。全部方案均遵守 `docs/contracts/client-ui.md`（Layer 0 `contract/`、7 互斥域零跨边、`vendor/dsh/` 零字节改动、无裸 hex、无 `<select>`、无新 host HTTP 端点、`zh/en` 对称）。

### Cluster 1 · `UX-01`：`@` 角色置顶 + 惰性培养工坊（消灭幽灵 `培养 · <角色>` 会话）

- **上游事实核验**：
  - `@` 补全排序：`vendor/dsh/packages/client/ui-input-trigger/src/client/service.ts:104` 按 `(a.order ?? 0) - (b.order ?? 0)` 升序排序；上游 `ui-reference`（`vendor/dsh/packages/client/ui-reference/src/client/index.ts:95-97`）无 `order`（即 `0`），`ui-plugin-manager`（`vendor/dsh/packages/client/ui-plugin-manager/src/client/plugin-reference.ts:47-49`）为 `order: 1`。
  - 幽灵会话根因：`packages/company-pack/src/client/ux/hq-workshop.tsx:171-179` 在用户点击某高管「培养」时置 `autoStartArmed = true`，强制创建持久化会话 `培养 · <角色>`；根因是 `packages/company-pack/src/host/cultivation/cultivation.ts:1039, 1102, 1195` 中的 `adopt` / `reject` / `share` 尚未像 `enact` / `revoke` / `verify` / `check` 那样支持可选 `--role=<target>`，导致 `effectiveRole !== viewerRole` 时客户端拿不到 `seatSessionId`。
- **推荐方案 A（完整闭环，零幽灵会话，需维护者确认）**：
  1. `client/ux/company-triggers-shortcuts.ts:138`：`company-roles` 触发器 `order: 20 → -10`（零改 vendor，公司角色置顶于裸 UUID 会话之上）。
  2. `lib/commands/cultivation-command-codec.ts` + `host/cultivation/cultivation-transitions.ts` + `host/cultivation/cultivation.ts`：为 `adopt` / `reject` / `share` 增加可选 `--role=<target>`（对称编解码）。
     - **安全不变量**：不带 `--role` 时严格保持原 `face.role === record.targetRole` 仅建议权闸（既有单测零破坏）；带 `--role` 时强制经过 `remoteSeatGateError(root, record.targetRole, ...)`，确保 multi-node 远端席位 fail-closed 隔离。
  3. `client/ux/hq-workshop.tsx`：移除 `autoStartArmed` 在进入专页时的自动创建；左侧 `CultivationBoard` 立即用 `mainSessionId + explicitRole` 完整可操作，右侧内嵌对话仅在已有未归档工坊会话或用户显式点击「开启培养会话」时创建。
- **保守备选 B（零改 host 命令语法）**：保留现有 `adopt/reject/share` 权限模型，仅把 `sessions.create` 从「挂载时」推迟到「用户首次点击写动作或开启对话」——仍会在操作后产生 `培养 · <角色>` 持久化会话，不能根治侧栏与 `@` 污染。

### Cluster 2 · `UX-02`：`发起复盘培养` / `去培养页深入` 丢上下文与草稿（双重根因闭环）

- **查明双重根因**：
  1. **入口丢字段**：`packages/company-pack/src/client/ux/inline-coaching-overlay.tsx:355-361` 调用 `openWorkshop(chosen)` 时仅传了 `roleId`，丢弃了已填的 `expectation`、`detail`、`scene`、`contextToken`、`filePath`、`messageId`；`register-s1-ux.ts:218` 亦未转发上下文。
  2. **React 重挂竞态**：`packages/company-pack/src/client/cultivation/CultivationBoard.tsx:85` 以 `key={`${props.currentSessionId ?? ''}:${viewer}`}` 挂载 `<CultivationCompose>`；当 `HqCultivationWorkshop` 从 `waiting` 切至 `ready` 时，`contextSessionId` 由 `mainSessionId` 跳变为 `workshop.sessionId`，导致 `CultivationCompose` 刚消费完 `composeIntentStore.consume(intent.id)` 就被卸载重建，表单折叠且 `final.md` 背景被清空。
- **配合逻辑**：
  1. 扩展 `client/contract/compose-intent-store.ts`（追加可选 `expectation?` / `body?` / `work?` / `sceneText?`）。
  2. `InlineCoachingOverlay` 在点击「去培养页深入」时先 `publish` 完整草稿再 `openHq('cultivation', { cultivationRole: chosen })`；`register-s1-ux.ts` 在 `openCultivation` 时显式透传 `{ cultivationRole }` 一步直达对应角色专页。
  3. `CultivationBoard.tsx:85` 的 `key` 改为稳定 `${mainSessionId}:${viewer}`（不随瞬态 `workshop.sessionId` 变化）；配合 Cluster 1 方案 A 彻底消除重挂竞态。

### Cluster 3 · `UX-03`：`核对草稿` 与 `交付前检查 ▾ → 交付前复核` 真闭环

- **查明现状断链**：
  - `contextual-actions.tsx:189` 调 `openDeliverables(absolutePath)` 只打开全量「档案室」列表高亮，未进入对应动议卷宗；
  - `register-s1-ux.ts:428` 的 `onRunPreDeliveryCheck` 同样只打开 `company-archive` 却 Toast 提示「已打开档案与阅卷台，可一键执行交付前复核」（`D03b`）。
- **配合逻辑**：
  1. **`核对草稿`**：`contextual-actions.tsx` + `register-s1-ux.ts:370` 改用 `extractDeliverableTarget(absolutePath)` 提取 `slug` 后直开 `companyMotionAddress(sessionId, slug)`（`MotionDossierTab`）；仅当无法提取有效 `slug` 时回落 `openDeliverables(absolutePath)`。
  2. **`交付前复核`**：在 `host/delegation/company-session-pulse.ts` 与 `lib/company/session-pulse.ts`（`stateVersion: 6 → 7`，纯追加可选字段 `activeMotionSlug?: string`、`motionSlugs?: readonly string[]`）中，从 `deliverables/presented` 与 `init_motion` / `validate_deliverable` / `close_motion` / `present` 成功事件精确记录本会话关联动议 slug；`register-s1-ux.ts:428` 优先以 `pulse.activeMotionSlug` 直开 `MotionDossierTab` 并经一次性信号自动触发 `triggerUnifiedCheck()`；若当前会话无绑定动议，才回落打开档案室并给出诚实提示。

### Cluster 4 · `UX-04`：HQ `决策与成品` 分段切换 + 人话标题 + 台账最新优先 + 清黑话

- **Host + Lib 零额外 I/O 收益点**：
  - `packages/company-pack/src/host/ledger/catalog.ts:93` 扫描时**已在内存调用 `readHostTextStrict(finalPath)`**（仅判空后丢弃！）。直接在同一次读取中提取首个 Markdown `# H1`（回落 `meta.md` 的 `title:`），作为向后兼容可选字段 `title?: string` 写入 `schema: 1` 的 `CatalogEntry`（`lib/deliverables/deliverables-catalog.ts` 同步放行可选 `title`；旧索引缺 `title` 时无损回落 `slug`）。
- **Client 配合逻辑**：
  1. `client/ux/company-hq.tsx:653-680`：将 `DeliverablesTab` 与 `LedgerTab` 上下堆叠双卡改为 `SegmentedControl`（`成品 | 台账`），消除长滚翻找不到台账。
  2. `client/tabs/DeliverablesTab.tsx`：主标题展示 `entry.title || entry.slug`（`slug` 退居次行且保留搜索匹配），并修复切会话 `useEffect` 清空跨会话 `focusStore` 高亮的竞态。
  3. `client/tabs/LedgerTab.tsx:125`：按 `company-resources.tsx:341` 同款口径对 `allRows` 做 `YYYY-MM-DD` 降序排列（`date-pending`/无日期垫底）；统计条移除内部黑话「墙钟未记」，迁入折叠审计脚注；修正 EN 单复数（`1 deliverable`）。

### Cluster 5 · `UX-05`：`策略：自动` 就地 Popover 轻切换

- **域边界核验**：`StrategyButton.tsx` 与 `StrategyPanel.tsx` 同属 `client/startup/` 域，**零新增跨兄弟域依赖**。
- **配合逻辑**：
  - `packages/company-pack/src/client/index.ts:713` 挂载 `StrategyButton` 时，将 `createStartupHandlers` 已提供的 `saveStartup` / `resetStartup` 一并注入；
  - 点击 `策略：自动` 弹出锚定轻量 Popover（使用 DSH 原生 Popover/Menu 原语，零 `<select>`，IME/Esc 安全），就地修改「做什么」「怎么交付」「恢复自动」，底部留轻链「更多设置（含参考资料）→」跳往 HQ `底牌与规矩` 策略区。

### Cluster 6 · `UX-09` & `UX-14`：状态单一事实源 + 作战室作用域收口 + `AttentionTab` 纠偏

- **共用 Cluster 3 的 `companySessionPulse` v7**：
  1. **消灭跨会话草稿与恢复卡泄漏（`UX-14`）**：`listRecentMotionDraftsBounded` 与 `pendingSources` 扫描（`tabs/live-matter-desk.tsx:93-138, 547-595`）严格收窄到当前会话的 `pulse.motionSlugs`；无绑定动议时诚实呈现空态，不再扫全工作区 124 份历史草稿或硬读无关目录 `ceo.md`。`stateVersion: 6 → 7` 后，DSH `sessionProjections` 会自动重放历史会话 JSONL 补齐旧会话的 `motionSlugs` / `activeMotionSlug`。
  2. **消除三方状态打架（`UX-09`）**：`companySessionPulse` v7 记录 `presentedAtRevision`（或区分交付前历史失败与交付后新失败）；`ux/huddle-ribbon.tsx:180` 在 `stage === 'delivered' && activeCount === 0 && pendingCount === 0 && postDeliveryFailedCount === 0` 时静默隐身；`LiveMatterDesk` 对已交付会话的历史重试失败采用温和中性说明（若交付后再追问遇阻如 `H05b`，仍如实红灯报警）。
  3. **修正 `任务 0/7` 误导**：`client/contract/workspace-text.ts:81` `countLiveTeamTasks` 扩展返回 `{ active, completed, total }`；`client/ux/session-chrome.tsx:100, 126` 在已交付态隐藏冗余任务标签，进行中态展示完成度语义（如 `进行中 N · 已完成 M/T` 或 `已完成 7/7`）。
  4. **`AttentionTab` 三个遗留硬伤**：冷启动 `hostCwd === undefined` 改 fail-closed（仅留本会话/Lead 活体条目）；`streamAttentionBounded` 的 `leadName` 由真实 Lead 角色名解析而非硬编码 `'CEO'`；`lib/presence/attention.ts` 对同一会话连续重复的 `(jumpTo, label)` `completion` 通知去重保留最新一条。

### Cluster 7 · `UX-11` / `UX-15` / `UX-16` / `UX-17`：命令输出、培养内容渲染与溯源

1. `host/commands/settings-command.ts:82, 214`：消除 `describe(current)` 与 `wikiLine` 重复打印 `wiki=auto wiki=auto`（保持现有测试断言兼容，将 `wiki` 状态并入单一行）。
2. `host/commands/{req,prd,delivery}-command.ts` + `client/ux/command-views.tsx`：无参用法提示不再渲染为红色「未通过」；卡片摘要层过滤 `.dsh-company/...` 内部路径（仅保留在折叠「查看原文」内）。
3. `client/cultivation/CultivationBoardSections.tsx` & `CultivationCompose.tsx`：
   - `CultivationJournal` 默认按当前 `viewerRole` 过滤，将「不用你操作」旁刺眼琥珀 Tag 改为低调中性计数（`UX-15`）；
   - `CultivationAdopted` 将 `[已撤回]` 拆入折叠历史区，主标题改为 `record.expectation`（slug 降为次级元信息），正文改为 `<MarkdownText variant="compact" />` 消除裸 `**`；统一验证动词为「这条有效」（`locales.zh.ts` 与 `cultivation-actions.ts` 同源）；GUI 回执文案剥离 `命令行：/cultivation verify ...` 尾部串（`host/cultivation/cultivation.ts:1086`）；
   - `CultivationCompose.tsx:543-544` 去重 `第 1 轮 · 第 1 轮`；修正 EN 文案 `"My double: CEO"` 为自然表达（如 `"CEO rule & method ledger"` / `"No adopted methods yet"`）。
4. `client/ux/motion-dossier-tab.tsx:318, 555-560`：`activeCitation.section` 缺席时不再渲染重复 `<pre>` 块；有 `section` 时用 `<MarkdownText variant="compact" />` 渲染定位摘录。

### Cluster 8 · `UX-10` / `UX-13` / `UX-18` / `UI-32` / `UI-39` / `UI-41`–`UI-43` / CSS 与门禁回补

1. **`UX-10`（僵尸「开始」页签）**：`client/ux/company-guide.tsx:422-428` 分屏后调 `safeCloseTab(tab)`（参考 `openEntry` 第 261 行已验证模式），消除分屏残留空白引导页。
2. **`UX-13`（空白原始文件树）**：因 `files` 视图属上游原生默认隐藏点目录，零改 vendor 下在 `company-guide.tsx:434` 改为明确提示或优先提供公司关键文档快捷入口（`company.md` / `policy-lines.md` / `motion-ledger.md` 直开预览），并对「浏览工作区原始文件」标注「包含隐藏目录 `.dsh-company/`」。
3. **`UX-18`（全局快捷键）**：`client/ux/company-triggers-shortcuts.ts:171-240` 将 `Alt+Shift+1/2/3` 映射为三个不重复的真实目标（`1` 作战室、`2` 档案室、`3` 梦之队总部）；评估空输入框下允许快捷键透传（⚠ 留意 macOS `Option+Shift+Digit` 在非空编辑态输入特殊符号的冲突约束，仅在空草稿或非输入焦点触发，并同步核验右栏收起时的展开行为）。
4. **`UI-32` & `UI-26`（DAG 溢出与下钻漏接）**：`tabs/tabs.module.css` 为 `.wk-dag-fit` 补 `max-width: 100%; overflow-x: auto;`；`tabs/live-matter-desk.tsx:890` 为 `<DagPanel>` 接回 `onInspectAssignee`（复用 `openMemberAside`）。
5. **`UI-39`（诊断命令条污染）**：`client/wiring/error-ring.ts` 在 `BENIGN_ERROR_NOTICES` 族外追加精确良性过滤：仅过滤已知上游快速切换取消文案 `Sidebar Session opening failed:` + `Session reference "` + `" is released`（不吞任何真实异常），防止误触发 `/company-diagnostics` 污染用户对话流。
6. **`UI-41`–`UI-43` 及 Round 1–2 UI 收口**：
   - 全站公司侧 `warning` / `success` / `info` Tag 与 `.wk-hq-tab-badge`（`ux/company-hq.module.css:51-62`）统一采用 `color-mix(in srgb, <语义色> 55%–65%, var(--dsw-alias-label-primary))` 双主题安全公式（参考仓内既有 `tabs/tabs.module.css:80`），同时清掉 `.wk-meta.wk-empty` 的 `opacity: 0.75` 叠加；
   - `preset-picker/CuratedPresetSeat.module.css:70-76` 描述颜色改用 `--dsw-alias-label-secondary`，`CuratedPresetSeat.tsx:121-130` 明确向下展开或限高避让品牌标题；
   - `company-hq.module.css` 补 `.wk-hq-section-head { align-items: flex-start; }`、`.wk-hq-grid { align-items: start; }`；高管墙每卡收敛为仅 1 个 `primary`；`InlineCoachingOverlay` 按钮单行分组与短 placeholder；`RoleProfileTab` 去重副标题并将分页提示由 `wk-error` 改回 `wk-meta`；`CompanyUserText` 去重多余圆点 `::before`；`CompanyTurnTailCard` 统一单行轻量风格；修复 Round 1 定位的 3 处 CSS 同文件级联自覆与 3 处未保护 `storage` 访问。
7. **门禁回补防回归**：修补 `tools/lib/probe/browser-audit.ts` 5 大对比度盲区（计算有效 `opacity`、取消跳过可见 `aria-hidden="true"` 徽标、修复 `[data-tone]` 误归上游 telemetry、补扫 `wk-hq-body` 与 Modal/Toast Portal、清理死选择器），将本轮发现的真实多态用例沉淀进 `checks/lanes/ui-scene.entry.ts` / `tests/client/`。

---

## 4. 最终整合实施路线（Wave 1 → Wave 4 垂直切片）

| 波次 | 范围 | 涉及层 | 主要文件 | 验证配方 |
|---|---|---|---|---|
| **Wave 1 · 视觉 P0 与低级错清零** | `UI-41` 警告/角标对比度、`UI-43` Hero 下拉（`2.13:1`/`3.99:1` + 遮挡）、`UI-42` 双图标与 TurnTail 统一、`UI-01~09`（返回居中 / 底牌空白 / 12 个实心按钮 / 弹窗切字 / 档案重复 / CSS 级联自覆 / storage 防崩） | Client | `company-hq.module.css`、`CuratedPresetSeat.*`、`company-user-text.*`、`company-turn-tail.tsx`、`hq-governance-sections.tsx`、`role-profile-tab.tsx`、`inline-coaching-overlay.tsx`、`primitives.module.css` | `pnpm build:client && pnpm lint && pnpm typecheck && pnpm test tests/client` + `ui-scene.entry.ts --isolated --audit-layout --slash-check` & `--lang en` |
| **Wave 2 · 单一事实源与内容去噪** | `UX-14` 作战室草稿/恢复卡作用域收口、`UX-09` 三方状态打架与 `0/7`、`UX-03` `核对草稿` / `交付前复核`、`UX-04` 成品/台账切换+H1 标题+倒序+EN 单复数、`UX-11`/`UX-15`/`UX-16`/`UX-17` | Host + Lib + Client | `company-session-pulse.ts` (`v6→v7`)、`lib/company/session-pulse.ts`、`catalog.ts`、`deliverables-catalog.ts`、`settings-command.ts`、`cultivation.ts`、`live-matter-desk.tsx`、`huddle-ribbon.tsx`、`session-chrome.tsx`、`AttentionTab.tsx`、`DeliverablesTab.tsx`、`LedgerTab.tsx`、`CultivationBoardSections.tsx`、`CultivationCompose.tsx`、`motion-dossier-tab.tsx` | 上述全部 + `pnpm test tests/host tests/lib` + `pnpm verify` |
| **Wave 3 · 交互闭环与可靠性** | `UX-01` `@` `order: -10` + 惰性工坊（方案 A 须先确认）、`UX-02` 培养跳转上下文与 `key` 竞态、`UX-05` `策略：自动` 就地 Popover、`UX-10`/`UX-13`/`UX-18`、`UI-26`/`UI-32`/`UI-39` | Host + Lib + Client | `cultivation-command-codec.ts`、`cultivation-transitions.ts`、`cultivation.ts`、`hq-workshop.tsx`、`CultivationBoard.tsx`、`compose-intent-store.ts`、`register-s1-ux.ts`、`StrategyButton.tsx`、`company-guide.tsx`、`company-triggers-shortcuts.ts`、`error-ring.ts`、`client/index.ts` | 上述全部 + `pnpm test` + 隔离写闭环回归验证 |
| **Wave 4 · 门禁回补防复发** | 修补 `browser-audit.ts` 5 大对比度盲区 + 增补高密度/EN/对比度回归测试断言 + 清理 P2 质感项 | Checks / Tools / Tests | `tools/lib/probe/browser-audit.ts`、`checks/lanes/ui-scene.entry.ts`、`tests/client/` | 红→绿反证 + 全量 `pnpm verify && pnpm test && pnpm typecheck && pnpm lint` |

### 待维护者拍板事项

1. 是否按 **Wave 1 → Wave 4** 顺序推进实施？
2. 对 **Cluster 1 惰性培养工坊（`UX-01`）**，是否采用 **推荐方案 A**（为 `adopt`/`reject`/`share` 补齐可选 `--role=<target>`，在保留 `remoteSeatGateError` fail-closed 守卫前提下彻底消灭 `培养 · <角色>` 幽灵持久化会话）？

---

## 复现与证据指引

- 全部 130 张实测截图与 JSON 遥测报告（`report-ac.json`、`report-f.json`、`report-g.json`、`report-g02.json`、`report-h.json`）均保存于本轮会话 scratch 区（未污染仓库工作树）。
- 基线与逐页证据见同目录前序两份报告：`2026-12-29-full-ui-ux-surface-audit.md`、`2026-12-29-interactive-page-by-page-ux-ui-walkthrough.md`。
- 自动化复现门禁：`pnpm verify`、`source tools/dev/env.sh && pnpm exec tsx checks/lanes/ui-scene.entry.ts --isolated --audit-layout --slash-check`。
