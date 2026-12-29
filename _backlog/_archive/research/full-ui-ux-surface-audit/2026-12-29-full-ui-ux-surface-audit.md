---
topic: full-ui-ux-surface-audit
intent: 建立覆盖全部前端界面的四层扫描手段，盘清当前观察窗与客户端全量低级错误及体验短板，给出零改 vendor 的分波修复路线
---

# 全界面 UI/UX 深度扫描报告（2026-12-29）

## 1. 核心诊断：为什么现有门禁全绿，打开界面仍一眼看到低级错误？

本轮在 `dsh-v0.3.0-rc.4`（`22a53e17f6b4c38096bfa655da76c46f2f9887b3`）与活观察窗 `http://127.0.0.1:64902`（`company-workspace`，含 67 份真实成品、58 条台账、124 份历史草稿、真实多轮委派会话与培养记录）上实测，确认现有自动化验证之所以“全绿但漏检”，源于 **5 个结构性盲区**：

| # | 门禁盲区 | 源码实证 | 直接漏掉的典型缺陷 |
|---|---|---|---|
| 1 | **`browser-audit.ts` 对比度引擎有 5 处漏检** | `tools/lib/probe/browser-audit.ts:22-23, 255, 261-269, 282-298, 471-477`：忽略 CSS `opacity < 1`；一刀切跳过所有 `[aria-hidden="true"]` 含可见文字的徽标；祖先规则覆写的 `[data-tone]` 被误判为上游 telemetry；`[data-company-role-chip]`/`[data-company-req-chip]` 与 `[class*="wk-view-body"]` 为死选择器；漏扫 `wk-hq-body`、`Modal`/`Toast` Portal | HQ 待拍板角标 **1.96:1**、培养拒绝 Tag **1.96:1**、角色选单描述 **2.13:1**、`.wk-meta.wk-empty` **3.37:1**、暗色图标 **1.80:1** |
| 2 | **空壳 / 合成夹具脱离真实长周期数据盘** | `checks/lanes/ui-scene.entry.ts` 默认或 `--lang en` 跑在隔离空盘/合成短会话上，且 `03-hq-executives-1440.png` 截图时甚至未真正切到高管班子页 | 67 份成品下台账**倒序（最旧 2026-09 置顶）**；单案「边跑边读」误扫全盘 **124 份历史草稿**；已交付会话同时报「遇阻」；高管档案 57 场分页提示染红 |
| 3 | **happy-dom 单测无真实 CSS 布局与级联计算** | `tests/client/**` 仅测 DOM 节点存在性与文案，不计算最终层叠样式与几何框 | 3 处同文件 CSS 级联自覆（3px 状态条压成 0.5px、导览图标色全压成灰、`.wk-pane-compact` 死代码）；`返回高管班子` 被 `stretch` 居中漂浮；`公司底牌` 卡片拉出 600px 空白 |
| 4 | **只验局部组件，不验跨区语义一致性与视觉层级** | 单测分别挂载 `TurnTail` / `HuddleRibbon` / `SessionRowPulseHover` / `DagPanel` | 同屏出现「7 项协作已完成 · 已出成品」+「协同推进遇阻 · 2 位高管遇阻」+「任务 0/7」三方打架；高管墙 **12 个实心黑/白主按钮**；`DagPanel.onInspectAssignee` 生产端彻底漏接 |
| 5 | **缺乏真浏览器多模态逐屏审片与真实渲染态核验** | 无人工/多模态视觉审图闭环 | 培养正文裸露 `**markdown**` 星号、红线裸露 `` `request_signoff` `` 与 `.dsh-company/...`、立规矩弹窗底部按钮折行错位与输入框右侧切字、英文版「董事长建议」误译为 `From CEO` |

---

## 2. 推荐的完整全界面扫描手段（四层闭环协议）

要真正把全部界面走一遍且不留死角，单一手段（只跑 `cdp-probe` 或只看代码）都不够，建议固化为 **四层全界面扫描协议**：

1. **Layer A · 双世界 Playwright 全路径爬行（活数据盘 + 隔离满载世界）**
   - **活盘只读爬行**：连上当前 `pnpm window`（真实多月历史、多工作区、真实交付物/培养/台账/重试会话），走完 HQ 四空间 + 下钻工坊 + 新会话 Hero + 选角下拉 + 活跃会话 + 右栏「今日案头 / 作战室 / 档案室(成品+台账) / 高管档案 / 阅卷预览」+ 左侧悬停卡 + `更多 → 设置 → 公司角色` + **经设置真切深色模式** + `1440×900` / `1024×800` / `390×844` 三视口。
   - **隔离满载 + 双语世界**：跑 `--isolated --seeded` 与 `--isolated --lang en`，补齐冷启空盘、双闸卡片（`board-decision-card` / `signoff-card`）、`company-motion://` 卷宗、`standard` 隔离与英文界面。
   - **全页 DOM 探针（不限于 `[class*="wk-"]`）**：每到达一个状态自动采 `console.error` / `pageerror` / `HTTP>=400` / `__DSH_COMPANY_ERRORS__`、全 DOM 对比度（`body *`）、横向溢出与视口裁切、纵向滚动陷阱、交互控件重叠/折行/压扁、裸 Markdown / 裸路径 / 裸 i18n Key、截断无 `title`、嵌套交互元素、无名按钮、重复 ID。
2. **Layer B · 多模态逐屏视觉审片**
   - 对 Layer A 产出的每一屏截图做真实看图审查（本轮已逐屏审阅 **37 张高分辨率截图**：活盘首轮 15 张 + 活盘深扫 18 张含真深色 + 隔离 EN 4 张），专门捕捉机器难以规则化的对齐、留白、视觉层级、文案人话度与跨区状态自洽。
3. **Layer C · 客户端全源码静态 + 语义清扫**
   - 按 7 业务域 + `contract/` + `wiring/` + `locales.{zh,en}.ts` + 全量 `*.module.css` / `global.css` 做 100% 文件覆盖（本轮覆盖全部 110+ 文件），核对 `var(--dsw-*)` 对齐 `vendor/dsh` 真实定义、CSS 级联覆盖、ARIA/IME/键盘焦点、`keepMounted` 切会话重置、并发锁与 `Storage` 安全异常。
4. **Layer D · 门禁回补（防回归）**
   - 修复 `tools/lib/probe/browser-audit.ts` 的 5 处盲区，把高频低级错（CSS 级联自覆、对比度、`opacity` 有效对比度、raw markdown/slug 泄漏）固化进既有 `checks/` 与 `tests/client/`。

---

## 3. 本轮扫描覆盖矩阵（实测事实）

| 维度 | 本轮实际覆盖范围 |
|---|---|
| 活观察窗实测（`127.0.0.1:64902`, `zh`） | HQ 要务（含 4s 后扫描落稳与示例场景展开）、决策与成品、底牌与规矩（顶/底滚）、高管班子、高管培养专页、一句话立规矩弹窗、Hero 新会话、精选角色下拉、真实交付会话（`组织结构图与职责介绍`）、右栏今日案头 / 作战室 / 档案室（成品+台账）/ 高管档案 / `final.md` 预览、左栏悬停卡、更多菜单、设置（通用 + 公司角色）、**真深色模式**（会话 + HQ 三页）、`1024×800`、`390×844` |
| 隔离多语实测（`ui-scene --isolated --lang en`） | EN Hero、EN 对话+War Room（含 `@COO`/`@CFO`/`REQ-002` 芯片）、EN HQ Priorities（Light 1440 & Dark 960）、EN Archives/Charter/Bench 文本断言 |
| 客户端源码静态 + 语义全扫 | `src/client/` 全部 110+ 文件（`ux/` 47 文件、`tabs/`、`cultivation/`、`startup/`、`preset-picker/`、`ui/`、`contract/`、`wiring/`、`locales.zh.ts`、`locales.en.ts`、`roles.ts`、`index.ts`），56 个唯一 CSS 变量（638 处引用）与 `vendor/dsh` 实测对账 0 缺失 |

---

## 4. 全量缺陷台账（分级、实证、可否零改 vendor 解决）

> **边界结论**：以下 **P0 全部 6 项、P1 全部 28 项、P2 绝大多数项均位于本包 `packages/company-pack/src/client/` 内，可 100% 零改动 `vendor/dsh/` 解决**；少数涉及上游宿主壳的条目已在 §5 单独标明边界。

### 4.1 P0 · 严重低级错误（对比度不可读 / 潜在崩溃）

| ID | 类别 | 实测现象与量化证据 | 源码定位 | 本包可修 |
|---|---|---|---|---|
| **UI-01** | 对比度失效 | **精选角色下拉 6 位高管描述几乎看不清**：亮色下实测对比度 **`2.13:1`**（`rgb(173,178,184)` on `#fff`，使用了 `--dsw-alias-label-caption`） | `packages/company-pack/src/client/preset-picker/CuratedPresetSeat.module.css:73` | 是（改 `--dsw-alias-label-secondary`） |
| **UI-02** | 对比度失效 | **HQ 页签待拍板角标不可读**：亮色下实测 **`1.96:1`**（`--dsw-alias-state-warn-primary` 叠 12% 黄底）；因带 `aria-hidden="true"` 逃过 `browser-audit.ts` | `packages/company-pack/src/client/ux/company-hq.module.css:48-58`, `company-hq.tsx:644-649` | 是（改深琥珀语义色或高对比前景色） |
| **UI-03** | 对比度失效 | **培养专页状态 Tag 与来源路径低于 AA**：实测 `目标角色语境下的人已拒绝` **`1.96:1`**、`待我决定` / 标题蓝 Tag **`3.75:1`**、`deliverables/...` **`3.71:1`** | `packages/company-pack/src/client/cultivation/CultivationBoardSections.tsx`, `cultivation.module.css` | 是（修 Tag 前景/背景与路径色） |
| **UI-04** | 对比度失效 | **空态/加载态文案低于 AA**：`.wk-meta.wk-empty` / `.wk-loading` 在次级灰上叠 `opacity: 0.75`，亮色实效对比度 **`3.37:1`** | `packages/company-pack/src/client/contract/primitives.module.css:82-83` | 是（去 `opacity: 0.75`，用合法次级色） |
| **UI-05** | 对比度失效 | **导览/页签图标非文本对比度严重不足（< 3.0:1）**：暗色 `.wk-tone-work` **`1.80:1`**（深蓝压暗灰）；亮色 6 个 `.wk-tone-*` 在 `1.91–2.79:1` | `packages/company-pack/src/client/contract/tab-icons.module.css:18-32` | 是（明暗分套对齐 3:1+ 非文本对比度） |
| **UI-06** | 启动崩溃风险 | **3 处未保护的 Web Storage 访问抛 `SecurityError`**：插件 `apply(ctx)` 同步访问 `target.sessionStorage` 未包 `try/catch`，隐私模式/受限 iframe 下直接阻断整个插件挂载；Float 与 workshop 同隐患 | `wiring/error-ring.ts:190`、`contract/PanelFrame.tsx:66`、`contract/workshop-sessions.ts:74` | 是（属性读取移入 `try/catch`） |

### 4.2 P1 · 高可见度低级错误（布局错位 / 状态打架 / 原始技术泄漏 / CSS 级联失效）

#### A. 肉眼立即可见的布局与视觉硬伤

| ID | 实测现象（附截图证据） | 源码定位 | 修复要点 |
|---|---|---|---|
| **UI-07** | **培养专页「返回高管班子」按钮漂浮在页面正中**：`.wk-hq-section-head` 为 `flex-direction: column` 且无 `align-items: flex-start`，把幽灵按钮拉成 960px 宽导致文字居中在 x=480px，与左对齐标题完全错位（实测 `04b-hq-exec-workshop.png`） | `ux/company-hq.tsx:759-762`, `ux/company-hq.module.css:273-277` | 改为横排或加 `align-items: flex-start` + 左箭头图标 |
| **UI-08** | **「底牌与规矩」左侧卡片拉出 ~600px 纯空白**：`.wk-hq-grid` 默认 `align-items: stretch`，2 行「公司底牌」被右侧 7 条红线拉成巨高空壳（实测 `03-hq-governance.png` / `12-hq-1024x800.png`） | `ux/hq-governance-sections.tsx:73`, `ux/company-hq.module.css:98` | `.wk-hq-grid` 加 `align-items: start` |
| **UI-09** | **高管班子墙 12 个刺眼实心主按钮**：每张卡同时给「以此角色开会」与「培养」设 `variant="primary"`，6 张卡共 12 个黑块（暗色下 12 个刺眼白块），视觉层级崩塌（实测 `04-hq-executives.png` / `13d-real-dark-hq-executives.png`） | `ux/hq-governance-sections.tsx:450-500` | 每卡最多 1 个主动作或全改为 `outline` + 明确主次 |
| **UI-10** | **「一句话立规矩」弹窗底部 4 按钮左对齐折两行 + 输入框占位符切字**：窄模态下 `.wk-coaching-footer` 折行后右侧按钮靠左，右侧大片留白；输入框长 placeholder 右边缘把汉字劈半（实测 `02-inline-coaching-overlay.png`） | `ux/inline-coaching-overlay.module.css:54-60`, `ux/inline-coaching-overlay.tsx` | 右侧动作组 `margin-left: auto` 并精简底部层级、缩短 placeholder |
| **UI-11** | **高管档案右栏标题重复 + 正常分页提示染报警红**：头区两行连写 `CEO · 首席执行官` 与 `首席执行官`；`仅显示最近 8 场参与动议（共 57 场）` 误用 `primitivesCss['wk-error']` 渲染成醒目红字（实测 `03-role-profile-tab.png`） | `ux/role-profile-tab.tsx:83-85, 120-122` | 副标题改为职责简称/英文名或去重；分页上限提示改 `wk-meta` |
| **UI-12** | **3 处 CSS 同文件级联自相覆盖（死样式）**：① `.wk-delegation-capsule` 后声明 `border-width: 0.5px` 把 3px 状态色条压扁；② `.wk-guide-entry-icon` 后声明 `color: secondary` 把全部 4 族语义图标色盖成灰；③ `.wk-pane-compact` 写在 `.wk-pane` 之前完全失效 | `ui/delegation-cards.module.css:3-5,60-64`、`contract/tab-icons.module.css:18-32,54-60`、`contract/primitives.module.css:25-27,42` | 调整声明顺序与细化 `border-top/right/bottom-width` |
| **UI-13** | **「今日案头」近期终稿无行数钳制，倾泻 6–8 行大段文字**：3 张卡把分屏布局与原始文件入口直接挤出视口（实测 `05b-session-with-right-sidebar.png`） | `ux/company-guide.tsx:424-427`, `ux/company-guide.module.css` | 摘要加 `-webkit-line-clamp: 2` + `title` |
| **UI-14** | **精选角色下拉向上弹出直接遮挡 Hero 品牌与输入框**，且勾选图标 `✓` 垂向错位压在两行描述右侧（实测 `05b-hero-preset-picker-open.png`） | `preset-picker/CuratedPresetSeat.tsx`, `CuratedPresetSeat.module.css` | 核对 `Menu` `placement` 与单行 header 勾号对齐 |
| **UI-15** | **窄屏布局缺陷**：① `company-hq.module.css:213-217` `@media (max-width: 820px)` 写错 `max-height: none` 而非 `height: auto`，培养会话窗格锁死 `calc(100vh - 140px)`；② `04-hq-dark-960.png` 中 960px 暗色下 HQ 容器压住左栏；③ `13-hq-390x844.png` 左栏收起后仍有 5 个带负 `left` 的公司徽标被报越界 | `ux/company-hq.module.css:169-177,213-217` | 修正窄屏 `height: auto` 与响应式宽约束 |

#### B. 跨区数据自相矛盾与原始技术内容泄漏

| ID | 实测现象（附证据） | 源码定位 | 修复要点 |
|---|---|---|---|
| **UI-16** | **已交付会话三处状态互相打架（极低级）**：同一会话同屏显示 TurnTail「本轮推进：7 项协作已完成 · 已出成品」、HuddleRibbon「● 协同推进遇阻 · 2 位高管遇阻」、左侧悬停卡「已出成品 · 任务 0/7」（`0/7` 是把 `activeCount` 填进分子，人眼必然读成 0% 完成！实测 `05-session-org-atlas.png`、`10-sidebar-session-hover.png`） | `ux/huddle-ribbon.tsx:177-182`、`ux/session-chrome.tsx:114-119`、`tabs/live-matter-desk.tsx:660` | `stage === 'delivered'` 且 `activeCount === 0 && pendingCount === 0` 时收敛历史已恢复的 `failedCount`；悬停卡改展示 `已完成 N/M` 或 `N 进行中 / 共 M 项` |
| **UI-17** | **档案室「台账」排序倒置（最旧 2026-09 置顶）+ 内部黑话「墙钟未记 23」**：用户点进台账看到 3 个月前旧条目，与「成品」最新在前相反（实测 `08b-archive-台账.png`） | `tabs/LedgerTab.tsx:120`、`locales.zh.ts:173` | 默认按日期倒序排列（最新在前）；「墙钟未记」改「未记耗时」或收纳到核验详情 |
| **UI-18** | **培养卡片正文裸露原始 Markdown 星号 `**...**`**，红线列表裸露 `` `request_signoff` `` 与隐藏路径 `.dsh-company/kb/policy-lines.md`（实测 `04b-hq-exec-workshop.png`、`03-hq-governance.png`） | `cultivation/CultivationBoardSections.tsx`、`cultivation/CultivationInbox.tsx`、`ux/hq-governance-sections.tsx`、`locales.zh.ts` | 培养正文改走 `MarkdownText` 或去 Markdown 纯文本化；红线与副标题去工具名/dotfile 路径 |
| **UI-19** | **作战室「刚完成」重复渲染 2 条完全一致通知**（`完成通知 CEO · 交付完成：org-atlas.html · 14:44` ×2）且硬编码 `'CEO'`（非 CEO 主会话也错标 CEO）；「边跑边读」把全盘 **124 份历史草稿**混进单案现场（实测 `07-right-ops-hub.png`） | `tabs/AttentionTab.tsx:279,314`、`tabs/live-matter-desk.tsx:113-139` | 完成通知按 `(path, time/turn)` 去重并取真实 lead 角色；草稿列表优先锚定本案 slug 或明确标「近期动议草稿」 |
| **UI-20** | **多处向董事长裸露英文目录 slug、内部 ID、枚举值与文件路径**：成品/台账/今日案头/高管档案全用 `org-atlas-2026` 等 slug 充当标题；`formatContextRef` 吐出 `messageId`；Bucket 2 兜底吐 `dutySessionId`；Bucket 4 吐未翻译枚举 `allowed-once`/`rejected` 与 `signoffPath`；`StrategyPanel` 报错吐裸英文字段名 `productType` | `tabs/DeliverablesTab.tsx`、`ux/company-guide.tsx:424`、`ux/role-profile-tab.tsx:137`、`ux/register-s1-ux.ts:213-220`、`ux/hq-overview-sections.tsx:262,420`、`startup/StrategyPanel.tsx:391` | 优先读 `meta.title` / 终稿 H1 标题展示，slug 降为次级元信息；所有 ID/枚举/字段名经 i18n 映射 |
| **UI-21** | **明显文案/翻译错漏**：① EN `hq.fourBuckets.chairmanPinned` 把「董事长建议」错译成 **`From CEO`**（人/AI 角色张冠李戴）；② `deliverables.loading` 错写成「读取团队状态… / Reading team state…」；③ EN `Live Matter Desk` 出现语法错 **`1 executive outputs ready`**；④ `boardHowAdopt` 前后两句直接自相矛盾（「已在跑的会话也会看到。当前这段对话不受影响。」）；⑤ 首页扫描态写错别字「其它」 | `locales.en.ts:786,307,1097`、`locales.zh.ts:306,1113` | 统一校对修复并补单复数 helper |
| **UI-22** | **HQ 成功反馈染成红字报错且跨页签串台**：`bucketFeedback` 无论成功/失败一律用 `wk-signoff-error`（红字），且在「要务」与「高管班子」共享同一状态 | `ux/hq-overview-sections.tsx:180-182`、`ux/hq-governance-sections.tsx:377-380`、`ux/hq-loaders.ts:579-640` | 拆 `tone: 'info' \| 'error'` 并按 tab 作用域隔离 |

#### C. 功能漏接、状态竞态、键盘/IME 与无障碍硬伤

| ID | 现象与失效模式 | 源码定位 | 修复要点 |
|---|---|---|---|
| **UI-23** | **`DagPanel.onInspectAssignee` 生产端彻底未接线**：唯一挂载点 `LiveMatterDesk` 漏传该 prop，导致 DAG 节点下钻按钮在真实界面永不可见 | `tabs/live-matter-desk.tsx:890-895` | 接入 `openMemberAside` / `inspectDelegationFlowNode` |
| **UI-24** | **`DeliverablesView` (`keepMounted`) 切会话吃掉跨会话聚焦**：`focusStore` 先消费并置高亮，随后 `useEffect([sessionId])` 立刻清空 `highlightedTarget`/`searchQuery` 且漏重置 `scrollRequest` | `tabs/DeliverablesTab.tsx:127-147` | 按目标 session 匹配或后置清空，避免竞态抹除 |
| **UI-25** | **`AttentionTab` 冷启跨工作区泄漏 + 相对时间冻结**：`hostCwd` 未就绪时放行其他盘实时待办；挂上 `subscribePending` 后停止轮询导致「刚刚」永久冻结 | `tabs/AttentionTab.tsx:109-119,180-189`、`contract/attention-history.ts:526` | 未知 `hostCwd` 时严格只留本会话子树；保留低频相对时间 tick |
| **UI-26** | **`BoardDecisionCard` 非 `rpc` 路径 resolve 后永久锁死 `submitting`**；`SignoffComposerCard` 挂载即自动聚焦且未提示 `Enter`/`Escape` 不可逆提交 | `ux/board-decision-card.tsx:450-467,499-526`、`ux/signoff-card.tsx:295-350` | 在非 `rpc` 分支妥善收敛 `waitingRef`/`submission`；在提示栏显式说明快捷键并保护按钮/details 内的 `Escape` |
| **UI-27** | **中文输入法（IME）与表单防呆多处缺口**：① `CultivationContextPicker` 缺 `isImeComposing` 守卫，`Escape`/`ArrowDown` 打断中文选词；② `StrategyPanel` wiki 输入框 `Escape` 缺 IME 守卫；③ `CultivationCompose` 报错时同时渲染**两个**「添加背景」按钮、提交中表单仍可编辑、`filePath` 无效静默清空；④ `CultivationInbox` 拒绝请求中 Cancel/`Escape` 未禁用；⑤ `CultivationAdopted` 撤回按 `methodSlug` 查找会在重采纳同名方法时命中旧已撤回记录；⑥ `useCultivationBoard` 把并发 `openingContextIds` Set 压成单 ID | `cultivation/CultivationContextPicker.tsx:108-137`、`startup/StrategyPanel.tsx:163-172`、`cultivation/CultivationCompose.tsx:252-265,442-537`、`cultivation/CultivationInbox.tsx:280-299`、`cultivation/CultivationBoardSections.tsx:182-186`、`cultivation/use-cultivation-board.tsx:96` | 逐一补齐 IME 守卫、按 `record.id` 定位、禁用提交态字段、消除重复按钮与导出 `Set` |
| **UI-28** | **选角器与子会话标题状态漏同步**：① `isMainBlankSession` 漏拷 `agentPresetSelectable`；② 切空白会话下拉不关闭；③ 已开启但无 preset 的会话丢失选角入口；④ `subagentChatTitleFromSnapshot` 漏读热态 `projectionsBySession[childId].values.subagent.label` | `preset-picker/register-curated-preset-picker.ts:75-108`、`CuratedPresetSeat.tsx:63-65`、`ux/subagent-chat-title.tsx:113-116` | 补齐热投影合并、依赖 `sessionId` 关闭菜单 |
| **UI-29** | **键盘无障碍与 ARIA 违规**：① `DelegationFlowPanel` 再次点击已选行取消选中却仍重开侧栏、`<li>` 直接覆写 `role="button"`、悬停暴露原始 UUID；② `DagPanel` `<svg role="img">` 包裹可聚焦按钮；③ `StrategyPanel` `aria-labelledby` 吞掉下拉当前选中值；④ `InlineCoachingOverlay` 提交中 `<Pill>` 缺 `disabled`、`<textarea>` 缺 label；⑤ `cultivation-selection-action` 缺 `:focus-visible` 外框且仅查 `anchorNode` 漏查 `focusNode`；⑥ 培养原生 `<textarea>`/`<input>` 缺焦点环 | `tabs/DelegationFlowPanel.tsx:76-115`、`tabs/company-panels.tsx:266`、`startup/StrategyPanel.tsx:222`、`ux/inline-coaching-overlay.tsx:410-451`、`ux/cultivation-selection-action.*`、`cultivation/cultivation.module.css` | 修复 ARIA 结构、补全 `aria-labelledby` 含值 ID、焦点环与 `focusNode` 检查 |
| **UI-30** | **非响应式工坊守卫 & 流式重排性能隐患**：① `company-slot-register.ts:62` 与 `tab-icons.tsx:314` 读非响应式 `isEmbeddedWorkshopSession` 且注册 Set 无引用计数；② `wiring/sidebar-tree-keyboard.ts` 与 `huddle-ribbon.tsx` 在 `document.body` 挂全子树 `MutationObserver`，流式输出每 token 触发全侧栏 `getComputedStyle` 重排；③ `company-hq.tsx:250` 每次 render 同步扫全量 `localStorage` | `contract/company-slot-register.ts:62`、`contract/workshop-sessions.ts:19`、`wiring/sidebar-tree-keyboard.ts:106`、`ux/huddle-ribbon.tsx:86`、`ux/company-hq.tsx:250` | 改用 Hook + 引用计数；收窄 observer 监听根与防抖；缓存 `localStorage` 读 |
| **UI-31** | **失败态缺重试 & 未捕获拒绝卡死加载态**：`StrategyPanel`（`optionsUnreadable`/`settingsProblem`）、`LedgerTab`（`unreadable`）、`LiveMatterDesk`（`draftsError`）均无「重试」按钮；`StrategyPanel`/`StrategyButton` `void load(...)` 缺 `.catch()` 会把面板永锁加载态 | `startup/StrategyPanel.tsx:313-325,389`、`tabs/LedgerTab.tsx:142`、`tabs/live-matter-desk.tsx:833` | 统一补重试按钮与失败兜底态 |

---

## 5. 上游边界与宿主壳观察项（零改 `vendor/dsh/` 约束）

以下现象在实测中可见，但根因在上游 `vendor/dsh/`，按铁律**不改 vendor**，需评估走本包只读降级或登记上游反哺（`docs/contracts/client-ui.md` §3）：

1. **打开旧会话触发 4 条 `HTTP 404` (`/api/changes.summary`)**：上游 `ui-deliverables` 对历史会话中的 `workspace/changes` 事件发起 summary 查询，但当前环境对应端点返回 404（实测 `05-session-org-atlas.png` 捕获 4 条 tripwire）。需核查 `cordis.patch.yml` 是否禁用了 host `changes` 能力而保留了 `ui-deliverables`。
2. **输入框占位符仍是编程工具口径**：「描述你想要构建的内容，/ 调用指令，@ 文件或对话」（Hero）与「发消息或创建任务…」（会话），以及底部开发者指标 `348 tok/s · 缓存命中 98%`——源于上游 `ui-conversation` / 性能显示默认配置。
3. **右栏页签 `War Roo ×` 过早截断**（EN `02-chat-warroom-1440.png` 700px 宽右栏下 2 个页签即截断）与 `final.md` 预览头路径左裁（`ables/2026-12-18-...`）：由上游 `ui-sidebar-right` / 文件预览栏布局决定。
4. **左栏上游次级标签对比度 `3.55:1`**（`工作区`、`11天`、`展开其余 2 个会话`）：由上游 `ui-workspace` token 决定（`global.css` 无需硬覆写，记录为上游基线）。

---

## 6. 迈向“完美体验”的 P2 质感与信息架构打磨项

即使修完所有 P0/P1，要让董事长“进去用觉得精致顺手”，还值得集中打磨 5 件事：

1. **消除冗余叠床架屋**：
   - HQ「决策与成品」顶部三层重复标题（Tab `决策与成品` → `h2 决策与成品` → 卡片 `成品`）+ 两排重复计数标签（`共 67 份成品 / 未入台账 10` 与筛选栏 `全部 67 / 未入台账 10`）；行尾「打开 / 全文」无边框竖排像漂浮文字。
   - `MotionCommandDock`（「交付前复核」与「打开阅卷档案」点开同一个 tab）与 `MotionDossierTab`（两排长得一样的 `.md` 按钮未区分内联预览与开新页签）。
   - `StrategyPanel` 下拉已选「自动」旁边又挂灰字「不设限」重复表达，底部「恢复自动（三项都不约束）」用浏览器原生下划线链接。
2. **补齐空白页与断点闭环**：
   - HQ 培养专页右侧嵌入式会话初次进入是**一整片惨白矩形**，应给轻量引导头（“在这里直接和分身试跑或复盘，左侧记录随时可采纳”）。
   - 底牌与规矩页「另有 1 条待确认建议，可在『高管班子』工坊处理」改为**一键直达按钮**。
   - 「查看示例场景 (3)」从原生黑三角 `<details>` 升级为与卡片体系一致的折叠入口。
3. **统一全站术语与微交互**：
   - 统一中文术语：`作战室` vs `本案现场`、`清空搜索` vs `清除搜索`、`交付前检查` vs `交付前复核`、`成品` vs `交付物`、`VPE/VPS` vs `VP-Eng/VP-Sales`、`目标角色语境下的人`（改自然中文）。
   - 统一英文术语：`signoff` vs `sign-off`、4 种工坊叫法、清理 4 个死 locale key（`dock.action.req`、`dock.action.delivery`、`guide.upstreamSection`、`hq.sessionUntitled`）。
   - 对话气泡内 `@COO`/`@CFO` 芯片去掉圆点+对话图标双重冗余前导（`02-chat-warroom-1440.png`）；统一顶部栏右侧/卡片内按钮边框风格（避免 `outline` 与无框 `ghost` 紧挨错位）。
4. **去掉开发者味**：
   - `当前公司盘：company-workspace`、`元信息异常`、`未分型`、`本会话的打开快照已被截断…` 全部翻译成面向董事长的克制人话。
5. **补齐 `browser-audit.ts` 自动化守卫**：
   - 修复 §1 列出的 5 个盲区（算入 `opacity`、细化 `aria-hidden` 视觉徽标白名单、识别祖先 `[data-tone]` 样式、清理死选择器并纳入 `wk-hq-body` / Portal），并把活盘多态截图审片纳入 UI 大改后的标准走查步骤。

---

## 7. 建议修复路线（4 波垂直切片，均零改 `vendor/dsh/`）

| 波次 | 主题 | 涵盖 ID | 体感提升 |
|---|---|---|---|
| **Wave 1（止血 & 肉眼硬伤清零）** | 对比度 P0 + 崩溃 P0 + 明显视觉错位 + CSS 级联自覆 | UI-01~12, UI-14~15 | 一眼观感立刻从“半成品”跃升到“规整专业”，清零全部 P0 |
| **Wave 2（数据诚实 & 人话净化）** | 状态三方打架、台账倒序、重复通知、Markdown/路径/黑话泄漏、中英误译 | UI-13, UI-16~22 | 消除“刚交付却报遇阻”“任务 0/7”“满屏 `**` 和英文 slug”等出戏问题 |
| **Wave 3（功能漏接 & 交互健壮性）** | DAG 下钻接线、切会话状态/聚焦竞态、IME/ARIA/重试按钮、性能重排 | UI-23~31 | 交互全链路无死胡同、中文输入不打断、流式对话更顺滑 |
| **Wave 4（质感打磨 & 探针补盲）** | P2 信息架构/空态引导/术语统一 + 修复 `browser-audit.ts` 5 大盲区 | §6 + §1 盲区 | 距离“精致成品”收口，且机器门禁永久接住本轮全部同类回归 |

---

## 8. 原始证据与复现口径

- 活实例基线：`http://127.0.0.1:64902`（`runtime/harness-home`, `company-workspace`, `dsh-v0.3.0-rc.4`）
- 自动化复现：`source tools/dev/env.sh && pnpm exec tsx checks/lanes/ui-scene.entry.ts --isolated --lang en`（通过但存在 §1 盲区）；本轮另执行 Playwright 全路径爬行（首轮 15 态 + 深扫 22 态含真深色模式 + 隔离 EN 4 屏，共 37 张截图与完整 DOM/对比度/绊线遥测，临时资产位于会话 scratch 区，未污染仓库工作树）。
